export class WebEyeAnimation {
  constructor(canvas) { this.canvas = canvas; this.ctx = canvas.getContext("2d"); this.state = "idle"; this.blink = 0; this.t = 0; }
  setState(state) { this.state = state; }
  draw(time) {
    this.t = time / 1000; const { ctx, canvas } = this; const w = canvas.width; const h = canvas.height;
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
    const pulse = this.state === "listening" ? 1 + Math.sin(this.t * 9) * .055 : this.state === "thinking" ? 1 + Math.sin(this.t * 4) * .03 : 1;
    const talking = this.state === "speaking" ? Math.sin(this.t * 12) * 11 : 0;
    const color = this.state === "error" ? "#ff4f5e" : this.state === "listening" ? "#f6db4e" : "#35e9ee";
    const blink = Math.max(.11, 1 - Math.max(0, Math.sin(this.t * .7 - 1.4)) ** 34);
    for (const x of [w * .29, w * .71]) {
      const width = 235 * pulse; const height = (190 + talking) * blink;
      ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 35 + (this.state === "speaking" ? 18 : 0); ctx.fillStyle = color;
      ctx.beginPath(); ctx.roundRect(x - width / 2, h / 2 - height / 2, width, height, 82); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = "#001b1d"; ctx.beginPath(); ctx.roundRect(x - width / 2 + 22, h / 2 - height / 2 + 22, width - 44, Math.max(6, height - 44), 64); ctx.fill(); ctx.restore();
    }
  }
}
