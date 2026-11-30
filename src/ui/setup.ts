import type { Action } from '../core/input';
import {
  CAR_COLORS,
  CAR_MODELS,
  CAR_MODEL_ORDER,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  FIELD_SIZE,
  INFINITE_MONEY,
  MAX_PLAYERS,
  SEASON_LENGTHS,
  THEMES,
} from '../game/data';
import {
  BUDGET_CHOICES,
  LAP_CHOICES,
  MODES,
  MODE_ORDER,
  TARGET_CHOICES,
  THEME_CHOICES,
  carsAfterPlayersChange,
  clampCars,
  isDeathRace,
  stepCars,
  type GameMode,
} from '../game/modes';
import { carPreviewUrl } from '../render/sprites';
import { append, clear, h, money } from './dom';
import { Menu, type MenuItem } from './menu';
import { selector, type Selector } from './selector';
import type { AppApi, Screen } from './types';

/** What one person chose: indexes into the car and color lists, and a driver name. */
interface Pick {
  model: number;
  color: number;
  name: string;
}

const wrap = (v: number, dir: number, n: number): number => (((v + dir) % n) + n) % n;

const START_LABEL: Record<GameMode, string> = { championship: 'START CHAMPIONSHIP', race: 'START RACE', practice: 'START PRACTICE' };
const TITLE: Record<GameMode, string> = { championship: 'NEW CHAMPIONSHIP', race: 'SINGLE RACE', practice: 'PRACTICE' };

