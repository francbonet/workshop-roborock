import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import * as robot from "./robot/roborock_mirobo.js";
import { buildRobotContext, segments, presets } from "./robot/robot_context.js";
import { synthesizeSpeech, readSpeech } from "./speak.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3000);
const pollMs = Math.max(500, Number(process.env.TASK_POLL_MS || 2500));
const solveTimeoutMs = Math.max(1_000, Number(process.env.SOLVE_TIMEOUT_MS || 20_000));
const manualEnabled = process.env.ROBOT_ALLOW_MANUAL === "1";
app.use(cors());
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const queue = [];
const timers = new Map();
const historyByLanguage = new Map();
let runningTask = null;

const BASE_TOOLS = [
  "start", "stop", "pause", "resume", "dock", "home", "find", "spot", "goto", "get_status",
  "segment_clean", "set_fanspeed", "get_fanspeed", "sound_volume", "enqueue", "cancel_queue",
  "cancel_task", "list_tasks", "schedule_timer", "list_timers", "clear_timers"
];
const MANUAL_TOOLS = ["manual_start", "manual_stop", "manual_move", "manual_forward", "manual_backward", "manual_left", "manual_right"];
const availableTools = () => manualEnabled ? [...BASE_TOOLS, ...MANUAL_TOOLS] : BASE_TOOLS;
const publicTask = (task) => ({ id: task.id, name: task.name, args: task.args, status: task.status, created_at: task.created_at, run_at: task.run_at || null });
const publicTimer = (timer) => ({ id: timer.id, at: new Date(timer.at).toISOString(), task: { name: timer.task.name, args: timer.task.args } });

