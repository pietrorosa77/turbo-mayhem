import { AudioEngine } from '../core/audio';
import { Input, type Action } from '../core/input';
import { loadChampionship, loadSettings, saveChampionship, saveSettings, type Settings } from '../core/storage';
import {
  buildTrack,
  championshipOver,
  createChampionship,
  createRace,
  recordRace,
  type Championship,
  type NewChampionshipOptions,
} from '../game/championship';
import { CAR_COLORS, CAR_MODEL_ORDER } from '../game/data';
import type { Track } from '../game/track';
import { RaceView } from '../render/raceView';
import { clear } from './dom';
import { createGarageScreen } from './garage';
import { createPauseScreen } from './pause';
import { createFinaleScreen, createResultsScreen } from './results';
import { createSetupScreen } from './setup';
import { createHelpScreen, createTitleScreen } from './title';
import type { AppApi, Screen, SfxKind } from './types';

type Mode = 'menu' | 'race' | 'results';

const END_DELAY = 1.3;

export class App implements AppApi {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly uiRoot: HTMLElement;
  private readonly input = new Input();
  private readonly audio = new AudioEngine();
  private cfg: Settings = loadSettings();

  private champion: Championship | null = null;
  private track: Track | null = null;
  private view: RaceView | null = null;
  private mode: Mode = 'menu';
  private screen: Screen | null = null;
  private readonly stack: Screen[] = [];
  private paused = false;
  private raceEnded = false;
  private endTimer = 0;
  private attractTimer = 0;
  private musicKind: 'menu' | 'race' | null = null;

