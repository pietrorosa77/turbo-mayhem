import type { Action } from '../core/input';
import { h } from './dom';
import { fullscreenAvailable, inFullscreen, setFullscreen } from './fullscreen';
import { Menu } from './menu';
import { addSteeringRow } from './steeringRow';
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
  const rules = app.rules();
  // In practice the players can swap their weapons at any time.
  if (rules?.practice) add('CHANGE WEAPONS', () => app.openLoadout());
  add(rules?.practice ? 'RESTART PRACTICE' : 'RESTART RACE', () => app.restartRace());
  // The keys and game pads are no business of a game played with fingers; what a thumb has to say is how gently the steering bar is read.
  if (app.touchOn()) addSteeringRow(app, list, menu, { label: 'SENSITIVITY' });
  else add('CONTROLS', () => app.openControls());
  add('TRACK GUIDE', () => app.openGuide());

  const toggle = (label: string, key: 'sound' | 'music' | 'aids' | 'night'): void => {
    const btn = h('button', { class: 'btn', type: 'button' });
    const refresh = (): void => {
      btn.textContent = `${label}: ${app.settings()[key] ? 'ON' : 'OFF'}`;
    };
    const flip = (): void => {
      app.setSettings({ [key]: !app.settings()[key] });
      app.sfx('select');
      refresh();
    };
    refresh();
    list.append(btn);
    menu.add({ el: btn, onActivate: flip, onLeft: flip, onRight: flip });
  };
  toggle('SOUND', 'sound');
  toggle('MUSIC', 'music');
  toggle('DRIVING AIDS', 'aids');
  // Night mode only changes how the race looks, so it can be switched here and seen at once.
  if (app.features().night) toggle('NIGHT MODE', 'night');

  // With fingers on the screen the address bar is room the road could have: the game can take the whole screen, and turn it on its side.
  const screenChanged = (): void => fullscreenButton?.refresh();
  const fullscreenButton = app.touchOn() && fullscreenAvailable() ? addFullscreen() : null;
  if (fullscreenButton) document.addEventListener('fullscreenchange', screenChanged);

  function addFullscreen(): { refresh: () => void } {
    const btn = h('button', { class: 'btn', type: 'button' });
    const refresh = (): void => {
      btn.textContent = `FULLSCREEN: ${inFullscreen() ? 'ON' : 'OFF'}`;
    };
    refresh();
    list.append(btn);
    menu.add({
      el: btn,
      onActivate: () => {
        app.sfx('select');
        void setFullscreen(!inFullscreen()).then(refresh);
      },
    });
    return { refresh };
  }

  add('QUIT TO MENU', () => app.toTitle(), 'back');

  const el = h('div', { class: 'screen pause' }, h('div', { class: 'panel' }, h('h2', null, 'PAUSED'), list, h('p', { class: 'hint kbd' }, 'ESC to resume')));

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'pause') {
        app.resume();
        return true;
      }
      return menu.handle(action);
    },
    dispose: () => document.removeEventListener('fullscreenchange', screenChanged),
  };
}