function friendlyError(error) { return error instanceof Error ? error.message : String(error); }
function assertObject(value, label = "args") { if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} ha de ser un objecte`); return value; }
function ensureTool(name) { if (!availableTools().includes(name)) throw new Error(`Tool no permès: ${name}`); }
function toolArgs(name, args = {}) {
  assertObject(args);
  if (name === "goto") {
    if (!Number.isFinite(Number(args.x)) || !Number.isFinite(Number(args.y))) throw new Error("goto necessita x i y");
    return { x: Number(args.x), y: Number(args.y) };
  }
  if (name === "segment_clean") {
    const segmentIds = args.segment_ids ?? args.segment_id;
    const ids = (Array.isArray(segmentIds) ? segmentIds : [segmentIds]).map(Number);
    const knownIds = new Set(Object.values(segments).map((item) => item.id));
    if (!ids.length || ids.some((id) => !knownIds.has(id))) throw new Error("segment_clean només accepta segments configurats");
    return { segment_ids: ids, repeat: Math.max(1, Math.min(3, Number(args.repeat) || 1)) };
  }
  if (name === "set_fanspeed") {
    const percent = Number(args.percent ?? args.value);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw new Error("fanspeed ha de ser entre 0 i 100");
    return { percent };
  }
  if (name === "sound_volume") {
    const volume = Number(args.volume);
    if (!Number.isFinite(volume) || volume < 0 || volume > 100) throw new Error("volum ha de ser entre 0 i 100");
    return { volume };
  }
  if (name === "manual_move") return { rotation: Number(args.rotation || 0), velocity: Number(args.velocity || 0), duration_ms: Number(args.duration_ms || 300) };
  if (["manual_forward", "manual_backward", "manual_left", "manual_right"].includes(name)) return { duration_ms: Number(args.duration_ms || 300) };
  if (name === "enqueue") {
    const tasks = Array.isArray(args.tasks) ? args.tasks : (args.task ? [args.task] : []);
    if (!tasks.length || tasks.length > 10) throw new Error("enqueue necessita entre 1 i 10 tasques");
    return { tasks: tasks.map((task) => ({ name: String(task.name || ""), args: toolArgs(String(task.name || ""), task.args || {}) })) };
  }
  if (name === "cancel_task") return { id: String(args.id || "") };
  if (name === "schedule_timer") {
    const task = args.task;
    if (!task?.name) throw new Error("schedule_timer necessita task");
    const at = args.at ? new Date(args.at).getTime() : Date.now() + Number(args.minutes_from_now || 0) * 60_000;
    if (!Number.isFinite(at) || at <= Date.now()) throw new Error("El temporitzador ha de ser futur");
    return { at, task: { name: String(task.name), args: toolArgs(String(task.name), task.args || {}) } };
  }
  return {};
}

function validateNestedTool(name, args) {
  ensureTool(name);
  if (["enqueue", "schedule_timer", "cancel_queue", "cancel_task", "list_tasks", "list_timers", "clear_timers", "get_status", "get_fanspeed"].includes(name)) throw new Error(`No es pot encuar ${name}`);
  return toolArgs(name, args);
}

function addTask(name, args, runAt = null) {
  const task = { id: randomUUID(), name, args, status: "queued", created_at: new Date().toISOString(), run_at: runAt };
  queue.push(task); return task;
}

function clearAllTimers() { for (const timer of timers.values()) clearTimeout(timer.handle); timers.clear(); }
function scheduleTimer({ at, task }) {
  const delay = Math.max(0, at - Date.now());
  const id = randomUUID();
  const timer = { id, at, task, handle: setTimeout(() => { timers.delete(id); addTask(task.name, task.args, at); processQueue(); }, delay) };
  timers.set(id, timer); return timer;
}

async function executeRobotTool(name, args) {
  ensureTool(name);
  const safeArgs = toolArgs(name, args);
  if (name === "get_status") return robot.getStatus({ force: true });
  if (name === "get_fanspeed") return { percent: await robot.getFanspeed() };
  if (name === "list_tasks") return queue.map(publicTask).concat(runningTask ? [publicTask(runningTask)] : []);
  if (name === "cancel_queue") { const count = queue.length; queue.length = 0; return { cancelled: count }; }
  if (name === "cancel_task") { const task = queue.find((item) => item.id === safeArgs.id); if (!task) throw new Error("Tasca no trobada o ja executant-se"); task.status = "cancelled"; queue.splice(queue.indexOf(task), 1); return publicTask(task); }
  if (name === "list_timers") return [...timers.values()].map(publicTimer);
  if (name === "clear_timers") { const count = timers.size; clearAllTimers(); return { cleared: count }; }
  if (name === "enqueue") {
    const added = safeArgs.tasks.map((task) => addTask(task.name, validateNestedTool(task.name, task.args)));
    processQueue(); return added.map(publicTask);
  }
  if (name === "schedule_timer") {
    const task = { name: safeArgs.task.name, args: validateNestedTool(safeArgs.task.name, safeArgs.task.args) };
    return publicTimer(scheduleTimer({ at: safeArgs.at, task }));
  }
  if (name === "segment_clean") return robot.segmentClean(safeArgs.segment_ids, safeArgs.repeat);
  if (name === "set_fanspeed") return robot.setFanspeed(safeArgs);
  if (name === "sound_volume") return robot.soundVolume(safeArgs);
  if (name === "manual_forward") return robot.manualMove({ rotation: 0, velocity: 0.25, duration_ms: safeArgs.duration_ms });
  if (name === "manual_backward") return robot.manualMove({ rotation: 0, velocity: -0.25, duration_ms: safeArgs.duration_ms });
  if (name === "manual_left") return robot.manualMove({ rotation: 1.5, velocity: 0, duration_ms: safeArgs.duration_ms });
  if (name === "manual_right") return robot.manualMove({ rotation: -1.5, velocity: 0, duration_ms: safeArgs.duration_ms });
  const fn = { start: robot.start, stop: robot.stop, pause: robot.pause, resume: robot.resume, dock: robot.dock, home: robot.home, find: robot.find, spot: robot.spot, goto: robot.goto, manual_start: robot.manualStart, manual_stop: robot.manualStop, manual_move: robot.manualMove }[name];
  if (!fn) throw new Error(`Tool sense implementació: ${name}`);
  return fn(safeArgs);
}

async function processQueue() {
  if (runningTask || !queue.length) return;
  const status = await robot.getStatus().catch(() => null);
  if (status && !["idle", "docked", "paused"].includes(status.state)) return;
  runningTask = queue.shift(); runningTask.status = "running";
  try { await executeRobotTool(runningTask.name, runningTask.args); runningTask.status = "done"; }
  catch (error) { runningTask.status = "error"; runningTask.error = friendlyError(error); }
  finally { runningTask = null; setTimeout(processQueue, 50); }
}
setInterval(() => { processQueue().catch(() => {}); }, pollMs).unref();

function systemPrompt(context) {
  return `Eres Frankie, un Roborock S5 modificado. Responde SOLO JSON válido: {"tool": {"name":"...","args":{} } | null, "voice":"..."}. Hablas en primera persona: adolescente rebelde y quejoso, seco, corto, pero obediente a órdenes válidas. Sin markdown. No inventes capacidades, zonas, coordenadas o estado. Solo usa exactamente una tool de available_tools y jamás raw. Si el contexto ya responde estado/cola, tool=null. Limpia habitación => segment_clean usando su id. Ve a habitación => goto usando sus coordenadas. limpia aquí => spot. vuelve a base => dock/home. silba/dónde estás => find. pausa=>pause; reanuda=>resume; para=>stop; suave/normal/fuerte=>set_fanspeed 40/60/100. Varias acciones o después/luego => enqueue con tasks. dentro de X minutos o mañana a las X => schedule_timer. Contexto: ${JSON.stringify(context)}`;
}

async function solveWithOpenAI({ order, lang, agent, context, history }) {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY és obligatòria per /solve");
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    signal: AbortSignal.timeout(solveTimeoutMs),
    body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4o-mini", response_format: { type: "json_object" }, temperature: 0.4,
      messages: [{ role: "system", content: systemPrompt(context) }, ...history, { role: "user", content: `[${lang}] ${order}\nAgente solicitado: ${agent || "Frankie"}` }] })
  });
  if (!response.ok) throw new Error(`OpenAI: ${response.status} ${await response.text()}`);
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  try { return JSON.parse(content); } catch { throw new Error("OpenAI no ha retornat JSON vàlid"); }
}

app.get("/health", (_req, res) => res.json({ ok: true, agent: "Frankie", queue: queue.length, timers: timers.size }));
app.get("/robot/status", async (_req, res) => {
  try { res.json({ ok: true, status: await robot.getStatus({ force: true }) }); }
  catch (error) { res.status(503).json({ ok: false, error: friendlyError(error) }); }
});
app.get("/robot/context", async (_req, res) => res.json(await buildRobotContext({ tasks: queue.map(publicTask), timers: [...timers.values()].map(publicTimer), availableTools: availableTools() })));

app.post("/solve", async (req, res) => {
  const order = String(req.body?.order || "").trim(); const lang = String(req.body?.lang || "es-ES"); const agent = String(req.body?.agent || "Frankie");
  if (!order || order.length > 1000) return res.status(400).json({ ok: false, error: "order és obligatòria i ha de tenir menys de 1000 caràcters" });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ ok: false, error: "OPENAI_API_KEY no està configurada" });
  const history = historyByLanguage.get(lang) || [];
  try {
    const context = await buildRobotContext({ tasks: queue.map(publicTask), timers: [...timers.values()].map(publicTimer), availableTools: availableTools() });
    const result = await solveWithOpenAI({ order, lang, agent, context, history });
    if (!result || typeof result.voice !== "string") throw new Error("Resposta del model invàlida");
    let toolExec = null;
    if (result.tool !== null) {
      const name = String(result.tool?.name || ""); ensureTool(name);
      const args = toolArgs(name, result.tool?.args || {});
      result.tool = { name, args };
      try { toolExec = { ok: true, data: await executeRobotTool(name, args) }; }
      catch (error) { toolExec = { ok: false, error: friendlyError(error) }; }
    }
    const compact = [...history, { role: "user", content: order }, { role: "assistant", content: JSON.stringify(result) }].slice(-12);
    historyByLanguage.set(lang, compact);
    res.json({ ok: true, result: { tool: result.tool, voice: result.voice.trim().slice(0, 500) }, tool_exec: toolExec });
  } catch (error) { res.status(400).json({ ok: false, error: friendlyError(error) }); }
});

app.post("/tts", async (req, res) => {
  try {
    const speech = await synthesizeSpeech({ text: req.body?.text, mood: req.body?.mood, agent: req.body?.agent });
    res.set({ "content-type": "audio/mpeg", "cache-control": "public, max-age=31536000, immutable", "x-tts-cache": speech.cached ? "HIT" : "MISS" });
    res.send(await readSpeech(speech.file));
  } catch (error) { res.status(400).json({ ok: false, error: friendlyError(error) }); }
});

app.listen(port, async () => {
  const cacheDir = path.join(process.cwd(), "cache", "tts");
  console.log(`✅ Server running at http://localhost:${port}`);
  console.log(`🗣️  POST /tts   → provider: ${process.env.TTS_PROVIDER || "openai"}`);
  console.log(`🧠 POST /solve → ${process.env.OPENAI_MODEL || "gpt-4o-mini"}`);
  console.log(`💾 TTS cache dir: ${cacheDir}`);
  console.log(`🧾 Task queue poll: ${pollMs}ms`);
  console.log(`⏱️ solve timeout: ${solveTimeoutMs}ms`);
  try { await robot.probe(); }
  catch (error) { console.warn(`⚠️ mirobo not available: ${friendlyError(error)}`); }
  await buildRobotContext({ tasks: [], timers: [], availableTools: availableTools() });
  console.log("🔥 warmup: robot context ready");
});
