import { SONG_FILE_ACCEPT, songLabel } from '../core/customSong';
import type { Action } from '../core/input';
import { clear, h } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

/** Sound, music, driving aids, pad rumble, night mode, the player's own menu song and the way to the controls. */
export function createSettingsScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const list = h('div', { class: 'menu' });

  const toggle = (label: string, key: 'sound' | 'music' | 'aids' | 'rumble' | 'night'): void => {
    const el = h('button', { class: 'btn', type: 'button' });
    const refresh = (): void => {
      el.textContent = `${label}: ${app.settings()[key] ? 'ON' : 'OFF'}`;
    };
    const flip = (): void => {
      app.setSettings({ [key]: !app.settings()[key] });
      app.sfx('select');
      refresh();
    };
    refresh();
    list.append(el);
    menu.add({ el, onActivate: flip, onLeft: flip, onRight: flip });
  };
  toggle('SOUND', 'sound');
  toggle('MUSIC', 'music');
  toggle('DRIVING AIDS', 'aids');
  toggle('PAD RUMBLE', 'rumble');
  // Races in the dark. Not offered when its kill switch is off.
  if (app.features().night) toggle('NIGHT MODE', 'night');

  // The player's own song for the menus: picked from their computer, kept in this browser only.
  const toast = h('div', { class: 'toast' });
  let toastTimer = 0;
  const say = (msg: string): void => {
    toast.textContent = msg;
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3600);
  };
  const songEl = h('button', { class: 'btn stack', type: 'button' });
  const picker = h('input', { type: 'file', accept: SONG_FILE_ACCEPT, class: 'file-input', tabindex: '-1' });
  const refreshSong = (): void => {
    const own = app.customSong();
    const using = own !== null && app.settings().menuSong === 'custom';
    clear(songEl);
    songEl.append(
      h('span', { class: 'btn-label' }, using ? `MENU SONG: ${songLabel(own.name, 22)}` : 'MENU SONG: ORIGINAL'),
      h('span', { class: 'btn-sub' }, own ? '← → switch  ·  BACKSPACE remove  ·  ENTER choose another file' : 'ENTER: play a file from your computer instead'),
    );
  };
  const switchSong = (): void => {
    if (!app.customSong()) {
      app.sfx('error');
      say('Press ENTER to pick an audio file from your computer');
      return;
    }
    app.setSettings({ menuSong: app.settings().menuSong === 'custom' ? 'original' : 'custom' });
    app.sfx('select');
    refreshSong();
  };
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    if (!file) return;
    void app.importSong(file).then((result) => {
      say(result.message);
      app.sfx(result.ok ? 'buy' : 'error');
      refreshSong();
    });
  });
  refreshSong();
  list.append(songEl);
  menu.add({
    el: songEl,
    onActivate: () => {
      picker.value = '';
      picker.click();
    },
    onLeft: switchSong,
    onRight: switchSong,
  });

  const controlsEl = h('button', { class: 'btn', type: 'button' }, 'CONTROLS');
  list.append(controlsEl);
  menu.add({
    el: controlsEl,
    onActivate: () => {
      app.sfx('select');
      app.openControls();
    },
  });

  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const backEl = h('button', { class: 'btn', type: 'button' }, 'BACK');
  list.append(backEl);
  menu.add({ el: backEl, onActivate: close });

  const el = h(
    'div',
    { class: 'screen settings' },
    h('div', { class: 'panel' }, h('h2', null, 'SETTINGS'), list, h('p', { class: 'hint' }, '↑ ↓ select   ·   ← → change   ·   ENTER confirm')),
    picker,
    toast,
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'back' && menu.items[menu.index]?.el === songEl && app.customSong()) {
        app.removeSong();
        say('Removed your menu song');
        app.sfx('select');
        refreshSong();
        return true;
      }
      if (action === 'pause' || action === 'back') {
        close();
        return true;
      }
      return menu.handle(action);
    },
    dispose: () => window.clearTimeout(toastTimer),
  };
}
