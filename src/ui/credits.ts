import type { Action } from '../core/input';
import { CAR_COLORS, CAR_MODEL_ORDER } from '../game/data';
import { carPreviewUrl } from '../render/sprites';
import { h } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

const ROLES = [
  { title: 'CODE', text: 'The engine, the physics, the computer drivers, the track generator, the weapons and the split screen.' },
  { title: 'GRAPHICS', text: 'Every car, track, tree and explosion. Nothing is a picture: it is all drawn by the code.' },
  { title: 'SOUND', text: 'Engines, guns, crashes and four original songs, all played live by the browser.' },
];

const INSPIRATIONS = [
  { name: 'SUPER CARS II', note: 'Fast cars, big guns and a championship to win' },
  { name: 'MICRO MACHINES', note: 'Tiny cars and top-down chaos' },
  { name: 'ALL TERRAIN RACING', note: 'Racing on whatever the road throws at you' },
];

/** How far an arrow key moves the roll. */
const NUDGE = 150;

/**
 * The credits: a roll that scrolls by itself. The mouse over it holds it, the wheel and the arrows move it, and
 * people who asked for reduced motion get a plain page to scroll instead.
 */
export function createCreditsScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const back = h('button', { class: 'btn', type: 'button' }, 'BACK');
  menu.add({ el: back, onActivate: close });

  const section = (kicker: string, ...children: (HTMLElement | null)[]): HTMLElement =>
    h('section', { class: 'credits-block' }, h('div', { class: 'credits-kicker' }, kicker), ...children);

  const roll = h(
    'div',
    { class: 'credits-roll' },
    h('div', { class: 'logo' }, h('span', { class: 'logo-top' }, 'TURBO'), h('span', { class: 'logo-bottom' }, 'MAYHEM')),
    h('p', { class: 'tagline' }, 'Race. Shoot. Upgrade. Win the championship.'),
    h(
      'div',
      { class: 'credits-cars' },
      ...CAR_MODEL_ORDER.map((id, i) => h('img', { src: carPreviewUrl(id, CAR_COLORS[(i * 2 + 1) % CAR_COLORS.length]!, i + 1, 150), alt: '' })),
    ),
    section(
      'CREATED BY',
      h('div', { class: 'credits-name' }, 'PIETRO ROSA'),
      h('div', { class: 'credits-roles' }, ...ROLES.map((r) => h('div', { class: 'credits-role' }, h('b', null, r.title), h('span', null, r.text)))),
    ),
    section(
      'WITH THANKS TO',
      h('p', { class: 'credits-lead' }, 'the games that made me want to build this one'),
      ...INSPIRATIONS.map((g) => h('div', { class: 'credits-game' }, h('b', null, g.name), h('span', null, g.note))),
      h('p', { class: 'credits-lead' }, 'for the inspiration'),
    ),
    section(
      'BUILT WITH',
      h('div', { class: 'credits-tech' }, 'TypeScript  ·  Vite  ·  HTML5 Canvas  ·  Web Audio'),
      h('p', { class: 'credits-lead' }, 'No game engine, no sprite sheets, no sound files.'),
    ),
    section('THANK YOU FOR PLAYING', h('div', { class: 'credits-flag' }, '🏁')),
    h(
      'p',
      { class: 'credits-fine' },
      'An independent fan project made for fun. Super Cars II, Micro Machines and All Terrain Racing belong to their respective owners and have no connection with this game.',
    ),
    h('p', { class: 'credits-fine' }, '© 2026 Pietro Rosa'),
  );
  const view = h('div', { class: 'credits-view' }, roll);

  /* ------------------------------------------------------------------ roll */

  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let y = 0;
  let last = 0;
  let frame = 0;
  let held = false;

  const place = (): void => {
    roll.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
  };
  /** The roll runs from just below the window to just above it, then starts over. */
  const clampY = (): void => {
    const top = view.clientHeight;
    const bottom = -roll.offsetHeight;
    if (y < bottom) y = top;
    else if (y > top) y = top;
  };
  const tick = (now: number): void => {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!held) y -= Math.max(34, view.clientHeight * 0.058) * dt;
    clampY();
    place();
  };

  if (calm) {
    view.classList.add('plain');
  } else {
    view.addEventListener('pointerenter', () => (held = true));
    view.addEventListener('pointerleave', () => (held = false));
    view.addEventListener(
      'wheel',
      (e) => {
        y -= e.deltaY;
        clampY();
        place();
      },
      { passive: true },
    );
    // The roll needs the window's size, so it starts once the screen is on the page.
    frame = requestAnimationFrame((now) => {
      y = view.clientHeight;
      last = now;
      tick(now);
    });
  }

  const nudge = (dir: number): void => {
    if (calm) {
      view.scrollBy({ top: dir * NUDGE });
      return;
    }
    y -= dir * NUDGE;
    clampY();
    place();
  };

  const el = h(
    'div',
    { class: 'screen credits' },
    view,
    h('div', { class: 'credits-foot' }, back, h('p', { class: 'hint' }, calm ? 'ESC to go back' : 'ESC to go back  ·  ↑ ↓ or the wheel to move  ·  the mouse over the credits holds them')),
  );

  return {
    el,
    onAction: (action: Action) => {
      switch (action) {
        case 'pause':
        case 'back':
          close();
          return true;
        case 'up':
          nudge(-1);
          return true;
        case 'down':
          nudge(1);
          return true;
        default:
          return menu.handle(action);
      }
    },
    dispose: () => cancelAnimationFrame(frame),
  };
}
