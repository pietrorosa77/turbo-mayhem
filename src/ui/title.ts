import type { Action } from '../core/input';
import { SONG_FILE_ACCEPT, songLabel } from '../core/customSong';
import { keyLabel, type BindAction } from '../core/keymap';
import { clear, h, money } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

export function createTitleScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const list = h('div', { class: 'menu' });
  const saved = app.savedGame();

  const addButton = (label: string, sub: string | null, onActivate: () => void): void => {
    const el = h('button', { class: 'btn big', type: 'button' }, h('span', { class: 'btn-label' }, label), sub ? h('span', { class: 'btn-sub' }, sub) : null);
    list.append(el);
    menu.add({
      el,
      onActivate: () => {
        app.sfx('select');
        onActivate();
      },
    });
  };

  if (saved) {
    const done = saved.round >= saved.totalRaces;
    const who = saved.players.length > 1 ? `${saved.players.length} players` : money(saved.players[0]!.money);
    addButton('CONTINUE', done ? 'Season complete' : `Race ${saved.round + 1} of ${saved.totalRaces}  ·  ${who}`, () => app.continueGame());
  }
  addButton('NEW CHAMPIONSHIP', null, () => app.openSetup());
  addButton('MULTIPLAYER', '2 to 4 players  ·  split screen', () => app.openSetup(2));
  addButton('HOW TO PLAY', null, () => app.openHelp());
  addButton('CONTROLS', null, () => app.openControls());

  const toggle = (label: string, key: 'sound' | 'music' | 'aids'): void => {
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

  const creditsEl = h('button', { class: 'btn', type: 'button' }, 'CREDITS');
  list.append(creditsEl);
  menu.add({
    el: creditsEl,
    onActivate: () => {
      app.sfx('select');
      app.openCredits();
    },
  });

  const el = h(
    'div',
    { class: 'screen title' },
    h('div', { class: 'logo' }, h('span', { class: 'logo-top' }, 'TURBO'), h('span', { class: 'logo-bottom' }, 'MAYHEM')),
    h('p', { class: 'tagline' }, 'Race. Shoot. Upgrade. Win the championship.'),
    list,
    h('p', { class: 'hint' }, '↑ ↓ select   ·   ← → change   ·   ENTER confirm'),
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
      return menu.handle(action);
    },
    dispose: () => window.clearTimeout(toastTimer),
  };
}

export function createHelpScreen(app: AppApi): Screen {
  const key = (k: string): HTMLElement => h('kbd', null, k);
  const row = (keys: HTMLElement[], text: string): HTMLElement =>
    h('div', { class: 'help-row' }, h('div', { class: 'help-keys' }, ...keys), h('div', { class: 'help-text' }, text));
  const bindings = app.settings().keys;
  /** The keys of an action as they are set right now. */
  const keysOf = (action: BindAction): HTMLElement[] => bindings[action].map((token) => key(keyLabel(token)));

  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const back = h('button', { class: 'btn', type: 'button', onclick: close }, 'BACK');
  const menu = new Menu((k) => app.sfx(k));
  menu.add({ el: back, onActivate: close });

  const el = h(
    'div',
    { class: 'screen help' },
    h(
      'div',
      { class: 'panel wide' },
      h('h2', null, 'HOW TO PLAY'),
      h(
        'div',
        { class: 'help-grid' },
        h(
          'div',
          null,
          h('h3', null, 'CONTROLS'),
          row(keysOf('accel'), 'Accelerate'),
          row(keysOf('brake'), 'Brake, then reverse'),
          row(keysOf('steerL'), 'Steer left'),
          row(keysOf('steerR'), 'Steer right'),
          row(keysOf('front'), 'Fire FRONT weapon (guns, laser, missiles)'),
          row(keysOf('rear'), 'Fire REAR weapon (rear gun, laser, bombs)'),
          row(keysOf('mine'), 'Drop a MINE behind you'),
          row(keysOf('reset'), 'Put your car back on the road'),
          row([...keysOf('pause'), key('ESC')], 'Pause'),
          row(keysOf('mute'), 'Sound on / off'),
          row(keysOf('fps'), 'Show the frame rate'),
          h('p', { class: 'help-note' }, 'These are the keys of player 1, as you have chosen them. Players 2 to 4 and game pads: see CONTROLS.'),
        ),
        h(
          'div',
          null,
          h('h3', null, 'THE CHAMPIONSHIP'),
          h('ul', { class: 'rules' },
            h('li', null, 'Every season is a series of races against computer drivers - 14 of them on your own. Each race has a brand new track.'),
            h('li', null, 'Up to 4 players can share the screen: choose MULTIPLAYER on the title screen. Players 2 to 4 have their own keys (see CONTROLS) or a game pad, and each one has a garage and a wallet of their own.'),
            h('li', null, 'Your finishing position earns prize money and championship points.'),
            h('li', null, 'Wrecking rivals pays a bounty. Cash, ammo and repair crates lie along the road.'),
            h('li', null, 'Grab the violet TIRE for ALL-TERRAIN TIRES: for 12 seconds grass, sand and snow slow you down no more than the road.'),
            h('li', null, 'Spend your money in the garage on engine, tires, armor and better weapons - your rivals get stronger every race.'),
            h('li', null, 'Speed without grip is hard to keep on the road: pair engine upgrades with tires. The garage CONTROL bar shows how well your car holds its line.'),
            h('li', null, 'Driving aids (on by default, switch them in the menus) brake for you when you are about to overshoot a corner.'),
            h('li', null, 'Grass and snow slow you down. Walls hurt. Mines and bombs spin cars out.'),
            h('li', null, 'Want your own music in the menus? Choose an audio file in MENU SONG on the title screen. It plays from your computer and is never uploaded.'),
            h('li', null, 'Most points after the last race is the champion.'),
          ),
        ),
      ),
      h('div', { class: 'actions' }, back),
    ),
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'pause' || action === 'back') {
        close();
        return true;
      }
      return menu.handle(action);
    },
  };
}