  private W = 1;
  private H = 1;
  private last = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.uiRoot = uiRoot;
    this.audio.sound = this.cfg.sound;
    this.audio.music = this.cfg.music;

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pointerdown', () => this.wakeAudio());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.audio.suspend();
        if (this.mode === 'race' && !this.paused) this.pause();
      } else {
        this.audio.resume();
      }
    });
    this.input.onPress((action, e) => this.onAction(action, e));
    this.resize();
    this.toTitle();
  }

  start(): void {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- loop */

  private frame = (now: number): void => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const view = this.view;
    if (view) {
      if (this.mode === 'race' && !this.paused) this.feedKeys(view);
      view.update(dt);
      view.render(this.ctx, this.W, this.H);
      if (this.mode === 'race') this.checkRaceEnd(dt);
      else if (this.mode === 'menu') this.checkAttract(dt);
    }
    requestAnimationFrame(this.frame);
  };

  private feedKeys(view: RaceView): void {
    const k = view.race.keys;
    const i = this.input;
    k.up = i.isDown('up');
    k.down = i.isDown('down');
    k.left = i.isDown('left');
    k.right = i.isDown('right');
    k.front = i.isDown('front');
    k.rear = i.isDown('rear');
    k.mine = i.isDown('mine');
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = Math.max(2, Math.floor(window.innerWidth * dpr));
    this.H = Math.max(2, Math.floor(window.innerHeight * dpr));
    this.canvas.width = this.W;
    this.canvas.height = this.H;
  }

  /* --------------------------------------------------------------- input */

  private wakeAudio(): void {
    this.audio.ensure();
    if (this.musicKind) this.audio.startMusic(this.musicKind);
  }

  private firstGesture = true;

  private onAction(action: Action, e: KeyboardEvent): void {
    if (this.firstGesture) {
      this.firstGesture = false;
      this.wakeAudio();
    }
    if (action === 'mute') {
      this.setSettings({ sound: !this.cfg.sound });
      return;
    }
    if (this.mode === 'race') {
      if (this.paused) {
        this.screen?.onAction(action, e);
        return;
      }
      const view = this.view;
      if (!view) return;
      if (action === 'pause') this.pause();
      else if (action === 'reset') view.requestReset();
      else if (action === 'confirm' && view.race.humanCar?.finished) view.race.skip();
      return;
    }
    this.screen?.onAction(action, e);
  }

  /* ---------------------------------------------------------------- audio */

  sfx(kind: SfxKind): void {
    this.audio.ensure();
    this.audio.play(kind === 'back' ? 'move' : kind, { volume: 0.8 });
  }

  private music(kind: 'menu' | 'race'): void {
    this.musicKind = kind;
    this.audio.startMusic(kind);
  }

  /* ----------------------------------------------------------- AppApi bits */

  settings(): Settings {
    return this.cfg;
  }

  setSettings(patch: Partial<Settings>): void {
    this.cfg = { ...this.cfg, ...patch };
    saveSettings(this.cfg);
    this.audio.setSound(this.cfg.sound);
    this.audio.setMusic(this.cfg.music);
  }

  savedGame(): Championship | null {
    return loadChampionship();
  }

  champ(): Championship {
    if (!this.champion) throw new Error('No championship in progress');
    return this.champion;
  }

  save(): void {
    if (this.champion) saveChampionship(this.champion);
  }

  /* --------------------------------------------------------------- screens */

  private mount(screen: Screen, overlay = false): void {
    if (overlay && this.screen) {
      this.stack.push(this.screen);
      this.screen.el.style.display = 'none';
    } else {
      this.screen?.dispose?.();
      clear(this.uiRoot);
    }
    this.screen = screen;
    this.uiRoot.append(screen.el);
    this.uiRoot.classList.remove('hidden');
  }

  private hideUi(): void {
    this.screen?.dispose?.();
    this.stack.length = 0;
    this.screen = null;
    clear(this.uiRoot);
    this.uiRoot.classList.add('hidden');
  }

  private backdrop(dim: boolean): void {
    this.uiRoot.classList.toggle('dim', dim);
  }

  openHelp(): void {
    this.mount(createHelpScreen(this), true);
  }

  closeOverlay(): void {
    const top = this.screen;
    const below = this.stack.pop();
    if (!top || !below) return;
    top.dispose?.();
    top.el.remove();
    below.el.style.display = '';
    this.screen = below;
  }

  openSetup(): void {
    this.backdrop(true);
    this.mount(createSetupScreen(this));
  }

  /* ------------------------------------------------------------------ flow */

  toTitle(): void {
    this.disposeView();
    this.champion = null;
    this.paused = false;
    this.mode = 'menu';
    this.startAttract();
    this.backdrop(false);
    this.mount(createTitleScreen(this));
    this.music('menu');
  }

  continueGame(): void {
    const saved = loadChampionship();
    if (!saved) return;
    this.champion = saved;
    if (championshipOver(saved)) this.showFinale();
    else this.goGarage();
  }

  startChampionship(opts: NewChampionshipOptions): void {
    this.champion = createChampionship(opts);
    this.save();
    this.goGarage();
  }

  private goGarage(): void {
    const champ = this.champ();
    this.track = buildTrack(champ);
    this.mode = 'menu';
    this.startAttract();
    this.backdrop(true);
    this.mount(createGarageScreen(this, this.track));
    this.music('menu');
  }

  private showFinale(): void {
    this.mode = 'menu';
    this.startAttract();
    this.backdrop(true);
    this.mount(createFinaleScreen(this));
  }

  startRace(): void {
    const champ = this.champ();
    const track = this.track ?? buildTrack(champ);
    this.track = track;
    this.disposeView();
    const race = createRace(champ, track);
    this.view = new RaceView(race, { audio: this.audio, hud: true });
    this.mode = 'race';
    this.paused = false;
    this.raceEnded = false;
    this.input.releaseAll();
    this.hideUi();
    this.music('race');
  }

  restartRace(): void {
    this.startRace();
  }

  /* ----------------------------------------------------------- race ending */

  private checkRaceEnd(dt: number): void {
    const view = this.view;
    if (!view || this.paused) return;
    if (!this.raceEnded && view.race.phase === 'over') {
      this.raceEnded = true;
      this.endTimer = END_DELAY;
      this.audio.silenceLoops();
    }
    if (this.raceEnded) {
      this.endTimer -= dt;
      if (this.endTimer <= 0) this.finishRace();
    }
  }

  private finishRace(): void {
    const view = this.view;
    const champ = this.champion;
    const track = this.track;
    if (!view || !champ || !track) return;
    const race = view.race;
    const results = race.results();
    const outcome = recordRace(champ, results, track, race.laps);
    this.save();
    this.mode = 'results';
    view.paused = true;
    this.raceEnded = false;
    this.backdrop(true);
    this.mount(createResultsScreen(this, { results, outcome, trackName: track.name, laps: race.laps }));
    this.music('menu');
  }

  afterResults(): void {
    const champ = this.champ();
    if (championshipOver(champ)) {
      this.disposeView();
      this.showFinale();
    } else {
      this.goGarage();
    }
  }

  /* ---------------------------------------------------------------- pause */

  private pause(): void {
    if (this.mode !== 'race' || this.paused || !this.view) return;
    this.paused = true;
    this.view.paused = true;
    this.audio.silenceLoops();
    this.input.releaseAll();
    this.backdrop(true);
    this.mount(createPauseScreen(this));
  }

  resume(): void {
    if (!this.view) return;
    this.paused = false;
    this.view.paused = false;
    this.input.releaseAll();
    this.hideUi();
  }

  /* --------------------------------------------------------------- attract */

  private disposeView(): void {
    this.view?.dispose();
    this.view = null;
  }

  /** AI-only race that runs behind the menus. */
  private startAttract(): void {
    this.disposeView();
    const seed = Math.floor(Math.random() * 0xffffffff);
    const champ = createChampionship({
      name: 'Attract',
      modelId: CAR_MODEL_ORDER[seed % CAR_MODEL_ORDER.length]!,
      color: CAR_COLORS[seed % CAR_COLORS.length]!,
      difficulty: 'normal',
      totalRaces: 8,
      seed,
    });
    champ.round = seed % 6;
    const track = buildTrack(champ);
    const race = createRace(champ, track, { attract: true });
    this.view = new RaceView(race, { audio: null, hud: false });
    this.attractTimer = 0;
  }

  private checkAttract(dt: number): void {
    const view = this.view;
    if (!view || view.race.phase !== 'over') return;
    this.attractTimer += dt;
    if (this.attractTimer > 1.5) this.startAttract();
  }
}
