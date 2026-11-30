import type { Action } from '../core/input';
import { assignPad } from '../core/gamepad';
import {
  BIND_LABELS,
  DRIVE_ACTIONS,
  MAX_KEYS_PER_ACTION,
  SYSTEM_ACTIONS,
  bindKey,
  clearKey,
  defaultBindings,
  isBindable,
  keyLabel,
  slotAction,
  tokenFor,
  actionLabel,
  type BindAction,
  type BindResult,
} from '../core/keymap';
import { MAX_PADS } from '../core/storage';
import { MAX_PLAYERS } from '../game/data';
import { h } from './dom';
import { Menu, type MenuItem } from './menu';
import { selector } from './selector';
import type { AppApi, Screen } from './types';

/** What to call a key that cannot be used, for the message to the player. */
const describe = (e: KeyboardEvent): string => (e.key && e.key !== ' ' ? e.key : e.code).toUpperCase();

/** A row of keys. `resolve` says which action it edits for a player, or null when that player has no such row. */
interface KeyRow {
  label: string;
  resolve: (player: number) => BindAction | null;
  caps: HTMLElement[];
  el: HTMLElement;
  item: MenuItem;
}

export function createControlsScreen(app: AppApi, first = 0): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const list = h('div', { class: 'controls-list' });
  const hint = h('p', { class: 'hint' });
  const toastEl = h('div', { class: 'toast' });
  let toastTimer = 0;
  /** Whose keys are on screen: 0 is player 1. It opens on `first`, the player whose garage or setup it was opened from. */
  let player = Math.max(0, Math.min(MAX_PLAYERS - 1, Math.round(first) || 0));
  /** Which of its keys the player is working on: the first (0) or the second (1). */
  let position = 0;
  let listening: { action: BindAction; position: number } | null = null;
  let stopListening: (() => void) | null = null;
  let listeningPad = false;
  let stopPadListening: (() => void) | null = null;
  const keyRows: KeyRow[] = [];

  const say = (msg: string): void => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3200);
  };

  const refresh = (): void => {
    const keys = app.settings().keys;
    playerSel.refresh();
    deviceSel.refresh();
    padNote.style.display = app.settings().pads[player] == null ? 'none' : '';
    for (const row of keyRows) {
      const action = row.resolve(player);
      row.item.disabled = action === null;
      row.el.style.display = action === null ? 'none' : '';
      if (action === null) continue;
      row.caps.forEach((cap, i) => {
        const token = keys[action][i];
        const waiting = listening?.action === action && listening.position === i;
        cap.textContent = waiting ? 'PRESS A KEY' : token ? keyLabel(token) : '—';
        cap.classList.toggle('listening', waiting);
        cap.classList.toggle('empty', !token && !waiting);
        cap.classList.toggle('pick', i === position);
      });
    }
    hint.textContent = listening
      ? 'Press the key you want  ·  ESC to cancel'
      : listeningPad
        ? 'Press a button on the game pad  ·  ESC to cancel'
        : '↑ ↓ select  ·  ← → first or second key  ·  ENTER change  ·  BACKSPACE remove';
  };

  const stop = (): void => {
    stopListening?.();
    stopListening = null;
    listening = null;
    stopPadListening?.();
    stopPadListening = null;
    listeningPad = false;
  };

  const apply = (result: BindResult, done: string): void => {
    if (!result.ok) {
      app.sfx('error');
      say(result.reason);
      return;
    }
    if (result.bindings !== app.settings().keys) app.setSettings({ keys: result.bindings });
    app.sfx('select');
    say(result.note ?? done);
  };

  const onKey = (action: BindAction, at: number, e: KeyboardEvent): void => {
    stopListening = null;
    listening = null;
    if (e.code === 'Escape') {
      app.sfx('back');
    } else {
      const token = tokenFor(e);
      if (token && isBindable(token)) {
        apply(bindKey(app.settings().keys, action, at, token), `${actionLabel(action)}: ${keyLabel(token)}`);
      } else {
        app.sfx('error');
        say(`${describe(e)} can't be used - try another key`);
      }
    }
    refresh();
  };

  const listen = (action: BindAction, at: number): void => {
    stop();
    listening = { action, position: at };
    app.sfx('select');
    stopListening = app.captureKey((e) => onKey(action, at, e));
    refresh();
  };

  const pick = (next: number): void => {
    if (position === next) return;
    position = next;
    app.sfx('move');
    refresh();
  };

  const choosePlayer = (next: number): void => {
    stop();
    player = ((next % MAX_PLAYERS) + MAX_PLAYERS) % MAX_PLAYERS;
    app.sfx('move');
    refresh();
  };

  /** Gives the player on screen a game pad (0 is the first), or the keyboard alone (null). */
  const setPad = (pad: number | null): void => {
    stop();
    app.setSettings({ pads: assignPad(app.settings().pads, player, pad) });
    app.sfx('select');
    say(pad === null ? `Player ${player + 1} uses the keyboard` : `Player ${player + 1} uses game pad ${pad + 1}`);
    refresh();
  };

  const cycleDevice = (dir: number): void => {
    const now = app.settings().pads[player];
    const at = now === null || now === undefined ? 0 : now + 1;
    const next = (((at + dir) % (MAX_PADS + 1)) + MAX_PADS + 1) % (MAX_PADS + 1);
    setPad(next === 0 ? null : next - 1);
  };

  /** Waits for a button on any pad, and gives that pad to the player. */
  const listenPad = (): void => {
    stop();
    listeningPad = true;
    app.sfx('select');
    stopPadListening = app.capturePad((index) => {
      stopPadListening = null;
      listeningPad = false;
      setPad(index);
    });
    refresh();
  };

  /* ------------------------------------------------------------------ rows */

  const playerSel = selector(
    'PLAYER',
    () => [h('strong', { class: `ctl-player p${player + 1}` }, `PLAYER ${player + 1}`), h('small', null, player === 0 ? 'and the keys for everybody' : 'shares the keyboard')],
    (d) => choosePlayer(player + d),
  );
  menu.add({ el: playerSel.el, onLeft: () => playerSel.step(-1), onRight: () => playerSel.step(1), onActivate: () => menu.handle('down') });

  const deviceSel = selector(
    'DEVICE',
    () => {
      if (listeningPad) return [h('strong', null, 'PRESS A BUTTON ON THE GAME PAD'), h('small', null, 'ESC to cancel')];
      const pad = app.settings().pads[player];
      if (pad === null || pad === undefined) return [h('strong', null, 'KEYBOARD'), h('small', null, 'ENTER, then a button on a game pad, to use that pad')];
      const live = app.connectedPads().find((p) => p.index === pad);
      return [h('strong', null, `GAME PAD ${pad + 1}`), h('small', null, live ? live.name : 'not connected: press a button on it')];
    },
    cycleDevice,
  );
  menu.add({ el: deviceSel.el, onLeft: () => deviceSel.step(-1), onRight: () => deviceSel.step(1), onActivate: listenPad });
  const padNote = h(
    'p',
    { class: 'pad-note' },
    'RT gas  ·  LT brake  ·  left stick or d-pad steers  ·  X front weapon  ·  Y rear weapon  ·  B drops a mine (or a bomb, oil or a shield)  ·  RB lights the nitro  ·  LB makes the turbo jump  ·  BACK resets the car  ·  START pauses. The keys below still work too.',
  );

  const addRow = (label: string, resolve: (p: number) => BindAction | null): void => {
    const row = menu.items.length;
    const caps = Array.from({ length: MAX_KEYS_PER_ACTION }, (_, i) =>
      h('button', {
        class: 'keycap',
        type: 'button',
        tabindex: -1,
        onclick: (e: Event) => {
          e.stopPropagation();
          const action = resolve(player);
          if (!action) return;
          menu.select(row, false);
          position = i;
          listen(action, i);
          (e.currentTarget as HTMLElement).blur();
        },
      }),
    );
    const el = h('div', { class: 'row keyrow' }, h('span', { class: 'row-label' }, label), ...caps);
    list.append(el);
    const item = menu.add({
      el,
      onActivate: () => {
        const action = resolve(player);
        if (action) listen(action, position);
      },
      onLeft: () => pick(0),
      onRight: () => pick(1),
    });
    keyRows.push({ label, resolve, caps, el, item });
  };

  for (const action of DRIVE_ACTIONS) addRow(BIND_LABELS[action], (p) => slotAction(p, action));
  // Pausing, muting and the frame rate are for everybody, so they sit under the first player.
  for (const action of SYSTEM_ACTIONS) addRow(BIND_LABELS[action], (p) => (p === 0 ? action : null));

  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const resetBtn = h('button', { class: 'btn', type: 'button' }, 'RESET ALL TO DEFAULTS');
  const backBtn = h('button', { class: 'btn', type: 'button' }, 'BACK');
  menu.add({
    el: resetBtn,
    onActivate: () => {
      stop();
      app.setSettings({ keys: defaultBindings() });
      app.sfx('select');
      say('Every key is back to the default');
      refresh();
    },
  });
  menu.add({ el: backBtn, onActivate: close });
  refresh();

  // A pad shows up in the list once a button on it has been pressed; the device row should notice.
  const onPads = (): void => refresh();
  window.addEventListener('gamepadconnected', onPads);
  window.addEventListener('gamepaddisconnected', onPads);

  const el = h(
    'div',
    { class: 'screen controls' },
    h(
      'div',
      { class: 'panel' },
      h('h2', null, 'CONTROLS'),
      h(
        'p',
        { class: 'lead' },
        'Up to two keys for each action, for each of up to four players, and a game pad for any of them. A key can do one thing only, so picking one that is taken swaps it. Three or four people on one keyboard is a squeeze: the defaults give each player a corner of it, but a pad each is better. The menus always work with the arrows, ENTER, BACKSPACE and ESC.',
      ),
      playerSel.el,
      deviceSel.el,
      padNote,
      list,
      h('div', { class: 'actions' }, resetBtn, backBtn),
      hint,
    ),
    toastEl,
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'pause') {
        if (listeningPad) {
          app.sfx('back');
          stop();
          refresh();
        } else close();
        return true;
      }
      if (action === 'back') {
        const current = menu.items[menu.index];
        const row = keyRows.find((r) => r.item === current);
        const target = row?.resolve(player);
        if (target) apply(clearKey(app.settings().keys, target, position), 'Key removed');
        else if (current?.el === deviceSel.el && app.settings().pads[player] != null) setPad(null);
        else close();
        refresh();
        return true;
      }
      return menu.handle(action);
    },
    dispose: () => {
      stop();
      window.clearTimeout(toastTimer);
      window.removeEventListener('gamepadconnected', onPads);
      window.removeEventListener('gamepaddisconnected', onPads);
    },
  };
}
