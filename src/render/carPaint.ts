import { TAU } from '../core/math';
import { drawRoundel, fillPoly, glassFill, inBody, symmetric, type CarKit } from './carArt';
import { shade } from './color';

/*
 * The cars that are not saloon-shaped. Each painter draws what is on top of the body: the cabin or cockpit, vents,
 * lights, wings and the number on the roof. The body itself (its outline and colour) and the wheels are drawn for it.
 * Positions are given as a fraction t of the length from the tail (0) to the nose (1) and as multiples of the width.
 */

const DARK = '#0d0d11';
const METAL = '#15151a';
const CHROME = '#c9ced8';
const SHEEN = 'rgba(170,215,255,0.28)';
const CREASE = 'rgba(0,0,0,0.35)';

/** A low wedge supercar: far-forward cabin, louvred engine deck, big side intakes and a wide wing. */
export function paintStiletto(k: CarKit): void {
  const { ctx, L, W, color } = k;
  const x = k.x;

  inBody(k, () => {
    // The engine deck at the back: a dark panel with louvres.
    ctx.fillStyle = shade(color, -0.5);
    fillPoly(ctx, symmetric(k, [[0.07, 0.34], [0.36, 0.28]]), 0.6);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < 6; i++) {
      const t = 0.1 + i * 0.047;
      const v = (0.34 - (t - 0.07) * 0.207) * W - 0.6;
      ctx.beginPath();
      ctx.moveTo(x(t), -v);
      ctx.lineTo(x(t), v);
      ctx.stroke();
    }
    // Big intakes in the flanks, ahead of the rear wheels.
    ctx.fillStyle = DARK;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x(0.33), s * 0.5 * W);
      ctx.lineTo(x(0.5), s * 0.5 * W);
      ctx.lineTo(x(0.5), s * 0.385 * W);
      ctx.closePath();
      ctx.fill();
    }
    // The nose is a flat blade with a slot in it, and creases run back from it to the windscreen.
    fillPoly(ctx, symmetric(k, [[0.925, 0.085], [0.975, 0.065]]), 0.4);
    ctx.strokeStyle = CREASE;
    ctx.lineWidth = 0.5;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x(0.7), s * 0.19 * W);
      ctx.lineTo(x(0.96), s * 0.115 * W);
      ctx.stroke();
    }
  });

  // The cabin sits far forward: glass all round under a narrow roof.
  ctx.fillStyle = glassFill(ctx, W);
  fillPoly(ctx, symmetric(k, [[0.33, 0.29], [0.41, 0.335], [0.55, 0.345], [0.7, 0.19]]), 1.2);
  ctx.fillStyle = shade(color, 0.14);
  fillPoly(ctx, symmetric(k, [[0.385, 0.2], [0.55, 0.215]]), 0.8);
  ctx.fillStyle = SHEEN;
  fillPoly(ctx, [[x(0.575), -0.2 * W], [x(0.665), -0.125 * W], [x(0.63), 0], [x(0.575), -0.04 * W]], 0.5);
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 0.45;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x(0.55), s * 0.345 * W);
    ctx.lineTo(x(0.7), s * 0.19 * W);
    ctx.stroke();
  }

  // Slim, angled headlights.
  ctx.fillStyle = '#fff6c4';
  for (const s of [-1, 1]) {
    fillPoly(ctx, [[x(0.865), s * 0.26 * W], [x(0.935), s * 0.17 * W], [x(0.94), s * 0.135 * W], [x(0.87), s * 0.205 * W]], 0.3);
  }

  // A wide wing across the tail, a light bar along it and two exhausts behind the deck.
  ctx.fillStyle = '#141418';
  ctx.fillRect(x(0) - 1.4, -0.56 * W, 0.075 * L, 1.12 * W);
  ctx.fillStyle = shade(color, -0.1);
  ctx.fillRect(x(0) - 1.4, -0.56 * W, 0.8, 1.12 * W);
  ctx.fillStyle = '#ff2a1a';
  ctx.fillRect(x(0.004), -0.36 * W, 0.03 * L, 0.72 * W);
  ctx.fillStyle = '#4a0d08';
  ctx.fillRect(x(0.004), -0.03 * W, 0.03 * L, 0.06 * W);
  ctx.fillStyle = DARK;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x(0.085), s * 0.16 * W, 0.04 * W + 0.3, 0, TAU);
    ctx.fill();
  }

  drawRoundel(ctx, k.number, x(0.47), 0, 0.19 * W);
}

