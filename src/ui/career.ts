import type { Action } from '../core/input';
import { TALLY, TROPHIES, trophyProgress, type CareerStats, type Trophy } from '../game/career';
import { clear, h, money } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

const count = (n: number): string => n.toLocaleString('en-US');

/** One trophy: a medal, what it takes and, until it is earned, how far along the career is. */
function trophyCard(trophy: Trophy, stats: CareerStats): HTMLElement {
  const earned = stats.unlocked.includes(trophy.id);
  const { have, need } = trophyProgress(stats, trophy);
  return h(
    'div',
    { class: `guide-card medal-card${earned ? ' earned' : ' locked'}` },
    h('div', { class: 'medal' }, trophy.glyph),
    h(
      'div',
      { class: 'guide-info' },
      h('div', { class: 'guide-name' }, trophy.name),
      h('p', { class: 'guide-text' }, trophy.text),
      earned
        ? h('div', { class: 'medal-state' }, 'EARNED')
        : h('div', { class: 'medal-bar' }, h('i', { style: `width:${Math.round((have / need) * 100)}%` }), h('span', null, `${count(have)} / ${count(need)}`)),
    ),
  );
}

/** CAREER: the statistics and the trophies of player 1 over every race they have run. It can be wiped (asking twice). */
export function createCareerScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const body = h('div', { class: 'guide-body' });
  const reset = h('button', { class: 'btn', type: 'button' }, 'RESET CAREER');
  const back = h('button', { class: 'btn primary', type: 'button' }, 'BACK');
  /** Whether RESET CAREER was pressed once and waits for a second press. */
  let armed = false;

  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const disarm = (): void => {
    armed = false;
    reset.textContent = 'RESET CAREER';
    reset.classList.remove('danger');
  };

  const render = (): void => {
    const stats = app.careerStats();
    clear(body);
    body.append(
      h('h3', { class: 'section' }, 'STATS'),
      h('div', { class: 'stat-grid' }, ...TALLY.map(({ key, label }) => h('div', { class: 'stat-card' }, h('b', null, key === 'money' ? money(stats[key]) : count(stats[key])), h('span', null, label)))),
      h('h3', { class: 'section' }, `TROPHIES  ·  ${stats.unlocked.length} of ${TROPHIES.length}`),
      h('div', { class: 'guide-grid' }, ...TROPHIES.map((t) => trophyCard(t, stats))),
    );
  };
  render();

  menu.add({
    el: reset,
    onRight: () => menu.select(1),
    onFocus: (focused) => {
      if (!focused && armed) disarm();
    },
    onActivate: () => {
      if (!armed) {
        armed = true;
        reset.textContent = 'SURE? ERASE IT ALL';
        reset.classList.add('danger');
        app.sfx('error');
        return;
      }
      disarm();
      app.resetCareer();
      render();
      app.sfx('back');
    },
  });
  menu.add({ el: back, onLeft: () => menu.select(0), onActivate: close });
  menu.select(1, false);

  const el = h(
    'div',
    { class: 'screen guide career' },
    h(
      'div',
      { class: 'panel full' },
      h('h2', null, 'CAREER'),
      h('p', { class: 'lead' }, 'Every race player 1 runs counts, in a championship or on its own (not practice). Kept on this computer, in this browser.'),
      body,
      h('div', { class: 'actions' }, reset, back),
    ),
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'pause' || action === 'back') {
        close();
        return true;
      }
      // The list is longer than a small window: up and down scroll it, and left and right move between the two buttons.
      if (action === 'up' || action === 'down') {
        body.scrollBy({ top: action === 'up' ? -110 : 110, behavior: 'smooth' });
        return true;
      }
      return menu.handle(action);
    },
  };
}
