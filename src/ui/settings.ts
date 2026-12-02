import { SONG_FILE_ACCEPT, songLabel } from '../core/customSong';
import type { Action } from '../core/input';
import type { TouchSetting } from '../core/touch';
import { TRACK_WIDTHS, TRACK_WIDTH_ORDER } from '../game/data';
import { clear, h } from './dom';
import { Menu } from './menu';
import { addSteeringRow } from './steeringRow';
import type { AppApi, Screen } from './types';

/** What the setting for touch controls is called, and what it does. */
const TOUCH_CHOICES: readonly { setting: TouchSetting; label: string; note: string }[] = [
  { setting: 'auto', label: 'AUTO', note: 'buttons on the screen when this screen is a phone or a tablet' },
  { setting: 'on', label: 'ON', note: 'always buttons on the screen' },
  { setting: 'off', label: 'OFF', note: 'keyboard and game pad only' },
];

/** Sound, music, driving aids, the width of the roads, pad rumble, night mode, touch controls, the player's own menu song and the way to the controls. */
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

  // How wide the roads of the races to come are: the usual one is narrow for a car this fast. Not offered when its kill switch is off.
  if (app.features().width) {
    const widthEl = h('button', { class: 'btn stack', type: 'button' });
    const refreshWidth = (): void => {
      const now = TRACK_WIDTHS[app.settings().trackWidth];
      clear(widthEl);
      widthEl.append(h('span', { class: 'btn-label' }, `TRACK WIDTH: ${now.name}`), h('span', { class: 'btn-sub' }, `${now.blurb} · from the next race on`));
    };
    const stepWidth = (dir: number): void => {
      const at = TRACK_WIDTH_ORDER.indexOf(app.settings().trackWidth);
      app.setSettings({ trackWidth: TRACK_WIDTH_ORDER[(at + dir + TRACK_WIDTH_ORDER.length) % TRACK_WIDTH_ORDER.length]! });
      app.sfx('select');
      refreshWidth();
    };
    refreshWidth();
    list.append(widthEl);
    menu.add({ el: widthEl, onActivate: () => stepWidth(1), onLeft: () => stepWidth(-1), onRight: () => stepWidth(1) });
  }

  toggle('PAD RUMBLE', 'rumble');
  // Races in the dark. Not offered when its kill switch is off.
  if (app.features().night) toggle('NIGHT MODE', 'night');

  // Playing with fingers: by itself on a phone or a tablet, or as the player says. Not offered when its kill switch is off, nor to a
  // screen with nothing to touch (unless it is being played that way anyway: a link with ?touch in it, or a setting already made).
  if (app.features().touch && (navigator.maxTouchPoints > 0 || app.touchOn() || app.settings().touch !== 'auto')) {
    const touchEl = h('button', { class: 'btn stack', type: 'button' });
    const refreshTouch = (): void => {
      const now = TOUCH_CHOICES.find((c) => c.setting === app.settings().touch) ?? TOUCH_CHOICES[0]!;
      clear(touchEl);
      touchEl.append(h('span', { class: 'btn-label' }, `TOUCH CONTROLS: ${now.label}`), h('span', { class: 'btn-sub' }, now.note));
    };
    const stepTouch = (dir: number): void => {
      const at = TOUCH_CHOICES.findIndex((c) => c.setting === app.settings().touch);
      app.setSettings({ touch: TOUCH_CHOICES[(Math.max(0, at) + dir + TOUCH_CHOICES.length) % TOUCH_CHOICES.length]!.setting });
      app.sfx('select');
      refreshTouch();
      refreshSong();
    };
    refreshTouch();
    list.append(touchEl);
    menu.add({ el: touchEl, onActivate: () => stepTouch(1), onLeft: () => stepTouch(-1), onRight: () => stepTouch(1) });
    // How far the car turns for a slide of the thumb, which is the thing a phone player finds too much or too little.
    addSteeringRow(app, list, menu, { label: 'TOUCH SENSITIVITY', note: 'how far the car turns for a slide of the thumb: less is gentler' });
  }

  // The player's own song for the menus: picked from their computer, kept in this browser only.
  const toast = h('div', { class: 'toast' });
  let toastTimer = 0;
  const say = (msg: string): void => {
    toast.textContent = msg;
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3600);
  };
  // Putting the game on the home screen: with a button where the browser offers it, by hand on an iPhone, and not at all where the game is
  // installed already or the app is switched off.
  const installEl = h('button', { class: 'btn stack', type: 'button' });
  const refreshInstall = (): void => {
    const state = app.installState();
    installItem.disabled = state === 'none';
    installEl.style.display = state === 'none' ? 'none' : '';
    clear(installEl);
    installEl.append(
      h('span', { class: 'btn-label' }, 'INSTALL APP'),
      h('span', { class: 'btn-sub' }, state === 'ios' ? 'tap Share, then Add to Home Screen' : 'full screen on your home screen, and it starts without a connection'),
    );
  };
  const install = (): void => {
    if (app.installState() === 'ios') {
      say('Tap the Share button, then Add to Home Screen');
      app.sfx('select');
      return;
    }
    void app.install().then((outcome) => {
      say(outcome === 'accepted' ? 'Installed: Turbo Mayhem is on your home screen' : outcome === 'dismissed' ? 'Not installed' : 'This browser has no way to install it from here: look in its menu');
      app.sfx(outcome === 'accepted' ? 'buy' : 'error');
      refreshInstall();
    });
  };
  list.append(installEl);
  const installItem = menu.add({ el: installEl, onActivate: install });
  refreshInstall();

  const songEl = h('button', { class: 'btn stack', type: 'button' });
  const picker = h('input', { type: 'file', accept: SONG_FILE_ACCEPT, class: 'file-input', tabindex: '-1' });
  const refreshSong = (): void => {
    const own = app.customSong();
    const using = own !== null && app.settings().menuSong === 'custom';
    const tap = app.touchOn();
    clear(songEl);
    songEl.append(
      h('span', { class: 'btn-label' }, using ? `MENU SONG: ${songLabel(own.name, 22)}` : 'MENU SONG: ORIGINAL'),
      h(
        'span',
        { class: 'btn-sub' },
        own
          ? tap
            ? 'tap to choose another file'
            : '← → switch  ·  BACKSPACE remove  ·  ENTER choose another file'
          : tap
            ? 'tap to play a file from this device instead'
            : 'ENTER: play a file from your computer instead',
      ),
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
    h('div', { class: 'panel' }, h('h2', null, 'SETTINGS'), list, h('p', { class: 'hint kbd' }, '↑ ↓ select   ·   ← → change   ·   ENTER confirm')),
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