/** A sleek grand tourer: long hood with a vent, cabin set back, round lights front and rear. */
export function paintFiamma(k: CarKit): void {
  const { ctx, W, color } = k;
  const x = k.x;

  inBody(k, () => {
    // A lighter power dome down the hood, with a vent in it.
    ctx.fillStyle = shade(color, 0.1);
    fillPoly(ctx, symmetric(k, [[0.57, 0.2], [0.78, 0.17], [0.95, 0.11]]), 2);
    ctx.fillStyle = DARK;
    fillPoly(ctx, symmetric(k, [[0.73, 0.075], [0.84, 0.065]]), 0.7);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 0.4;
    for (let i = 1; i < 4; i++) {
      const t = 0.73 + i * 0.0275;
      ctx.beginPath();
      ctx.moveTo(x(t), -0.07 * W);
      ctx.lineTo(x(t), 0.07 * W);
      ctx.stroke();
    }
    // Three slashes behind each front wheel.
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 0.7;
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const t = 0.6 + i * 0.035;
        ctx.beginPath();
        ctx.moveTo(x(t), s * 0.37 * W);
        ctx.lineTo(x(t + 0.025), s * 0.45 * W);
        ctx.stroke();
      }
    }
  });

  // The greenhouse, set well back, with a rounded roof.
  ctx.fillStyle = glassFill(ctx, W);
  fillPoly(ctx, symmetric(k, [[0.22, 0.22], [0.29, 0.3], [0.47, 0.31], [0.57, 0.2]]), 3);
  ctx.fillStyle = shade(color, 0.14);
  fillPoly(ctx, symmetric(k, [[0.27, 0.19], [0.37, 0.215], [0.45, 0.2]]), 2.4);
  ctx.fillStyle = SHEEN;
  fillPoly(ctx, [[x(0.475), -0.19 * W], [x(0.55), -0.15 * W], [x(0.52), -0.02 * W], [x(0.475), -0.03 * W]], 0.5);
  ctx.fillStyle = shade(color, -0.2);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(x(0.49), s > 0 ? 0.31 * W : -0.31 * W - 1.1, 1.9, 1.1, 0.5);
    ctx.fill();
  }

  // Round headlights and two round tail lights on each side.
  ctx.lineWidth = 0.4;
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.fillStyle = '#fff6c4';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x(0.925), s * 0.23 * W, 0.075 * W, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#ff3b30';
  for (const s of [-1, 1]) {
    for (const v of [0.31, 0.17]) {
      ctx.beginPath();
      ctx.arc(x(0.04), s * v * W, 0.05 * W, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }

  drawRoundel(ctx, k.number, x(0.37), 0, 0.17 * W);
}

/** An open-wheel racer: a thin body between exposed wheels, a helmet in the cockpit and a wing at each end. */
export function paintFormula(k: CarKit): void {
  const { ctx, L, W, color } = k;
  const x = k.x;

  // Wishbones from the body out to the wheels.
  ctx.strokeStyle = METAL;
  ctx.lineWidth = 0.8;
  ctx.lineCap = 'round';
  for (const [t, v] of [[0.8, 0.14], [0.2, 0.23]] as const) {
    for (const s of [-1, 1]) {
      for (const d of [-0.04, 0.04]) {
        ctx.beginPath();
        ctx.moveTo(x(t + d), s * v * W);
        ctx.lineTo(x(t), s * 0.37 * W);
        ctx.stroke();
      }
    }
  }
  ctx.lineCap = 'butt';

  inBody(k, () => {
    // A pale stripe down the nose and the intakes at the front of the sidepods.
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.fillRect(x(0.62), -0.025 * W, 0.35 * L, 0.05 * W);
    ctx.fillStyle = DARK;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(x(0.5), s > 0 ? 0.185 * W : -0.245 * W, 0.06 * L, 0.06 * W, 0.6);
      ctx.fill();
    }
  });

  // The airbox behind the driver, then the cockpit with the helmet in it.
  ctx.fillStyle = shade(color, -0.45);
  ctx.beginPath();
  ctx.roundRect(x(0.32), -0.09 * W, 0.1 * L, 0.18 * W, 1.2);
  ctx.fill();
  ctx.fillStyle = '#050507';
  ctx.fillRect(x(0.405), -0.06 * W, 0.012 * L + 0.2, 0.12 * W);
  ctx.fillStyle = '#08080c';
  ctx.beginPath();
  ctx.ellipse(x(0.52), 0, 0.075 * L, 0.12 * W, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f4f4f6';
  ctx.beginPath();
  ctx.arc(x(0.505), 0, 0.085 * W, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1b2a3a';
  ctx.beginPath();
  ctx.ellipse(x(0.505) + 0.9, 0, 0.8, 1.3, 0, 0, TAU);
  ctx.fill();

  // The front wing with its end plates.
  ctx.fillStyle = METAL;
  ctx.fillRect(x(0.935), -0.46 * W, 0.05 * L, 0.92 * W);
  ctx.fillStyle = shade(color, -0.05);
  ctx.fillRect(x(0.985) - 0.7, -0.46 * W, 0.7, 0.92 * W);
  ctx.fillStyle = shade(color, -0.35);
  for (const s of [-1, 1]) ctx.fillRect(x(0.93), s * 0.46 * W - (s > 0 ? 1 : 0), 0.065 * L, 1);

  // The rear wing on its pillar.
  ctx.fillStyle = METAL;
  ctx.fillRect(x(0.045), -0.03 * W, 0.04 * L, 0.06 * W);
  ctx.fillRect(x(-0.015), -0.44 * W, 0.075 * L, 0.88 * W);
  ctx.fillStyle = shade(color, -0.05);
  ctx.fillRect(x(-0.015), -0.44 * W, 0.7, 0.88 * W);
  ctx.fillStyle = shade(color, -0.35);
  for (const s of [-1, 1]) ctx.fillRect(x(-0.02), s * 0.44 * W - (s > 0 ? 1 : 0), 0.095 * L, 1);

  drawRoundel(ctx, k.number, x(0.19), 0, 0.17 * W);
}

/** A hot rod: a small cab at the back and a long hood with the engine out in the open. */
export function paintHotRod(k: CarKit): void {
  const { ctx, L, W, color } = k;
  const x = k.x;

  // Stub axles between the narrow hood and the open front wheels.
  ctx.strokeStyle = METAL;
  ctx.lineWidth = 1.3;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x(0.8), s * 0.3 * W);
    ctx.lineTo(x(0.8), s * 0.43 * W);
    ctx.stroke();
  }

  inBody(k, () => {
    // Flames licking back along the hood.
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ff7a1a';
      fillPoly(ctx, [[x(0.93), s * 0.18 * W], [x(0.6), s * 0.235 * W], [x(0.93), s * 0.28 * W]]);
      fillPoly(ctx, [[x(0.93), s * 0.1 * W], [x(0.74), s * 0.135 * W], [x(0.93), s * 0.16 * W]]);
      ctx.fillStyle = '#ffd23f';
      fillPoly(ctx, [[x(0.93), s * 0.21 * W], [x(0.72), s * 0.235 * W], [x(0.93), s * 0.26 * W]]);
    }
    // Lines between the cab and the fenders.
    ctx.strokeStyle = CREASE;
    ctx.lineWidth = 0.5;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x(0.08), s * 0.33 * W);
      ctx.lineTo(x(0.36), s * 0.33 * W);
      ctx.stroke();
    }
  });

  // The small cab: a rear window, the roof and a low windscreen.
  ctx.fillStyle = glassFill(ctx, W);
  fillPoly(ctx, symmetric(k, [[0.075, 0.2], [0.12, 0.215]]), 0.5);
  fillPoly(ctx, symmetric(k, [[0.305, 0.28], [0.375, 0.235]]), 0.8);
  ctx.fillStyle = shade(color, 0.12);
  fillPoly(ctx, symmetric(k, [[0.12, 0.27], [0.305, 0.27]]), 2.4);
  ctx.fillStyle = SHEEN;
  fillPoly(ctx, [[x(0.315), -0.25 * W], [x(0.36), -0.2 * W], [x(0.34), -0.05 * W], [x(0.315), -0.08 * W]], 0.4);

  // The engine: valve covers either side of a supercharger with a scoop, and four exhaust pipes each side.
  ctx.fillStyle = '#5f6471';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(x(0.5), s > 0 ? 0.125 * W : -0.215 * W, 0.3 * L, 0.09 * W, 1);
    ctx.fill();
  }
  ctx.fillStyle = '#17171c';
  ctx.beginPath();
  ctx.roundRect(x(0.52), -0.115 * W, 0.2 * L, 0.23 * W, 1.8);
  ctx.fill();
  ctx.strokeStyle = CHROME;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.roundRect(x(0.52) + 0.5, -0.115 * W + 0.5, 0.2 * L - 1, 0.23 * W - 1, 1.4);
  ctx.stroke();
  ctx.fillStyle = '#050507';
  fillPoly(ctx, symmetric(k, [[0.64, 0.065], [0.72, 0.085]]), 0.4);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 0.35;
  for (let i = 1; i < 4; i++) {
    const t = 0.64 + i * 0.02;
    ctx.beginPath();
    ctx.moveTo(x(t), -0.07 * W);
    ctx.lineTo(x(t), 0.07 * W);
    ctx.stroke();
  }
  ctx.fillStyle = '#8d93a1';
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.roundRect(x(0.43 + i * 0.055), s * 0.265 * W - 0.5, 0.04 * L, 1, 0.5);
      ctx.fill();
    }
  }

  // The grille and the headlights on stalks, a light at each back corner.
  ctx.fillStyle = CHROME;
  ctx.beginPath();
  ctx.roundRect(x(0.945), -0.19 * W, 0.03 * L, 0.38 * W, 0.6);
  ctx.fill();
  ctx.strokeStyle = '#2a2a30';
  ctx.lineWidth = 0.4;
  for (const v of [-0.1, 0, 0.1]) {
    ctx.beginPath();
    ctx.moveTo(x(0.945), v * W);
    ctx.lineTo(x(0.975), v * W);
    ctx.stroke();
  }
  for (const s of [-1, 1]) {
    ctx.fillStyle = CHROME;
    ctx.beginPath();
    ctx.arc(x(0.895), s * 0.25 * W, 0.085 * W, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff6c4';
    ctx.beginPath();
    ctx.arc(x(0.895), s * 0.25 * W, 0.06 * W, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ff3b30';
  for (const s of [-1, 1]) ctx.fillRect(x(0.008), s * 0.25 * W - 1.2, 0.03 * L, 2.4);

  drawRoundel(ctx, k.number, x(0.21), 0, 0.19 * W);
}

/** A pickup: an open bed with ribs and wheel humps behind a short cab, a roll bar and a roof light bar. */
export function paintHauler(k: CarKit): void {
  const { ctx, L, W, color } = k;
  const x = k.x;
  const bx = x(0.035);
  const bw = 0.435 * L;

  // The bed: walls, a dark ribbed floor and a hump over each rear wheel.
  ctx.fillStyle = shade(color, -0.32);
  ctx.beginPath();
  ctx.roundRect(bx, -0.44 * W, bw, 0.88 * W, 1.6);
  ctx.fill();
  ctx.fillStyle = '#17181d';
  ctx.beginPath();
  ctx.roundRect(bx + 1.4, -0.44 * W + 1.4, bw - 2.8, 0.88 * W - 2.8, 1);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 5; i++) {
    const xx = x(0.1 + i * 0.07);
    ctx.beginPath();
    ctx.moveTo(xx, -0.44 * W + 1.4);
    ctx.lineTo(xx, 0.44 * W - 1.4);
    ctx.stroke();
  }
  ctx.fillStyle = shade(color, -0.12);
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(x(0.12), s > 0 ? 0.3 * W : -0.4 * W, 0.15 * L, 0.1 * W, 1.2);
    ctx.fill();
  }

  // The tailgate handle, the tail lights and a tow hitch.
  ctx.fillStyle = METAL;
  ctx.fillRect(x(0.009), -0.06 * W, 0.016 * L, 0.12 * W);
  ctx.fillStyle = '#26262c';
  ctx.fillRect(x(0) - 1.8, -0.05 * W, 2.6, 0.1 * W);
  ctx.fillStyle = '#ff3b30';
  for (const s of [-1, 1]) ctx.fillRect(x(0.004), s * 0.43 * W - (s > 0 ? 2.4 : 0), 0.024 * L, 2.4);

  // A roll bar behind the cab, then the rear window, the roof and the windscreen.
  ctx.fillStyle = METAL;
  ctx.fillRect(x(0.472), -0.43 * W, 0.014 * L, 0.86 * W);
  ctx.fillStyle = glassFill(ctx, W);
  fillPoly(ctx, symmetric(k, [[0.492, 0.34], [0.54, 0.36]]), 1);
  fillPoly(ctx, symmetric(k, [[0.7, 0.365], [0.805, 0.32]]), 1);
  ctx.fillStyle = shade(color, 0.14);
  fillPoly(ctx, symmetric(k, [[0.54, 0.37], [0.7, 0.37]]), 2);
  ctx.fillStyle = SHEEN;
  fillPoly(ctx, [[x(0.71), -0.3 * W], [x(0.78), -0.24 * W], [x(0.745), -0.03 * W], [x(0.71), -0.07 * W]], 0.5);

  // A raised panel on the hood, the grille, square headlights and driving lamps at the foot of the windscreen.
  ctx.fillStyle = shade(color, 0.1);
  ctx.beginPath();
  ctx.roundRect(x(0.84), -0.12 * W, 0.09 * L, 0.24 * W, 1.5);
  ctx.fill();
  ctx.strokeStyle = CREASE;
  ctx.lineWidth = 0.5;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x(0.805), s * 0.32 * W);
    ctx.lineTo(x(0.96), s * 0.3 * W);
    ctx.stroke();
  }
  ctx.fillStyle = '#101014';
  ctx.fillRect(x(0.968), -0.3 * W, 0.024 * L, 0.6 * W);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 0.4;
  for (const v of [-0.15, 0, 0.15]) {
    ctx.beginPath();
    ctx.moveTo(x(0.968), v * W);
    ctx.lineTo(x(0.992), v * W);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff6c4';
  for (const s of [-1, 1]) ctx.fillRect(x(0.95), s > 0 ? 0.32 * W : -0.32 * W - 2.4, 0.026 * L, 2.4);
  ctx.fillStyle = '#ffe9a8';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(x(0.822), i * 0.11 * W, 0.9, 0, TAU);
    ctx.fill();
  }

  drawRoundel(ctx, k.number, x(0.62), 0, 0.14 * W);
}

/** A tiny round microcar: an egg-shaped glass bubble, bug-eye headlights and little round tail lights. */
export function paintBubble(k: CarKit): void {
  const { ctx, L, W, color } = k;
  const x = k.x;

  ctx.fillStyle = glassFill(ctx, W);
  ctx.beginPath();
  ctx.ellipse(x(0.49), 0, 0.31 * L, 0.37 * W, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = shade(color, 0.14);
  ctx.beginPath();
  ctx.ellipse(x(0.48), 0, 0.2 * L, 0.27 * W, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = SHEEN;
  fillPoly(ctx, [[x(0.66), -0.22 * W], [x(0.76), -0.12 * W], [x(0.72), 0], [x(0.66), -0.05 * W]], 0.6);

  ctx.lineWidth = 0.4;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#fff6c4';
    ctx.beginPath();
    ctx.arc(x(0.9), s * 0.31 * W, 0.115 * W, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(x(0.9) - 0.5, s * 0.31 * W - 0.5, 0.04 * W, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#ff3b30';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x(0.07), s * 0.36 * W, 0.07 * W, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  drawRoundel(ctx, k.number, x(0.48), 0, 0.2 * W);
}
