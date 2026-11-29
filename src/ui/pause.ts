import type { Action } from '../core/input';
import { h } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

export function createPauseScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const list = h('div', { class: 'menu' });

  const add = (label: string, fn: () => void, sound: 'select' | 'back' = 'select'): HTMLElement => {
    const el = h('button', { class: 'btn', type: 'button' }, label);
    list.append(el);
    menu.add({
      el,
      onActivate: () => {
        app.sfx(sound);
        fn();
      },
    });
    return el;
  };

  add('RESUME', () => app.resume());
  add('RESTART RACE', () => app.restartRace());
  add('CONTROLS', () => app.openHelp());

  const soundBtn = h('button', { class: 'btn', type: 'button' });
  const refreshSound = (): void => {
    soundBtn.textContent = `SOUND: ${app.settings().sound ? 'ON' : 'OFF'}`;
  };
  const flip = (): void => {
    app.setSettings({ sound: !app.settings().sound });
    app.sfx('select');
    refreshSound();
  };
  refreshSound();
  list.append(soundBtn);
  menu.add({ el: soundBtn, onActivate: flip, onLeft: flip, onRight: flip });

  add('QUIT TO MENU', () => app.toTitle(), 'back');

  const el = h('div', { class: 'screen pause' }, h('div', { class: 'panel' }, h('h2', null, 'PAUSED'), list, h('p', { class: 'hint' }, 'ESC to resume')));

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'pause') {
        app.resume();
        return true;
      }
      return menu.handle(action);
    },
  };
}
