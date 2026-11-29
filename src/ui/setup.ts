import type { Action } from '../core/input';
import {
  CAR_COLORS,
  CAR_MODELS,
  CAR_MODEL_ORDER,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  SEASON_LENGTHS,
} from '../game/data';
import { carPreviewUrl } from '../render/sprites';
import { append, clear, h } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

interface Selector {
  el: HTMLElement;
  refresh: () => void;
  step: (dir: number) => void;
}

function selector(label: string, render: () => (string | Node)[], step: (dir: number) => void): Selector {
  const value = h('div', { class: 'sel-value' });
  const arrow = (dir: number, glyph: string): HTMLElement =>
    h('button', {
      class: 'arrow',
      type: 'button',
      tabindex: -1,
      onclick: (e: Event) => {
        e.stopPropagation();
        step(dir);
        (e.currentTarget as HTMLElement).blur();
      },
    }, glyph);
  const el = h('div', { class: 'row selector' }, h('span', { class: 'row-label' }, label), arrow(-1, '◀'), value, arrow(1, '▶'));
  const refresh = (): void => {
    clear(value);
    append(value, render());
  };
  refresh();
  return { el, refresh, step };
}

export function createSetupScreen(app: AppApi): Screen {
  let model = 0;
  let color = 0;
  let diff = 1;
  let season = 2;
  const menu = new Menu((k) => app.sfx(k));

  const preview = h('img', { class: 'car-preview', alt: 'Selected car' });
  const carName = h('h3', { class: 'car-name' });
  const blurb = h('p', { class: 'blurb' });
  const stats = h('div', { class: 'stats' });

  const bar = (label: string, value: number): HTMLElement =>
    h('div', { class: 'stat' }, h('span', null, label), h('div', { class: 'bar' }, h('i', { style: `width:${value * 10}%` })));

  const refreshCar = (): void => {
    const m = CAR_MODELS[CAR_MODEL_ORDER[model]!];
    preview.src = carPreviewUrl(m.id, CAR_COLORS[color]!, 1, 360);
    carName.textContent = m.name;
    blurb.textContent = m.blurb;
    clear(stats);
    append(stats, [bar('SPEED', m.stats.speed), bar('ACCELERATION', m.stats.accel), bar('HANDLING', m.stats.handling), bar('ARMOR', m.stats.armor)]);
  };

  const wrap = (v: number, dir: number, n: number): number => (((v + dir) % n) + n) % n;

  const carSel = selector('CAR', () => [CAR_MODELS[CAR_MODEL_ORDER[model]!].name], (d) => {
    model = wrap(model, d, CAR_MODEL_ORDER.length);
    carSel.refresh();
    refreshCar();
    app.sfx('move');
  });
  const colorSel = selector(
    'COLOR',
    () => [h('span', { class: 'swatch', style: `background:${CAR_COLORS[color]}` })],
    (d) => {
      color = wrap(color, d, CAR_COLORS.length);
      colorSel.refresh();
      refreshCar();
      app.sfx('move');
    },
  );

  const nameInput = h('input', {
    class: 'name-input',
    type: 'text',
    maxlength: 14,
    value: 'Racer',
    spellcheck: 'false',
    autocomplete: 'off',
  });
  const nameRow = h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'DRIVER'), nameInput);

  const diffSel = selector(
    'DIFFICULTY',
    () => {
      const d = DIFFICULTIES[DIFFICULTY_ORDER[diff]!];
      return [h('strong', null, d.name), h('small', null, d.blurb)];
    },
    (d) => {
      diff = wrap(diff, d, DIFFICULTY_ORDER.length);
      diffSel.refresh();
      app.sfx('move');
    },
  );
  const seasonSel = selector('SEASON', () => [h('strong', null, `${SEASON_LENGTHS[season]} races`)], (d) => {
    season = wrap(season, d, SEASON_LENGTHS.length);
    seasonSel.refresh();
    app.sfx('move');
  });

  const start = (): void => {
    app.sfx('select');
    app.startChampionship({
      name: nameInput.value,
      modelId: CAR_MODEL_ORDER[model]!,
      color: CAR_COLORS[color]!,
      difficulty: DIFFICULTY_ORDER[diff]!,
      totalRaces: SEASON_LENGTHS[season]!,
    });
  };
  const startBtn = h('button', { class: 'btn big primary', type: 'button' }, 'START CHAMPIONSHIP');
  const backBtn = h('button', { class: 'btn', type: 'button' }, 'BACK');
  const goBack = (): void => {
    app.sfx('back');
    app.toTitle();
  };

  menu.add({ el: carSel.el, onLeft: () => carSel.step(-1), onRight: () => carSel.step(1), onActivate: () => menu.select(1) });
  menu.add({ el: colorSel.el, onLeft: () => colorSel.step(-1), onRight: () => colorSel.step(1), onActivate: () => menu.select(2) });
  let focusTimer = 0;
  menu.add({
    el: nameRow,
    activateOnClick: false,
    onFocus: (focused) => {
      // Cancel any pending focus so a stale callback can't pull the caret back after the selection moved on.
      window.clearTimeout(focusTimer);
      if (focused) focusTimer = window.setTimeout(() => nameInput.focus(), 0);
      else nameInput.blur();
    },
    onActivate: () => menu.select(3),
  });
  menu.add({ el: diffSel.el, onLeft: () => diffSel.step(-1), onRight: () => diffSel.step(1), onActivate: () => menu.select(4) });
  menu.add({ el: seasonSel.el, onLeft: () => seasonSel.step(-1), onRight: () => seasonSel.step(1), onActivate: () => menu.select(5) });
  menu.add({ el: startBtn, onActivate: start });
  menu.add({ el: backBtn, onActivate: goBack });
  refreshCar();

  const el = h(
    'div',
    { class: 'screen setup' },
    h(
      'div',
      { class: 'panel wide' },
      h('h2', null, 'NEW CHAMPIONSHIP'),
      h(
        'div',
        { class: 'setup-grid' },
        h('div', { class: 'car-card' }, preview, carName, blurb, stats),
        h('div', { class: 'rows' }, carSel.el, colorSel.el, nameRow, diffSel.el, seasonSel.el, h('div', { class: 'actions' }, startBtn, backBtn)),
      ),
      h('p', { class: 'hint' }, '↑ ↓ select   ·   ← → change   ·   ENTER confirm'),
    ),
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'back' && document.activeElement === nameInput) return false;
      if (action === 'pause') {
        goBack();
        return true;
      }
      return menu.handle(action);
    },
  };
}
