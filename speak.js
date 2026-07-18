import "dotenv/config";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";

const cleanText = (value) => String(value || "").replace(/\s+/g, " ").trim().slice(0, 600);
const exists = async (file) => access(file).then(() => true).catch(() => false);

export async function synthesizeSpeech({ text, mood = "answer", agent = "Frankie" }) {
  const normalized = cleanText(text);
  if (!normalized) throw new Error("text és obligatori");
  const provider = (process.env.TTS_PROVIDER || "openai").toLowerCase();
  if (!["openai", "elevenlabs"].includes(provider)) throw new Error("TTS_PROVIDER ha de ser openai o elevenlabs");
  const model = provider === "openai" ? (process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts") : (process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2");
  const voice = provider === "openai" ? (process.env.OPENAI_TTS_VOICE || "coral") : process.env.ELEVENLABS_VOICE_ID;
  if (!voice) throw new Error("Falta la veu TTS configurada");
  const hash = createHash("sha1").update(JSON.stringify({ normalized, mood, agent, provider, model, voice })).digest("hex");
  const file = path.join(process.cwd(), "cache", "tts", provider, voice, model, `${hash}.mp3`);
  if (await exists(file)) return { file, cached: true, provider, text: normalized };
  await mkdir(path.dirname(file), { recursive: true });
  let response;
  if (provider === "openai") {
    if (!process.env.OPENAI_API_KEY) throw new Error("Falta OPENAI_API_KEY per TTS");
    response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({ model, voice, input: normalized, response_format: process.env.OPENAI_TTS_FORMAT || "mp3", instructions: "Habla en español, breve, con tono juvenil algo quejoso pero amable." })
    });
  } else {
    if (!process.env.ELEVENLABS_API_KEY) throw new Error("Falta ELEVENLABS_API_KEY per TTS");
    response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "content-type": "application/json", "xi-api-key": process.env.ELEVENLABS_API_KEY, accept: "audio/mpeg" },
      body: JSON.stringify({ text: normalized, model_id: model, voice_settings: { stability: 0.45, similarity_boost: 0.75 } })
    });
  }
  if (!response.ok) throw new Error(`TTS ${provider}: ${response.status} ${await response.text()}`);
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
  return { file, cached: false, provider, text: normalized };
}

export async function readSpeech(file) { return readFile(file); }
