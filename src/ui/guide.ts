import type { Action } from '../core/input';
import { trackGuide, type GuideEntry } from '../game/guide';
import { guideIconUrl } from '../render/guideArt';
import { h } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

/** How far an arrow key scrolls the list (pixels). */
const SCROLL_STEP = 110;
/** The pictures are painted at twice the size they are shown at, to stay sharp on a high-density screen. */
const ICON_SHOWN = 84;

/** ON THE TRACK: a picture and a few words for everything that lies on a track. Opens from HOW TO PLAY and from the pause menu. */
export function createGuideScreen(app: AppApi): Screen {
  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const back = h('button', { class: 'btn primary', type: 'button' }, 'BACK');
  // The menu turns a click on the button into a press of it as well: no handler of its own, or a click would close two screens.
  const menu = new Menu((k) => app.sfx(k));
  menu.add({ el: back, onActivate: close });

  const card = (entry: GuideEntry): HTMLElement =>
    h(
      'div',
      { class: 'guide-card' },
      h('img', { class: 'guide-icon', src: guideIconUrl(entry.id, ICON_SHOWN * 2), alt: '', width: ICON_SHOWN, height: ICON_SHOWN }),
      h('div', { class: 'guide-info' }, h('div', { class: 'guide-name' }, entry.name), h('p', { class: 'guide-text' }, entry.text)),
    );

  const body = h('div', { class: 'guide-body' });
  for (const group of trackGuide(app.features())) {
    body.append(h('h3', { class: 'section' }, group.title), h('p', { class: 'guide-intro' }, group.intro), h('div', { class: 'guide-grid' }, ...group.entries.map(card)));
  }

  const el = h(
    'div',
    { class: 'screen guide' },
    h(
      'div',
      { class: 'panel full' },
      h('h2', null, 'ON THE TRACK'),
      h('p', { class: 'lead' }, 'Everything you can find on a track, and what it does.'),
      body,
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
      // The list is longer than a small window: up and down scroll it.
      if (action === 'up' || action === 'down') {
        body.scrollBy({ top: action === 'up' ? -SCROLL_STEP : SCROLL_STEP, behavior: 'smooth' });
        return true;
      }
      return menu.handle(action);
    },
  };
}
