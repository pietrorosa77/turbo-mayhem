import type { Pad } from '../game/pads';

const BOOST_EDGE = 'rgba(255, 210, 63, 0.9)';

/** A boost strip and a ramp, painted on the road in the world, at the pad's place and turned the way the road runs. */
export function drawPad(ctx: CanvasRenderingContext2D, pad: Pad, time: number): void {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  if (pad.kind === 'boost') drawBoost(ctx, pad, time);
  else drawRamp(ctx, pad);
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
