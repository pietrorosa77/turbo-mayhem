import type { Pad } from '../game/pads';

const BOOST_EDGE = 'rgba(255, 210, 63, 0.9)';

/** A boost strip, a ramp, a patch of mud or of ice, painted on the road in the world, at the pad's place and turned the way the road runs. */
export function drawPad(ctx: CanvasRenderingContext2D, pad: Pad, time: number): void {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  if (pad.kind === 'boost') drawBoost(ctx, pad, time);
  else if (pad.kind === 'ramp') drawRamp(ctx, pad);
  else if (pad.kind === 'mud') drawMud(ctx, pad);
  else drawIce(ctx, pad, time);
  ctx.restore();
}

/** A dark strip with chevrons that run along it, towards the way the cars go. */
function drawBoost(ctx: CanvasRenderingContext2D, pad: Pad, time: number): void {
  const { halfLength: hl, halfWidth: hw } = pad;
  ctx.fillStyle = 'rgba(10, 14, 32, 0.66)';
  ctx.beginPath();
  ctx.roundRect(-hl, -hw, hl * 2, hw * 2, 9);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = BOOST_EDGE;
  ctx.stroke();

  const spacing = hl * 0.62;
  const shift = (time * 70) % spacing;
  const reach = hw * 0.78;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = -2; i <= 2; i++) {
    const x = i * spacing + shift;
    // The chevrons fade in at the back of the strip and out at the front, so they seem to flow through it.
    const fade = 1 - Math.abs(x) / (hl * 1.05);
    if (fade <= 0) continue;
    ctx.strokeStyle = `rgba(255, ${Math.round(150 + 90 * fade)}, 40, ${0.25 + 0.7 * fade})`;
    ctx.beginPath();
    ctx.moveTo(x - 13, -reach);
    ctx.lineTo(x + 8, 0);
    ctx.lineTo(x - 13, reach);
    ctx.stroke();
  }
}

/** A wedge that rises towards the way the cars go, with hazard stripes along its lip. */
function drawRamp(ctx: CanvasRenderingContext2D, pad: Pad): void {
  const { halfLength: hl, halfWidth: hw } = pad;
  // What it shades the road beneath it with, a little ahead of it.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(-hl + 8, -hw + 9, hl * 2 + 6, hw * 2);

  const slope = ctx.createLinearGradient(-hl, 0, hl, 0);
  slope.addColorStop(0, '#2a2f3a');
  slope.addColorStop(1, '#a9b3c3');
  ctx.fillStyle = slope;
  ctx.fillRect(-hl, -hw, hl * 2, hw * 2);

  // The lip at the high end, striped yellow and black.
  const lip = hl * 0.42;
  ctx.save();
  ctx.beginPath();
  ctx.rect(hl - lip, -hw, lip, hw * 2);
  ctx.clip();
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(hl - lip, -hw, lip, hw * 2);
  ctx.fillStyle = '#16181f';
  for (let y = -hw - lip; y < hw + lip; y += 18) {
    ctx.beginPath();
    ctx.moveTo(hl - lip, y);
    ctx.lineTo(hl - lip + 9, y);
    ctx.lineTo(hl + 9, y + lip);
    ctx.lineTo(hl, y + lip);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Arrows on the slope, so it reads as something to drive up.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const x of [-hl * 0.55, -hl * 0.12]) {
    ctx.beginPath();
    ctx.moveTo(x - 9, -hw * 0.5);
    ctx.lineTo(x + 6, 0);
    ctx.lineTo(x - 9, hw * 0.5);
    ctx.stroke();
  }

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.strokeRect(-hl, -hw, hl * 2, hw * 2);
}

