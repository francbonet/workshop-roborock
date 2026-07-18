export function createVoiceVisualizer(dot) {
  const colors = { idle: "#777", waking: "#f6db4e", listening: "#f6db4e", thinking: "#f6db4e", speaking: "#35e9ee", error: "#ff4f5e", stopped: "#777" };
  return { set(state) { dot.style.background = colors[state] || colors.idle; dot.style.color = colors[state] || colors.idle; } };
}
