import { createEyes } from "./eyes_visualizer.js";
import { createVoiceVisualizer } from "./voice_visualizer.js";

const canvas = document.querySelector("#eyes"); const statusLabel = document.querySelector("#status span"); const dot = document.querySelector("#dot");
const startButton = document.querySelector("#start"); const stopButton = document.querySelector("#stop"); const logNode = document.querySelector("#log");
const eyes = createEyes(canvas); const visualizer = createVoiceVisualizer(dot);
let recognition; let active = false; let awaitingCommand = false; let speaking = false; let restartTimer;
const wakeWords = /\b(frankie|franki|franky)\b/i;

function log(text) { logNode.textContent = `[${new Date().toLocaleTimeString()}] ${text}\n${logNode.textContent}`.slice(0, 2400); }
function state(next) { eyes.setState(next === "waking" ? "listening" : next); visualizer.set(next); statusLabel.textContent = next; }
function stopRecognition() { clearTimeout(restartTimer); try { recognition?.stop(); } catch {} }
function resumeRecognition(delay = 250) { if (!active || speaking) return; clearTimeout(restartTimer); restartTimer = setTimeout(() => { try { recognition.start(); } catch {} }, delay); }

async function say(text) {
  if (!text) return; speaking = true; stopRecognition(); state("speaking"); log(`Frankie: ${text}`);
  try {
    const response = await fetch("/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, mood: "answer", agent: "Frankie" }) });
    if (!response.ok) throw new Error((await response.json()).error || "TTS no disponible");
    const url = URL.createObjectURL(await response.blob()); const audio = new Audio(url);
    await new Promise((resolve, reject) => { audio.onended = resolve; audio.onerror = reject; audio.play().catch(reject); }); URL.revokeObjectURL(url);
  } catch (error) { log(`TTS: ${error.message}`); }
  finally { speaking = false; state(awaitingCommand ? "listening" : "idle"); resumeRecognition(); }
}

async function submitOrder(order) {
  if (!order) return; awaitingCommand = false; stopRecognition(); state("thinking"); log(`Orden: ${order}`);
  try {
    const response = await fetch("/solve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ order, lang: "es-ES", agent: "Frankie" }) });
    const data = await response.json(); if (!response.ok || !data.ok) throw new Error(data.error || "No he entendido eso");
    log(`Tool: ${data.result.tool?.name || "ninguna"}${data.tool_exec?.ok === false ? ` · ${data.tool_exec.error}` : ""}`);
    await say(data.result.voice);
  } catch (error) { state("error"); log(`Error: ${error.message}`); await say("Buf, algo se ha roto. Prueba otra vez."); }
}

function handleSpeech(text) {
  const heard = text.trim(); if (!heard) return; log(`Oído: ${heard}`);
  if (awaitingCommand) return submitOrder(heard);
  const match = heard.match(wakeWords); if (!match) return;
  const remainder = heard.slice(match.index + match[0].length).replace(/^[,.:;\s]+/, "");
  if (remainder) return submitOrder(remainder);
  awaitingCommand = true; state("waking"); say("¿Qué? Estoy escuchando.");
}

function makeRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) throw new Error("Este navegador no soporta Web Speech API");
  recognition = new SpeechRecognition(); recognition.lang = "es-ES"; recognition.continuous = true; recognition.interimResults = false;
  recognition.onresult = (event) => { for (let i = event.resultIndex; i < event.results.length; i += 1) if (event.results[i].isFinal) handleSpeech(event.results[i][0].transcript); };
  recognition.onerror = (event) => { if (event.error !== "aborted" && event.error !== "no-speech") log(`STT: ${event.error}`); };
  recognition.onend = () => resumeRecognition(400);
}

startButton.onclick = () => { try { if (!recognition) makeRecognition(); active = true; startButton.disabled = true; stopButton.disabled = false; state("listening"); recognition.start(); log("Wake word activo: Frankie"); } catch (error) { state("error"); log(error.message); } };
stopButton.onclick = () => { active = false; awaitingCommand = false; stopRecognition(); startButton.disabled = false; stopButton.disabled = true; state("stopped"); log("Asistente detenido"); };
