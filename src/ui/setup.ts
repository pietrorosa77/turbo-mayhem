import type { Action } from '../core/input';
import { SLOT_COUNT, loadSetup, saveSetup } from '../core/storage';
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
  TRACK_WIDTHS,
  TRACK_WIDTH_ORDER,
} from '../game/data';
import {
  BUDGET_CHOICES,
  LAP_CHOICES,
  MODES,
  MODE_ORDER,
  TARGET_CHOICES,
  THEME_CHOICES,
  WRECK_RULES,
  carsAfterPlayersChange,
  clampCars,
  isDeathRace,
  stepCars,
  type GameMode,
} from '../game/modes';
import { decodeTrackCode, type TrackCode } from '../game/trackCode';
import { carPreviewUrl } from '../render/sprites';
import { append, clear, h, money } from './dom';
import { Menu, type MenuItem } from './menu';
import { selector, type Selector } from './selector';
import { describeSave } from './slots';
import type { AppApi, Screen } from './types';

/** What one person chose: indexes into the car and color lists, and a driver name. */
interface Pick {
  model: number;
  color: number;
  name: string;
}

const wrap = (v: number, dir: number, n: number): number => (((v + dir) % n) + n) % n;

/** Where a remembered choice stands in the list of choices, or the usual place when there is none to remember. */
const indexOr = <T>(list: readonly T[], value: T | undefined, usual: number): number => {
  const at = value === undefined ? -1 : list.indexOf(value);
  return at >= 0 ? at : usual;
};

const START_LABEL: Record<GameMode, string> = { championship: 'START CHAMPIONSHIP', race: 'START RACE', practice: 'START PRACTICE' };
const TITLE: Record<GameMode, string> = { championship: 'NEW CHAMPIONSHIP', race: 'SINGLE RACE', practice: 'PRACTICE' };

