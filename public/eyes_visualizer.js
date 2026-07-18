import { WebEyeAnimation } from "./web-eye-animation.js";
export function createEyes(canvas) {
  const eyes = new WebEyeAnimation(canvas);
  const frame = (time) => { eyes.draw(time); requestAnimationFrame(frame); };
  requestAnimationFrame(frame); return eyes;
}
