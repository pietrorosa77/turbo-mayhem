import type { Action } from '../core/input';
import { counted, gameCounter } from '../core/analytics';
import { CAR_COLORS, CAR_MODEL_ORDER } from '../game/data';
import { carPreviewUrl } from '../render/sprites';
import { rollAdvance, rollMove, rollStart, type RollSize } from './creditsRoll';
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

/** Where the code lives: the roll shows it, and the SOURCE CODE button opens it. */
const SOURCE_URL = 'https://github.com/pietrorosa77/turbo-mayhem';

/** How far an arrow key moves the roll. */
const NUDGE = 150;

/**
 * The credits: a roll that scrolls by itself, starting with the logo already in view. The wheel, the arrows and a
 * drag move it by hand, and people who asked for reduced motion get a plain page to scroll instead.
 */
export function createCreditsScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const back = h('button', { class: 'btn', type: 'button' }, 'BACK');
  const source = h('a', { class: 'btn', href: SOURCE_URL, target: '_blank', rel: 'noopener noreferrer' }, 'SOURCE CODE ↗');
  // BACK and SOURCE CODE are one item of the menu, as CAREER and CREDITS are on the title screen (the arrows move the roll here, so
  // up and down cannot pick between two items): left and right, or the mouse, say which of the two buttons is meant.
  let choice = 0;
  const choose = (to: number): void => {
    choice = to;
    back.classList.toggle('on', to === 0);
    source.classList.toggle('on', to === 1);
  };
  choose(0);
  back.addEventListener('mouseenter', () => choose(0));
  source.addEventListener('mouseenter', () => choose(1));
  back.addEventListener('click', () => choose(0));
  // The row opens the page, the same for a key, a click and a pad; the link's own jump on top of that would open it twice. A middle
  // click is not a click, so it keeps the browser's own way with a link.
  source.addEventListener('click', (e) => {
    e.preventDefault();
    choose(1);
  });
  const row = h('div', { class: 'menu-row' }, back, source);
  menu.add({
    el: row,
    onLeft: () => {
      choose(0);
      app.sfx('move');
    },
    onRight: () => {
      choose(1);
      app.sfx('move');
    },
    onActivate: () => {
      if (choice === 0) {
        close();
        return;
      }
      app.sfx('select');
      window.open(SOURCE_URL, '_blank', 'noopener,noreferrer');
    },
  });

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
    section(
      'SOURCE CODE',
      h('p', { class: 'credits-lead' }, 'read it, learn from it, fork it and make your own game'),
      h('div', { class: 'credits-tech' }, SOURCE_URL.replace(/^https:\/\//, '')),
    ),
    section('THANK YOU FOR PLAYING', h('div', { class: 'credits-flag' }, '🏁')),
    h(
      'p',
      { class: 'credits-fine' },
      'An independent fan project made for fun. Super Cars II, Micro Machines and All Terrain Racing belong to their respective owners and have no connection with this game.',
    ),
    // Said only where visits are counted: a fork, a local copy or a page with the switch off counts nothing.
    counted({ hostname: location.hostname }, gameCounter(app.features().analytics))
      ? h(
          'p',
          { class: 'credits-fine' },
          'Visits to this page, and how many races and championships are played, are counted with GoatCounter, which sets no cookies and stores nothing that identifies you. Add ',
          h('span', { class: 'no-break' }, '?off=analytics'),
          ' to the address to opt out.',
        )
      : null,
    h('p', { class: 'credits-fine' }, '© 2026 Pietro Rosa'),
  );
  const view = h('div', { class: 'credits-view' }, roll);

  /* ------------------------------------------------------------------ roll */

  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const size = (): RollSize => ({ view: view.clientHeight, roll: roll.offsetHeight });
  let y = 0;
  let last = 0;
  let frame = 0;
  let started = false;
  let drag: { id: number; y: number } | null = null;

  const place = (): void => {
    roll.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
  };
  const tick = (now: number): void => {
    frame = requestAnimationFrame(tick);
    const s = size();
    // The window is measured once the screen is on the page.
    if (s.view === 0) return;
    if (!started) {
      started = true;
      y = rollStart(s);
      last = now;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!drag) y = rollAdvance(y, dt, s);
    place();
  };
  const move = (delta: number): void => {
    if (calm) {
      view.scrollBy({ top: -delta });
      return;
    }
    y = rollMove(y, delta, size());
    place();
  };

  if (calm) {
    view.classList.add('plain');
  } else {
    // The roll never waits for the mouse: a pointer resting on the page when the credits open must not stop it.
    view.addEventListener(
      'wheel',
      (e) => {
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.clientHeight : 1;
        move(-e.deltaY * unit);
      },
      { passive: true },
    );
    view.addEventListener('pointerdown', (e) => {
      drag = { id: e.pointerId, y: e.clientY };
      view.setPointerCapture(e.pointerId);
    });
    view.addEventListener('pointermove', (e) => {
      if (drag?.id !== e.pointerId) return;
      move(e.clientY - drag.y);
      drag.y = e.clientY;
    });
    const drop = (e: PointerEvent): void => {
      if (drag?.id === e.pointerId) drag = null;
    };
    view.addEventListener('pointerup', drop);
    view.addEventListener('pointercancel', drop);
    frame = requestAnimationFrame(tick);
  }

  const el = h(
    'div',
    { class: 'screen credits' },
    view,
    h(
      'div',
      { class: 'credits-foot' },
      row,
      h('p', { class: 'hint kbd' }, calm ? 'ESC to go back  ·  ← → pick a button' : 'ESC to go back  ·  ← → pick a button  ·  ↑ ↓, the wheel or a drag to move'),
    ),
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
          move(NUDGE);
          return true;
        case 'down':
          move(-NUDGE);
          return true;
        default:
          return menu.handle(action);
      }
    },
    dispose: () => cancelAnimationFrame(frame),
  };
}
