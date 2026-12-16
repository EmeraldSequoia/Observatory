import type { SceneOrbit } from "../app/scene";
import { PLANET_COLORS, THEME } from "./theme";

export function drawOrrery(ctx: CanvasRenderingContext2D, dots: readonly SceneOrbit[]): void {
  ctx.save();
  ctx.scale(2, 2);
  ctx.clearRect(0, 0, 400, 400);
  ctx.strokeStyle = THEME.inkLow;
  for (const dot of dots) {
    ctx.beginPath();
    ctx.arc(200, 200, dot.radius, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.fillStyle = THEME.sunlight;
  ctx.beginPath();
  ctx.arc(200, 200, 12, 0, 2 * Math.PI);
  ctx.fill();
  ctx.font = "bold 20px " + THEME.fontMono;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const dot of dots) {
    ctx.fillStyle = PLANET_COLORS[dot.name] ?? THEME.inkHi;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, 10.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = THEME.shadow;
    ctx.fillText(dot.number, dot.x, dot.y);
  }
  ctx.restore();
}
