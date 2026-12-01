import './style.css';
import { browserPage, countVisit, gameCounter } from './core/analytics';
import { App } from './ui/app';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLElement;

const app = new App(canvas, ui);
app.start();
countVisit(browserPage(), gameCounter(app.features().analytics));

if (import.meta.env.DEV) (window as unknown as { __app: App }).__app = app;
