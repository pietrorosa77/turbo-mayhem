import type { Action } from '../core/input';
import type { Championship } from '../game/championship';
import { DIFFICULTIES } from '../game/data';
import { clear, h, money } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

/** What a saved season is, in a few words: who plays, how far it has got and how it is played. */
export function describeSave(champ: Championship): { who: string; where: string } {
  const done = champ.round >= champ.totalRaces;
  const people = champ.players.length;
  const where = [
    done ? 'Season complete' : `Race ${champ.round + 1} of ${champ.totalRaces}`,
    people > 1 ? `${people} players` : money(champ.players[0]!.money),
    DIFFICULTIES[champ.difficulty].name,
    champ.hardcore ? 'HARDCORE' : '',
  ];
  return { who: champ.players.map((p) => p.name).join(', '), where: where.filter(Boolean).join('  ·  ') };
}

/** A season of several people shares one screen, which fingers cannot play: while the game is played by touch it waits for keys or pads. */
export function needsKeys(app: AppApi, champ: Championship): boolean {
  return app.touchOn() && champ.players.length > 1;
}

/** What a season that has to wait says instead of where it has got to. */
export const NEEDS_KEYS = 'needs keys or pads: TOUCH CONTROLS OFF in SETTINGS';

/**
 * The saved seasons, one to a slot: go on with one, or delete it (which asks twice). It opens from CONTINUE when more than
 * one season is saved.
 */
export function createSlotsScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const list = h('div', { class: 'slot-list' });
  /** The slot whose DELETE was pressed once and waits for a second press. */
  let armed = 0;

  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };

  /** Draws the list again, with `keep` as the selected button. */
  const render = (keep = 0): void => {
    clear(list);
    menu.clear();
    app.savedGames().forEach((champ, i) => {
      const slot = i + 1;
      const row = h('div', { class: `slot-row${champ ? '' : ' empty'}` }, h('div', { class: 'slot-num' }, `SLOT ${slot}`));
      list.append(row);
      if (!champ) {
        row.append(h('div', { class: 'slot-info' }, h('strong', null, 'EMPTY'), h('small', null, 'a new championship goes here')));
        return;
      }
      const info = describeSave(champ);
      const waits = needsKeys(app, champ);
      const play = h('button', { class: 'btn', type: 'button' }, 'PLAY');
      const del = h('button', { class: `btn${armed === slot ? ' danger' : ''}`, type: 'button' }, armed === slot ? 'SURE? DELETE' : 'DELETE');
      row.append(h('div', { class: 'slot-info' }, h('strong', null, info.who), h('small', null, waits ? NEEDS_KEYS : info.where)), h('div', { class: 'slot-actions' }, play, del));
      const at = menu.items.length;
      menu.add({
        el: play,
        onRight: () => menu.select(at + 1),
        onActivate: () => {
          if (waits) {
            app.sfx('error');
            return;
          }
          app.sfx('select');
          // The list goes first, so that the game that opens does not sit on top of it.
          app.closeOverlay();
          app.continueGame(slot);
        },
      });
      menu.add({
        el: del,
        onLeft: () => menu.select(at),
        onActivate: () => {
          if (armed !== slot) {
            armed = slot;
            app.sfx('error');
            render(at + 1);
            return;
          }
          armed = 0;
          app.sfx('back');
          app.deleteSave(slot);
          if (app.savedGames().every((c) => c === null)) app.closeOverlay();
          else render(0);
        },
      });
    });
    const back = h('button', { class: 'btn', type: 'button' }, 'BACK');
    list.append(h('div', { class: 'actions' }, back));
    menu.add({ el: back, onActivate: close });
    menu.select(keep, false, true);
  };
  render();

  const el = h(
    'div',
    { class: 'screen slots' },
    h(
      'div',
      { class: 'panel' },
      h('h2', null, 'SAVED SEASONS'),
      h('p', { class: 'lead' }, 'Go on with one of your seasons. A new championship goes in the first empty slot, or in the one you pick on the setup screen.'),
      list,
      h('p', { class: 'hint kbd' }, '↑ ↓ select   ·   ← → PLAY or DELETE   ·   ENTER confirm'),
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
