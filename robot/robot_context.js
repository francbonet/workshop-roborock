import { getStatus } from "./roborock_mirobo.js";

export const segments = {
  cocina: { id: 17, label: "cocina", goto: { x: 25500, y: 25500 } },
  comedor: { id: 18, label: "comedor", goto: { x: 24500, y: 26500 } },
  "baño": { id: 19, label: "baño", goto: { x: 23500, y: 25000 } },
  despacho: { id: 20, label: "despacho", goto: { x: 27000, y: 24500 } },
  habitacion: { id: 21, label: "habitación", goto: { x: 28000, y: 26500 } },
  dormitorio: { id: 22, label: "dormitorio", goto: { x: 29000, y: 27500 } },
  pasillo: { id: 23, label: "pasillo", goto: { x: 26000, y: 27000 } },
  salon: { id: 24, label: "salón", goto: { x: 24000, y: 28000 } },
  invitados: { id: 25, label: "invitados", goto: { x: 30000, y: 25500 } }
};

export const presets = { suave: 40, normal: 60, fuerte: 100 };

export async function buildRobotContext({ tasks = [], timers = [], availableTools = [] } = {}) {
  let status;
  try { status = await getStatus(); } catch (error) { status = { state: "error", error: error.message, docked: false }; }
  const now = new Date();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return {
    now: now.toISOString(), now_utc: now.toISOString(),
    now_local: now.toLocaleString("es-ES", { timeZone: timezone }), timezone,
    robot: {
      state: status.state, battery: status.battery, docked: status.docked,
      fan_percent: status.fan_percent, cleaning_since: status.cleaning_since,
      cleaned_area_m2: status.cleaned_area_m2,
      cleaned_area_text: status.cleaned_area_m2 == null ? null : `${status.cleaned_area_m2} m²`
    },
    cleaning: { mop_attached: Boolean(status.water_box) }, tasks, timers,
    segments, presets, available_tools: availableTools
  };
}
