import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const intEnv = (name, fallback) => Number.parseInt(process.env[name] || "", 10) || fallback;
const TTL_MS = intEnv("ROBOT_STATUS_TTL_MS", 3000);
const MIROBO_BIN = process.env.MIROBO_BIN || "mirobo";

let cachedStatus = null;
let cachedAt = 0;

function configurationError() {
  const missing = ["ROBOT_IP", "ROBOT_TOKEN"].filter((name) => !process.env[name]);
  return missing.length ? new Error(`Falten variables del robot: ${missing.join(", ")}`) : null;
}

function redactSecrets(value) {
  const token = process.env.ROBOT_TOKEN;
  return String(value || "").replaceAll(token || "__missing_token__", "XXXX");
}

async function invoke(args, { timeout = 20_000 } = {}) {
  const error = configurationError();
  if (error) throw error;
  const base = ["--ip", process.env.ROBOT_IP, "--token", process.env.ROBOT_TOKEN];
  console.log(`mirobo exec: ${MIROBO_BIN} --ip ${process.env.ROBOT_IP} --token XXXX ${args.map(String).join(" ")}`);
  try {
    const { stdout, stderr } = await execFileAsync(MIROBO_BIN, [...base, ...args], {
      timeout,
      maxBuffer: 1024 * 1024,
      env: process.env
    });
    return { stdout: String(stdout || ""), stderr: String(stderr || "") };
  } catch (error) {
    const detail = redactSecrets(String(error.stderr || error.stdout || error.message || "mirobo ha fallat").trim());
    throw new Error(`mirobo ${args[0]}: ${detail}`);
  }
}

function numberFrom(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return Number(match[1]);
  }
  return null;
}

function normalizeState(text) {
  const raw = String(text || "").toLowerCase();
  if (/error|fault|fail/.test(raw)) return "error";
  if (/manual|remote/.test(raw)) return "manual";
  if (/pause/.test(raw)) return "paused";
  if (/charg|dock/.test(raw)) return "docked";
  if (/clean|work|busy|zone|spot/.test(raw)) return "working";
  return "idle";
}

export function parseStatus(output) {
  const source = String(output || "");
  const stateMatch = source.match(/(?:state|status)\s*[:=]\s*([^\n,]+)/i);
  const battery = numberFrom(source, [/(?:battery|battery_level)\s*[:=]\s*(\d+)/i]);
  const fan = numberFrom(source, [/(?:fan(?:speed)?|fan_power)\s*[:=]\s*(\d+)/i]);
  const area = numberFrom(source, [/(?:cleaned[ _-]?area|area)\s*[:=]\s*([\d.]+)/i]);
  const cleaningSince = source.match(/(?:cleaning_since|cleaning since|clean_time)\s*[:=]\s*([^\n,]+)/i)?.[1]?.trim() || null;
  const waterBox = /water[ _-]?box\s*[:=]\s*(true|yes|1|attached)/i.test(source);
  const state = normalizeState(stateMatch?.[1] || source);
  return {
    raw: source.trim(), state, battery, fan_percent: fan,
    cleaned_area_m2: area, cleaning_since: cleaningSince, water_box: waterBox,
    docked: state === "docked"
  };
}

export async function getStatus({ force = false } = {}) {
  if (!force && cachedStatus && Date.now() - cachedAt < TTL_MS) return { ...cachedStatus, cached: true };
  const { stdout, stderr } = await invoke(["status"]);
  cachedStatus = parseStatus(stdout || stderr);
  cachedAt = Date.now();
  return { ...cachedStatus, cached: false };
}

function invalidateStatus() { cachedAt = 0; }
async function command(name, ...args) { const result = await invoke([name, ...args.map(String)]); invalidateStatus(); return result; }

export const start = () => command("start");
export const stop = () => command("stop");
export const pause = () => command("pause");
export const resume = () => command("resume");
export const dock = () => command("home");
export const home = () => command("home");
export const find = () => command("find");
export const spot = () => command("spot");
export const setFanspeed = ({ percent }) => command("fanspeed", Math.max(0, Math.min(100, Number(percent))));
export async function getFanspeed() { return (await getStatus({ force: true })).fan_percent; }
export const soundVolume = ({ volume }) => command("sound_volume", Math.max(0, Math.min(100, Number(volume))));

export async function goto({ x, y }) {
  if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) throw new Error("goto necessita coordenades x i y numèriques");
  return command("goto", Math.round(Number(x)), Math.round(Number(y)));
}

export async function segmentClean(segmentIds, repeat = 1) {
  const ids = (Array.isArray(segmentIds) ? segmentIds : [segmentIds]).map(Number);
  if (!ids.length || ids.some((id) => !Number.isInteger(id) || id < 1 || id > 99)) throw new Error("IDs de segment invàlids");
  const repetitions = Math.max(1, Math.min(3, Number(repeat) || 1));
  const rawCommand = process.env.ROBOT_SEGMENT_CMD || "app_segment_clean";
  if (!/^[a-zA-Z0-9_.-]+$/.test(rawCommand)) throw new Error("ROBOT_SEGMENT_CMD no és segur");
  // This is server-owned configuration, never an LLM-provided raw command.
  return command("raw", rawCommand, JSON.stringify([ids, repetitions]));
}

export async function manualStart() { return command("manual_start"); }
export async function manualStop() { return command("manual_stop"); }
export async function manualMove({ rotation = 0, velocity = 0.2, duration_ms = 300 }) {
  if (!process.env.ROBOT_ALLOW_MANUAL || process.env.ROBOT_ALLOW_MANUAL === "0") throw new Error("El control manual està desactivat");
  const safeRotation = Math.max(-3, Math.min(3, Number(rotation)));
  const safeVelocity = Math.max(-0.3, Math.min(0.3, Number(velocity)));
  const duration = Math.max(50, Math.min(1000, Number(duration_ms)));
  if (!Number.isFinite(safeRotation) || !Number.isFinite(safeVelocity) || !Number.isFinite(duration)) throw new Error("Moviment manual invàlid");
  await manualStart();
  const chunks = Math.ceil(duration / 250);
  for (let i = 0; i < chunks; i += 1) await command("manual_move", safeRotation, safeVelocity, Math.min(250, duration - i * 250));
  return { rotation: safeRotation, velocity: safeVelocity, duration_ms: duration };
}

export async function getInfo() {
  const { stdout, stderr } = await invoke(["info"]);
  return { raw: (stdout || stderr).trim() };
}

export async function probe() {
  const info = await getInfo();
  return { info, status: await getStatus({ force: true }) };
}