/** A number in [0, 1) from another, always the same one: it scatters the details of a patch so that it looks the same every frame. */
const scatter = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Churned-up mud: a dark brown footprint with patches darker and lighter, ruts along the road and the shine of the wet. */
function drawMud(ctx: CanvasRenderingContext2D, pad: Pad): void {
  const { halfLength: hl, halfWidth: hw } = pad;
  const seed = pad.x * 0.013 + pad.y * 0.017;
  const corner = Math.min(hw, 26);
  ctx.fillStyle = 'rgba(70, 46, 26, 0.94)';
  ctx.beginPath();
  ctx.roundRect(-hl, -hw, hl * 2, hw * 2, corner);
  ctx.fill();
  for (let i = 0; i < 12; i++) {
    const cx = (scatter(seed + i * 3.1) * 2 - 1) * hl * 0.8;
    const cy = (scatter(seed + i * 5.7) * 2 - 1) * hw * 0.7;
    const rx = hl * (0.16 + 0.2 * scatter(seed + i * 7.3));
    const ry = hw * (0.22 + 0.3 * scatter(seed + i * 11.9));
    ctx.fillStyle = i % 3 === 0 ? 'rgba(40, 26, 14, 0.7)' : i % 3 === 1 ? 'rgba(104, 72, 40, 0.55)' : 'rgba(58, 38, 20, 0.6)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, (scatter(seed + i) - 0.5) * 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(22, 13, 6, 0.5)';
  ctx.lineWidth = 5;
  for (const k of [-0.4, 0.32]) {
    ctx.beginPath();
    ctx.moveTo(-hl * 0.92, hw * k);
    ctx.quadraticCurveTo(0, hw * (k + 0.14), hl * 0.92, hw * k);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 228, 190, 0.2)';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.ellipse((scatter(seed + i * 2.3 + 40) * 2 - 1) * hl * 0.7, (scatter(seed + i * 4.1 + 50) * 2 - 1) * hw * 0.6, 9, 4, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(30, 18, 8, 0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-hl, -hw, hl * 2, hw * 2, corner);
  ctx.stroke();
}

/** A sheet of ice: pale and glossy, with a sheen across it, cracks, and a few sparkles that come and go. */
function drawIce(ctx: CanvasRenderingContext2D, pad: Pad, time: number): void {
  const { halfLength: hl, halfWidth: hw } = pad;
  const seed = pad.x * 0.011 + pad.y * 0.019;
  const corner = Math.min(hw, 30);
  const sheet = ctx.createLinearGradient(-hl, -hw, hl, hw);
  sheet.addColorStop(0, 'rgba(214, 242, 255, 0.9)');
  sheet.addColorStop(0.55, 'rgba(160, 214, 244, 0.88)');
  sheet.addColorStop(1, 'rgba(206, 238, 255, 0.9)');
  ctx.fillStyle = sheet;
  ctx.beginPath();
  ctx.roundRect(-hl, -hw, hl * 2, hw * 2, corner);
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  for (const x of [-hl * 0.45, hl * 0.2]) {
    ctx.beginPath();
    ctx.moveTo(x, -hw);
    ctx.lineTo(x + hl * 0.28, -hw);
    ctx.lineTo(x + hl * 0.28 - hw * 0.7, hw);
    ctx.lineTo(x - hw * 0.7, hw);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  for (let i = 0; i < 5; i++) {
    let x = (scatter(seed + i * 2.7) * 2 - 1) * hl * 0.8;
    let y = (scatter(seed + i * 4.3) * 2 - 1) * hw * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let j = 1; j <= 3; j++) {
      x += (scatter(seed + i * 9.1 + j) - 0.5) * hl * 0.45;
      y += (scatter(seed + i * 6.7 + j * 2) - 0.5) * hw * 0.8;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 5; i++) {
    const glint = Math.sin(time * 3 + i * 1.9 + seed);
    if (glint < 0.4) continue;
    const x = (scatter(seed + i * 5.3 + 70) * 2 - 1) * hl * 0.8;
    const y = (scatter(seed + i * 3.9 + 80) * 2 - 1) * hw * 0.7;
    const r = 2.5 + 3 * glint;
    ctx.fillRect(x - r, y - 0.8, r * 2, 1.6);
    ctx.fillRect(x - 0.8, y - r, 1.6, r * 2);
  }
  ctx.strokeStyle = 'rgba(110, 180, 224, 0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-hl, -hw, hl * 2, hw * 2, corner);
  ctx.stroke();
}
