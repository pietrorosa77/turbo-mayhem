import type { Action } from '../core/input';
import {
  BIND_ACTIONS,
  BIND_LABELS,
  MAX_KEYS_PER_ACTION,
  bindKey,
  clearKey,
  defaultBindings,
  isBindable,
  keyLabel,
  tokenFor,
  type BindAction,
  type BindResult,
} from '../core/keymap';
import { h } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

/** What to call a key that cannot be used, for the message to the player. */
const describe = (e: KeyboardEvent): string => (e.key && e.key !== ' ' ? e.key : e.code).toUpperCase();

export function createControlsScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const list = h('div', { class: 'controls-list' });
  const caps = new Map<BindAction, HTMLElement[]>();
  const hint = h('p', { class: 'hint' });
  const toastEl = h('div', { class: 'toast' });
  let toastTimer = 0;
  /** Which of its keys the player is working on: the first (0) or the second (1). */
  let position = 0;
  let listening: { action: BindAction; position: number } | null = null;
  let stopListening: (() => void) | null = null;

  const say = (msg: string): void => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 3200);
  };

  const refresh = (): void => {
    const keys = app.settings().keys;
    for (const action of BIND_ACTIONS) {
      caps.get(action)?.forEach((cap, i) => {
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
      : '↑ ↓ select  ·  ← → first or second key  ·  ENTER change  ·  BACKSPACE remove';
  };

  const stop = (): void => {
    stopListening?.();
    stopListening = null;
    listening = null;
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
        apply(bindKey(app.settings().keys, action, at, token), `${BIND_LABELS[action]}: ${keyLabel(token)}`);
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

  /* ------------------------------------------------------------------ rows */

  for (const action of BIND_ACTIONS) {
    const row = menu.items.length;
    const keyCaps = Array.from({ length: MAX_KEYS_PER_ACTION }, (_, i) =>
      h('button', {
        class: 'keycap',
        type: 'button',
        tabindex: -1,
        onclick: (e: Event) => {
          e.stopPropagation();
          menu.select(row, false);
          position = i;
          listen(action, i);
          (e.currentTarget as HTMLElement).blur();
        },
      }),
    );
    caps.set(action, keyCaps);
    const el = h('div', { class: 'row keyrow' }, h('span', { class: 'row-label' }, BIND_LABELS[action]), ...keyCaps);
    list.append(el);
    menu.add({ el, onActivate: () => listen(action, position), onLeft: () => pick(0), onRight: () => pick(1) });
  }

  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const resetBtn = h('button', { class: 'btn', type: 'button' }, 'RESET TO DEFAULTS');
  const backBtn = h('button', { class: 'btn', type: 'button' }, 'BACK');
  menu.add({
    el: resetBtn,
    onActivate: () => {
      stop();
      app.setSettings({ keys: defaultBindings() });
      app.sfx('select');
      say('Keys are back to the defaults');
      refresh();
    },
  });
  menu.add({ el: backBtn, onActivate: close });
  refresh();

  const el = h(
    'div',
    { class: 'screen controls' },
    h(
      'div',
      { class: 'panel' },
      h('h2', null, 'CONTROLS'),
      h('p', { class: 'lead' }, 'Up to two keys for each action. A key can do one thing only, so picking one that is taken swaps it. The menus always work with the arrows, ENTER, BACKSPACE and ESC.'),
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
        close();
        return true;
      }
      if (action === 'back') {
        const target = BIND_ACTIONS[menu.index];
        if (target) apply(clearKey(app.settings().keys, target, position), 'Key removed');
        else close();
        refresh();
        return true;
      }
      return menu.handle(action);
    },
    dispose: () => {
      stop();
      window.clearTimeout(toastTimer);
    },
  };
}
