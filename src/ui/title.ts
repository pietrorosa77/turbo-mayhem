import type { Action } from '../core/input';
import { h } from './dom';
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
    addButton(
      'CONTINUE',
      done ? 'Season complete' : `Race ${saved.round + 1} of ${saved.totalRaces}  ·  $${saved.player.money.toLocaleString('en-US')}`,
      () => app.continueGame(),
    );
  }
  addButton('NEW CHAMPIONSHIP', null, () => app.openSetup());
  addButton('HOW TO PLAY', null, () => app.openHelp());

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

  const el = h(
    'div',
    { class: 'screen title' },
    h('div', { class: 'logo' }, h('span', { class: 'logo-top' }, 'TURBO'), h('span', { class: 'logo-bottom' }, 'MAYHEM')),
    h('p', { class: 'tagline' }, 'Race. Shoot. Upgrade. Win the championship.'),
    list,
    h('p', { class: 'hint' }, '↑ ↓ select   ·   ← → change   ·   ENTER confirm'),
  );

  return {
    el,
    onAction: (action: Action) => menu.handle(action),
  };
}

export function createHelpScreen(app: AppApi): Screen {
  const key = (k: string): HTMLElement => h('kbd', null, k);
  const row = (keys: HTMLElement[], text: string): HTMLElement =>
    h('div', { class: 'help-row' }, h('div', { class: 'help-keys' }, ...keys), h('div', { class: 'help-text' }, text));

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
          row([key('↑')], 'Accelerate'),
          row([key('↓')], 'Brake, then reverse'),
          row([key('←'), key('→')], 'Steer'),
          row([key('Z')], 'Fire FRONT weapon (guns, laser, missiles)'),
          row([key('X')], 'Fire REAR weapon (rear gun, laser, bombs)'),
          row([key('C')], 'Drop a MINE behind you'),
          row([key('R')], 'Put your car back on the road'),
          row([key('P'), key('ESC')], 'Pause'),
          row([key('M')], 'Sound on / off'),
          row([key('F')], 'Show the frame rate'),
        ),
        h(
          'div',
          null,
          h('h3', null, 'THE CHAMPIONSHIP'),
          h('ul', { class: 'rules' },
            h('li', null, 'Every season is a series of races against 14 computer drivers. Each race has a brand new track.'),
            h('li', null, 'Your finishing position earns prize money and championship points.'),
            h('li', null, 'Wrecking rivals pays a bounty, and cash and ammo crates lie along the road.'),
            h('li', null, 'Spend your money in the garage on engine, tires, armor and better weapons - your rivals get stronger every race.'),
            h('li', null, 'Speed without grip is hard to keep on the road: pair engine upgrades with tires. The garage CONTROL bar shows how well your car holds its line.'),
            h('li', null, 'Driving aids (on by default, switch them in the menus) brake for you when you are about to overshoot a corner.'),
            h('li', null, 'Grass and snow slow you down. Walls hurt. Mines and bombs spin cars out.'),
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