export function createSetupScreen(app: AppApi, mode: GameMode = 'championship', players = 1, carsAtStart?: number): Screen {
  // The title screen decides the mode and the people; everything else starts as the last game left it.
  const memory = loadSetup();
  /** Played with fingers: there is one person, because sharing the screen takes a keyboard or a game pad for each. */
  const touch = app.touchOn();
  let count = touch ? 1 : Math.min(MAX_PLAYERS, Math.max(1, Math.round(players)));
  /** How many cars a single race has, the players included. */
  let cars = clampCars(carsAtStart ?? memory.cars ?? FIELD_SIZE, count);
  /** The player whose car, color and name are on screen. */
  let who = 0;
  let diff = indexOr(DIFFICULTY_ORDER, memory.difficulty, 1);
  let season = indexOr(SEASON_LENGTHS, memory.totalRaces, 2);
  let lapsIx = indexOr(LAP_CHOICES, memory.laps, 0);
  let wrecksIx = indexOr(WRECK_RULES, memory.wrecks, 0);
  let themeIx = indexOr(THEME_CHOICES, memory.theme, 0);
  let budgetIx = indexOr(BUDGET_CHOICES, memory.budget, 2);
  let targetsIx = indexOr(TARGET_CHOICES, memory.targets, 1);
  let fightBack = memory.fightBack ?? false;
  /** A track code typed in: the same track, whoever types it. Empty for a new track every time. It only counts in a single race. */
  let codeText = '';
  const fixedTrack = (): TrackCode | null => (mode === 'race' && codeText.trim() ? decodeTrackCode(codeText) : null);
  /** Whether the number of cars was changed on the CARS row (and not just set by the title screen or by changing the players). */
  let carsChosen = false;
  const picks: Pick[] = Array.from({ length: MAX_PLAYERS }, (_, i) => {
    const kept = memory.drivers[i];
    return {
      model: indexOr(CAR_MODEL_ORDER, kept?.modelId, i % CAR_MODEL_ORDER.length),
      color: indexOr(CAR_COLORS, kept?.color, i),
      name: kept?.name || (i === 0 ? 'Racer' : `Racer ${i + 1}`),
    };
  });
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
  // Remembered colours may clash with those of the other players.
  separateColors();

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
  /** Hardcore: armor stays damaged from race to race and repairs cost money. Not remembered: every season starts the easy way. */
  let hardcore = false;
  const damageSel: Selector = selector(
    'DAMAGE',
    () =>
      hardcore
        ? [h('strong', null, 'HARDCORE'), h('small', null, 'armor stays damaged from race to race: repairs cost money')]
        : [h('strong', null, 'REPAIRED FREE'), h('small', null, 'your car is as good as new before every race')],
    () => {
      hardcore = !hardcore;
      damageSel.refresh();
      app.sfx('move');
    },
  );
  /**
   * The save slot a new championship goes in: the first empty one to begin with, so that no season is replaced by accident (with
   * all three full, the first, and the row says what it replaces). Not remembered.
   */
  const saves = app.savedGames();
  let slotIx = Math.max(0, saves.indexOf(null));
  const slotSel: Selector = selector(
    'SAVE IN',
    () => {
      const kept = saves[slotIx];
      return [h('strong', null, `SLOT ${slotIx + 1}`), h('small', null, kept ? `replaces ${describeSave(kept).who}: ${describeSave(kept).where}` : 'empty')];
    },
    (d) => {
      slotIx = wrap(slotIx, d, SLOT_COUNT);
      slotSel.refresh();
      app.sfx('move');
    },
  );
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
      carsChosen = true;
      refreshAll();
      app.sfx('move');
    },
  );
  const wrecksSel: Selector = selector(
    'WRECKS',
    () => {
      const out = WRECK_RULES[wrecksIx] === 'out';
      return [h('strong', null, out ? 'OUT' : 'RESPAWN'), h('small', null, out ? 'a wrecked car is out for good: the last one on the road wins' : 'a wrecked car comes back after a moment')];
    },
    (d) => {
      wrecksIx = wrap(wrecksIx, d, WRECK_RULES.length);
      wrecksSel.refresh();
      app.sfx('move');
    },
  );
  const trackSel: Selector = selector(
    'TRACK',
    () => {
      const code = fixedTrack();
      if (code) return [h('strong', null, THEMES[code.theme].name), h('small', null, 'set by the track code')];
      const theme = THEME_CHOICES[themeIx]!;
      return [h('strong', null, theme === 'random' ? 'RANDOM' : THEMES[theme].name), h('small', null, theme === 'random' ? 'any kind of scenery' : 'a new layout every time')];
    },
    (d) => {
      if (fixedTrack()) {
        app.sfx('error');
        return;
      }
      themeIx = wrap(themeIx, d, THEME_CHOICES.length);
      trackSel.refresh();
      app.sfx('move');
    },
  );
  /**
   * How wide the roads are. This is the setting of the same name (SETTINGS has it too), so it stays as it was left for every game;
   * a track code brings the width of the road it was made on.
   */
  const widthSel: Selector = selector(
    'TRACK WIDTH',
    () => {
      const code = fixedTrack();
      if (code) return [h('strong', null, TRACK_WIDTHS[code.width].name), h('small', null, 'set by the track code')];
      const width = TRACK_WIDTHS[app.settings().trackWidth];
      return [h('strong', null, width.name), h('small', null, width.blurb)];
    },
    (d) => {
      if (fixedTrack()) {
        app.sfx('error');
        return;
      }
      const at = TRACK_WIDTH_ORDER.indexOf(app.settings().trackWidth);
      app.setSettings({ trackWidth: TRACK_WIDTH_ORDER[wrap(at, d, TRACK_WIDTH_ORDER.length)]! });
      widthSel.refresh();
      app.sfx('move');
    },
  );
  // A code from a friend (or from the results of an earlier race) brings the same track back.
  const codeInput = h('input', {
    class: 'name-input',
    type: 'text',
    maxlength: 16,
    placeholder: 'none: a new track every time',
    spellcheck: 'false',
    autocomplete: 'off',
    oninput: () => {
      codeText = codeInput.value;
      codeInput.classList.toggle('bad', codeText.trim() !== '' && fixedTrack() === null);
      trackSel.refresh();
      widthSel.refresh();
    },
  });
  const codeRow = h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'TRACK CODE'), codeInput);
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
    const code = fixedTrack();
    if (mode === 'race' && codeText.trim() && !code) {
      // A code that is not one is not ignored: that would start a different track than the one asked for.
      app.sfx('error');
      menu.select(menu.items.indexOf(codeItem), false);
      return;
    }
    app.sfx('select');
    const people = picks.slice(0, count).map((p) => ({ name: p.name, modelId: CAR_MODEL_ORDER[p.model]!, color: CAR_COLORS[p.color]! }));
    if (mode === 'championship') {
      app.startChampionship(
        { players: people, difficulty: DIFFICULTY_ORDER[diff]!, totalRaces: SEASON_LENGTHS[season]!, ...(hardcore ? { hardcore: true } : {}) },
        app.features().slots ? slotIx + 1 : 1,
      );
    } else if (mode === 'race') {
      app.startSingleRace({
        players: people,
        difficulty: DIFFICULTY_ORDER[diff]!,
        laps: LAP_CHOICES[lapsIx]!,
        theme: code ? code.theme : THEME_CHOICES[themeIx]!,
        budget: BUDGET_CHOICES[budgetIx]!,
        cars,
        wrecks: WRECK_RULES[wrecksIx]!,
        ...(code ? { seed: code.seed, width: code.width } : {}),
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
  const modal: { el: HTMLElement; item: MenuItem; shown: () => boolean }[] = [];
  const addRow = (el: HTMLElement, item: Omit<MenuItem, 'el'>, modes: GameMode[], also: () => boolean = () => true): MenuItem => {
    const added = menu.add({ el, ...item });
    modal.push({ el, item: added, shown: () => modes.includes(mode) && also() });
    return added;
  };
  const addModal = (sel: Selector, modes: GameMode[], also?: () => boolean): void => {
    addRow(sel.el, arrows(sel), modes, also);
  };

  // The keys can be changed from here, without going back to the main menu. The button is drawn in the corner of the heading,
  // so it comes first in the menu order: up from the first row (and down from BACK) lands on it.
  const controlsBtn = h('button', { class: 'btn pill', type: 'button' }, 'CONTROLS');
  const controlsItem = menu.add({
    el: controlsBtn,
    onActivate: () => {
      app.sfx('select');
      app.openControls(who);
    },
  });
  // The keys are no business of a game played with fingers.
  controlsItem.disabled = touch;
  if (touch) controlsBtn.style.display = 'none';
  menu.add({ el: modeSel.el, ...arrows(modeSel) });
  menu.select(1, false);
  const countItem = menu.add({ el: countSel.el, ...arrows(countSel) });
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
  addModal(damageSel, ['championship'], () => app.features().hardcore);
  addModal(slotSel, ['championship'], () => app.features().slots);
  addModal(lapsSel, ['race']);
  addModal(carsSel, ['race']);
  addModal(wrecksSel, ['race']);
  addModal(trackSel, ['race', 'practice']);
  let codeFocusTimer = 0;
  const codeItem = addRow(
    codeRow,
    {
      activateOnClick: false,
      onFocus: (focused) => {
        window.clearTimeout(codeFocusTimer);
        if (focused) codeFocusTimer = window.setTimeout(() => codeInput.focus(), 0);
        else codeInput.blur();
      },
      onActivate: nextRow,
    },
    ['race'],
  );
  // The width of the roads: not offered when its kill switch is off.
  addModal(widthSel, ['championship', 'race', 'practice'], () => app.features().width);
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
    for (const { el, item, shown } of modal) {
      const on = shown();
      item.disabled = !on;
      el.style.display = on ? '' : 'none';
    }
    playerItem.disabled = count === 1;
    playerSel.el.style.display = count === 1 ? 'none' : '';
    countItem.disabled = touch;
    countSel.el.style.display = touch ? 'none' : '';
    countSel.refresh();
    playerSel.refresh();
    carSel.refresh();
    colorSel.refresh();
    carsSel.refresh();
    // The track row says where its scenery comes from, which depends on the mode (a track code only counts in a single race).
    trackSel.refresh();
    widthSel.refresh();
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
          damageSel.el,
          slotSel.el,
          lapsSel.el,
          carsSel.el,
          wrecksSel.el,
          trackSel.el,
          codeRow,
          widthSel.el,
          budgetSel.el,
          targetsSel.el,
          fightSel.el,
          h('div', { class: 'actions' }, startBtn, backBtn),
        ),
      ),
      h('p', { class: 'hint kbd' }, '↑ ↓ select   ·   ← → change   ·   ENTER confirm'),
    ),
  );

  /** What the next game starts from: the choices on the screen now. The cars only count when they were chosen here: a death race's two cars are the title screen's preset. */
  const remember = (): void => {
    saveSetup({
      drivers: picks.map((p) => ({ name: p.name, modelId: CAR_MODEL_ORDER[p.model]!, color: CAR_COLORS[p.color]! })),
      difficulty: DIFFICULTY_ORDER[diff]!,
      totalRaces: SEASON_LENGTHS[season]!,
      laps: LAP_CHOICES[lapsIx]!,
      theme: THEME_CHOICES[themeIx]!,
      budget: BUDGET_CHOICES[budgetIx]!,
      ...(carsChosen && cars > count ? { cars } : memory.cars !== undefined ? { cars: memory.cars } : {}),
      wrecks: WRECK_RULES[wrecksIx]!,
      targets: TARGET_CHOICES[targetsIx]!,
      fightBack,
    });
  };

  return {
    el,
    // Back from the controls: the keys shown for the players are the ones they have now.
    onResume: refreshAll,
    onAction: (action: Action) => {
      if (action === 'back' && (document.activeElement === nameInput || document.activeElement === codeInput)) return false;
      if (action === 'pause') {
        goBack();
        return true;
      }
      return menu.handle(action);
    },
    dispose: () => {
      window.clearTimeout(focusTimer);
      window.clearTimeout(codeFocusTimer);
      remember();
    },
  };
}
