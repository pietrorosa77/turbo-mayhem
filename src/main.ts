import './style.css';
import { browserPage, countVisit, gameCounter } from './core/analytics';
import { APP_KEPT, startPwa } from './core/pwa';
import { App } from './ui/app';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

const app = new App(canvas, ui);
app.start();
countVisit(browserPage(), gameCounter(app.features().analytics));

// The game as an app: asked for after the page has loaded, so that it never competes with the game for the network; with the kill
// switch thrown (?off=pwa), or in a build that takes the app away, it removes what an earlier visit may have left instead.
void startPwa({
  enabled: app.features().pwa && APP_KEPT,
  dev: import.meta.env.DEV,
  baseUri: document.baseURI,
  navigator,
  caches: 'caches' in window ? window.caches : undefined,
  linkManifest: (href) => {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = href;
    document.head.append(link);
  },
  loaded: () => (document.readyState === 'complete' ? Promise.resolve() : new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }))),
});

if (import.meta.env.DEV) (window as unknown as { __app: App }).__app = app;