export function createSetupScreen(app: AppApi, mode: GameMode = 'championship', players = 1, carsAtStart: number = FIELD_SIZE): Screen {
  let count = Math.min(MAX_PLAYERS, Math.max(1, Math.round(players)));
  /** How many cars a single race has, the players included. */
  let cars = clampCars(carsAtStart, count);
  /** The player whose car, color and name are on screen. */
  let who = 0;
  let diff = 1;
  let season = 2;
  let lapsIx = 0;
  let themeIx = 0;
  let budgetIx = 2;
  let targetsIx = 1;
  let fightBack = false;
  const picks: Pick[] = Array.from({ length: MAX_PLAYERS }, (_, i) => ({
    model: i % CAR_MODEL_ORDER.length,
    color: i,
    name: i === 0 ? 'Racer' : `Racer ${i + 1}`,
  }));
  const menu = new Menu((k) => app.sfx(k));
  const me = (): Pick => picks[who]!;
  const swatch = (color: number): HTMLElement => h('span', { class: 'swatch', style: `background:${CAR_COLORS[color]}` });

  const preview = h('img', { class: 'car-preview', alt: 'Selected car' });
  const carName = h('h3', { class: 'car-name' });
  const blurb = h('p', { class: 'blurb' });
  const stats = h('div', { class: 'stats' });
  const roster = h('div', { class: 'roster' });

  const bar = (label: string, value: number): HTMLElement =>
    h('div', { class: 'stat' }, h('span', null, label), h('div', { class: 'bar' }, h('i', { style: `width:${value * 10}%` })));

  /** Two players on the same color would be hard to tell apart in the results. */
  const taken = (color: number, except: number): boolean => picks.slice(0, count).some((p, i) => i !== except && p.color === color);
  const freeColor = (from: number, dir: number, except: number): number => {
    let c = from;
    for (let n = 0; n < CAR_COLORS.length; n++) {
      c = wrap(c, dir, CAR_COLORS.length);
      if (!taken(c, except)) return c;
    }
    return from;
  };
  const separateColors = (): void => {
    for (let i = 1; i < count; i++) {
      if (picks.slice(0, i).some((p) => p.color === picks[i]!.color)) picks[i]!.color = freeColor(picks[i]!.color, 1, i);
    }
  };

  const nameInput = h('input', {
    class: 'name-input',
    type: 'text',
    maxlength: 14,
    value: me().name,
    spellcheck: 'false',
    autocomplete: 'off',
    oninput: () => {
      me().name = nameInput.value;
    },
  });
  const nameRow = h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'DRIVER'), nameInput);

  const refreshCar = (): void => {
    const pick = me();
    const m = CAR_MODELS[CAR_MODEL_ORDER[pick.model]!];
    preview.src = carPreviewUrl(m.id, CAR_COLORS[pick.color]!, 1, 360);
    carName.textContent = m.name;
    blurb.textContent = m.blurb;
    clear(stats);
    append(stats, [bar('SPEED', m.stats.speed), bar('ACCELERATION', m.stats.accel), bar('HANDLING', m.stats.handling), bar('ARMOR', m.stats.armor)]);
    clear(roster);
    roster.style.display = count > 1 ? '' : 'none';
    for (let i = 0; i < count; i++) {
      const p = picks[i]!;
      roster.append(
        h(
          'button',
          {
            class: `roster-pill${i === who ? ' on' : ''}`,
            type: 'button',
            tabindex: -1,
            onclick: (e: Event) => {
              switchTo(i);
              (e.currentTarget as HTMLElement).blur();
            },
          },
          swatch(p.color),
          h('b', null, `P${i + 1}`),
          h('small', null, CAR_MODELS[CAR_MODEL_ORDER[p.model]!].name),
        ),
      );
    }
  };

  const countSel: Selector = selector(
    'PLAYERS',
    () => [h('strong', null, count === 1 ? '1 PLAYER' : `${count} PLAYERS`), h('small', null, count === 1 ? 'against the computer' : 'split screen')],
    (d) => {
      const before = count;
      count = wrap(count - 1, d, MAX_PLAYERS) + 1;
      cars = carsAfterPlayersChange(cars, before, count);
      who = Math.min(who, count - 1);
      separateColors();
      nameInput.value = me().name;
      refreshAll();
      app.sfx('move');
    },
  );
  const playerSel: Selector = selector('PLAYER', () => [h('span', { class: 'sel-inline' }, swatch(me().color), h('strong', null, `Player ${who + 1}`))], (d) => switchTo(wrap(who, d, count)));
  const carSel: Selector = selector('CAR', () => [CAR_MODELS[CAR_MODEL_ORDER[me().model]!].name], (d) => {
    me().model = wrap(me().model, d, CAR_MODEL_ORDER.length);
    refreshAll();
    app.sfx('move');
  });
  const colorSel: Selector = selector('COLOR', () => [swatch(me().color)], (d) => {
    me().color = freeColor(me().color, d, who);
    refreshAll();
    app.sfx('move');
  });
  const diffSel: Selector = selector(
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
  const seasonSel: Selector = selector('SEASON', () => [h('strong', null, `${SEASON_LENGTHS[season]} races`)], (d) => {
    season = wrap(season, d, SEASON_LENGTHS.length);
    seasonSel.refresh();
    app.sfx('move');
  });
  const modeSel: Selector = selector(
    'MODE',
    () => [h('strong', null, MODES[mode].name.toUpperCase()), h('small', null, MODES[mode].blurb)],
    (d) => {
      mode = MODE_ORDER[wrap(MODE_ORDER.indexOf(mode), d, MODE_ORDER.length)]!;
      refreshAll();
      app.sfx('move');
    },
  );
  const lapsSel: Selector = selector(
    'LAPS',
    () => {
      const laps = LAP_CHOICES[lapsIx]!;
      return [h('strong', null, laps === 0 ? 'AUTO' : `${laps} LAPS`), h('small', null, laps === 0 ? 'the track decides' : 'a short or a long race')];
    },
    (d) => {
      lapsIx = wrap(lapsIx, d, LAP_CHOICES.length);
      lapsSel.refresh();
      app.sfx('move');
    },
  );
  const carsSel: Selector = selector(
    'CARS',
    () => {
      const computer = cars - count;
      return [h('strong', null, `${cars} CARS`), h('small', null, computer > 0 ? `${computer} computer ${computer === 1 ? 'driver' : 'drivers'}` : 'only the players: a death race')];
    },
    (d) => {
      cars = stepCars(cars, d, count);
      refreshAll();
      app.sfx('move');
    },
  );
  const trackSel: Selector = selector(
    'TRACK',
    () => {
      const theme = THEME_CHOICES[themeIx]!;
      return [h('strong', null, theme === 'random' ? 'RANDOM' : THEMES[theme].name), h('small', null, theme === 'random' ? 'any kind of scenery' : 'a new layout every time')];
    },
    (d) => {
      themeIx = wrap(themeIx, d, THEME_CHOICES.length);
      trackSel.refresh();
      app.sfx('move');
    },
  );
  const budgetSel: Selector = selector(
    'BUDGET',
    () => {
      const budget = BUDGET_CHOICES[budgetIx]!;
      return [h('strong', null, budget >= INFINITE_MONEY ? 'UNLIMITED' : money(budget)), h('small', null, budget === 0 ? 'start with the basic weapons' : 'to spend in the garage')];
    },
    (d) => {
      budgetIx = wrap(budgetIx, d, BUDGET_CHOICES.length);
      budgetSel.refresh();
      app.sfx('move');
    },
  );
  const targetsSel: Selector = selector(
    'TARGETS',
    () => [h('strong', null, `${TARGET_CHOICES[targetsIx]} CARS`), h('small', null, 'computer cars to practise on')],
    (d) => {
      targetsIx = wrap(targetsIx, d, TARGET_CHOICES.length);
      targetsSel.refresh();
      app.sfx('move');
    },
  );
  const fightSel: Selector = selector(
    'FIGHT BACK',
    () => [h('strong', null, fightBack ? 'ON' : 'OFF'), h('small', null, fightBack ? 'the computer shoots at you' : 'the computer only drives')],
    () => {
      fightBack = !fightBack;
      fightSel.refresh();
      app.sfx('move');
    },
  );

  const switchTo = (player: number): void => {
    who = player;
    nameInput.value = me().name;
    refreshAll();
    app.sfx('move');
  };

  const start = (): void => {
    app.sfx('select');
    const people = picks.slice(0, count).map((p) => ({ name: p.name, modelId: CAR_MODEL_ORDER[p.model]!, color: CAR_COLORS[p.color]! }));
    if (mode === 'championship') {
      app.startChampionship({ players: people, difficulty: DIFFICULTY_ORDER[diff]!, totalRaces: SEASON_LENGTHS[season]! });
    } else if (mode === 'race') {
      app.startSingleRace({
        players: people,
        difficulty: DIFFICULTY_ORDER[diff]!,
        laps: LAP_CHOICES[lapsIx]!,
        theme: THEME_CHOICES[themeIx]!,
        budget: BUDGET_CHOICES[budgetIx]!,
        cars,
      });
    } else {
      app.startPractice({ players: people, theme: THEME_CHOICES[themeIx]!, targets: TARGET_CHOICES[targetsIx]!, fightBack });
    }
  };
  const startBtn = h('button', { class: 'btn big primary', type: 'button' });
  const backBtn = h('button', { class: 'btn', type: 'button' }, 'BACK');
  const goBack = (): void => {
    app.sfx('back');
    app.toTitle();
  };
  const nextRow = (): void => {
    menu.handle('down');
  };
  const arrows = (sel: Selector): { onLeft: () => void; onRight: () => void; onActivate: () => void } => ({
    onLeft: () => sel.step(-1),
    onRight: () => sel.step(1),
    onActivate: nextRow,
  });

  /** Rows that only matter in some of the modes (and, for some, only with some of the other choices). */
  const modal: { sel: Selector; item: MenuItem; shown: () => boolean }[] = [];
  const addModal = (sel: Selector, modes: GameMode[], also: () => boolean = () => true): void => {
    modal.push({ sel, item: menu.add({ el: sel.el, ...arrows(sel) }), shown: () => modes.includes(mode) && also() });
  };

  // The keys can be changed from here, without going back to the main menu. The button is drawn in the corner of the heading,
  // so it comes first in the menu order: up from the first row (and down from BACK) lands on it.
  const controlsBtn = h('button', { class: 'btn pill', type: 'button' }, 'CONTROLS');
  menu.add({
    el: controlsBtn,
    onActivate: () => {
      app.sfx('select');
      app.openControls(who);
    },
  });
  menu.add({ el: modeSel.el, ...arrows(modeSel) });
  menu.select(1, false);
  menu.add({ el: countSel.el, ...arrows(countSel) });
  // The player row only makes sense when there is more than one person to choose for.
  const playerItem = menu.add({ el: playerSel.el, ...arrows(playerSel) });
  menu.add({ el: carSel.el, ...arrows(carSel) });
  menu.add({ el: colorSel.el, ...arrows(colorSel) });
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
    onActivate: nextRow,
  });
  // The computer drivers' strength is moot when there are none.
  addModal(diffSel, ['championship', 'race'], () => mode !== 'race' || cars > count);
  addModal(seasonSel, ['championship']);
  addModal(lapsSel, ['race']);
  addModal(carsSel, ['race']);
  addModal(trackSel, ['race', 'practice']);
  addModal(budgetSel, ['race']);
  addModal(targetsSel, ['practice']);
  addModal(fightSel, ['practice']);
  menu.add({ el: startBtn, onActivate: start });
  menu.add({ el: backBtn, onActivate: goBack });

  const keysNote = h('div', { class: 'keys-note' });
  const heading = h('h2', null, TITLE[mode]);

  const refreshAll = (): void => {
    const deathRace = isDeathRace(mode === 'race' ? { mode, cars } : null, count);
    heading.textContent = deathRace ? 'DEATH RACE' : TITLE[mode];
    startBtn.textContent = deathRace ? 'START DEATH RACE' : START_LABEL[mode];
    modeSel.refresh();
    for (const { sel, item, shown } of modal) {
      const on = shown();
      item.disabled = !on;
      sel.el.style.display = on ? '' : 'none';
    }
    playerItem.disabled = count === 1;
    playerSel.el.style.display = count === 1 ? 'none' : '';
    countSel.refresh();
    playerSel.refresh();
    carSel.refresh();
    colorSel.refresh();
    carsSel.refresh();
    refreshCar();
    clear(keysNote);
    keysNote.style.display = count > 1 ? '' : 'none';
    if (count > 1) {
      keysNote.append(
        h('div', { class: 'keys-title' }, 'KEYS'),
        ...Array.from({ length: count }, (_, i) => {
          const c = app.controlLabels(i);
          return h('div', { class: 'keys-line' }, h('b', null, `P${i + 1}`), h('span', null, `${c.accel} ${c.brake} ${c.steer}`), h('span', null, `${c.front} ${c.rear} ${c.mine} ${c.nitro} ${c.jump}`));
        }),
        h('small', null, 'Drive · fire front, rear · drop · nitro · jump. Change them with CONTROLS.'),
      );
    }
  };
  refreshAll();

  const el = h(
    'div',
    { class: 'screen setup' },
    h(
      'div',
      { class: 'panel wide' },
      h('div', { class: 'panel-head' }, heading, controlsBtn),
      h(
        'div',
        { class: 'setup-grid' },
        h('div', { class: 'car-card' }, preview, carName, blurb, stats, roster, keysNote),
        h(
          'div',
          { class: 'rows' },
          modeSel.el,
          countSel.el,
          playerSel.el,
          carSel.el,
          colorSel.el,
          nameRow,
          diffSel.el,
          seasonSel.el,
          lapsSel.el,
          carsSel.el,
          trackSel.el,
          budgetSel.el,
          targetsSel.el,
          fightSel.el,
          h('div', { class: 'actions' }, startBtn, backBtn),
        ),
      ),
      h('p', { class: 'hint' }, '↑ ↓ select   ·   ← → change   ·   ENTER confirm'),
    ),
  );

  return {
    el,
    // Back from the controls: the keys shown for the players are the ones they have now.
    onResume: refreshAll,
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
