import type { EarthMap } from "../app/earth-map";
import { THEME } from "./theme";

/** Transparent overlay, in the same 600 by 300 coordinates as the reference. */
export function drawMap(ctx: CanvasRenderingContext2D, map: EarthMap): void {
  ctx.save();
  ctx.clearRect(0, 0, 600, 300);
  ctx.fillStyle = THEME.shadow;
  ctx.globalAlpha = 0.77;
  for (const col of map.night) ctx.fillRect(col.x, 300 * col.start, 1, 300 * (col.end - col.start));
  ctx.globalAlpha = 1;
  ctx.strokeStyle = THEME.inkMid;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  for (let x = 50; x < 600; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, 300); }
  for (let y = 50; y < 300; y += 50) { ctx.moveTo(0, y); ctx.lineTo(600, y); }
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = THEME.sunlight;
  ctx.strokeStyle = THEME.shadow;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(map.sun.x * 600, map.sun.y * 300, 7, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(map.point.x * 600, map.point.y * 300, 12, 0, 2 * Math.PI);
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = THEME.inkHi;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}
