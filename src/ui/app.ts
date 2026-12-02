import { browserPage, countEvent, eventsOnRaceEnd, eventsOnRaceStart, gameCounter, type GameEvent } from '../core/analytics';
import { AudioEngine, type MusicKind, type MusicOptions } from '../core/audio';
import { controlLabels, type ControlLabels } from '../core/controls';
import { checkSongFile, clearMenuSong, loadMenuSong, saveMenuSong, songLabel } from '../core/customSong';
import { resolveFeatures, type Features } from '../core/features';
import { PadInput, padName } from '../core/gamepad';
import { QualityGovernor } from '../core/governor';
import { Haptics, type RumblePad } from '../core/haptics';
import { Input, type Action } from '../core/input';
import { THEME_SONG, loadSong } from '../core/musicData';
import { APP_KEPT, Installer, type InstallOutcome, type InstallState } from '../core/pwa';
import { SLOT_COUNT, clampSlot, clearChampionship, clearStats, loadChampionship, loadSettings, loadSlots, loadStats, saveChampionship, saveSettings, saveStats, type Settings } from '../core/storage';
import { TouchInput, touchLayout, touchWanted, type TapButton, type TouchLayout } from '../core/touch';
import { addRace, recordFromResults, type CareerStats, type RaceRecord, type Trophy } from '../game/career';
import {
  buildTrack,
  championshipOver,
  createChampionship,
  createRace,
  playerSetup,
  recordRace,
  standings,
  type Championship,
  type NewChampionshipOptions,
} from '../game/championship';
import { CAR_COLORS, CAR_MODEL_ORDER, type TrackWidth } from '../game/data';
import { createPractice, createSingleRace, type GameMode, type PracticeOptions, type RaceRules, type SingleRaceOptions } from '../game/modes';
import { COUNTDOWN_TIME, type RaceResultEntry } from '../game/race';
import { encodeTrackCode } from '../game/trackCode';
import type { Track } from '../game/track';
import { RaceView } from '../render/raceView';
import { specialsOf } from '../render/hud';
import type { TouchView } from '../render/touchHud';
import { createCareerScreen } from './career';
import { createControlsScreen } from './controls';
import { createCreditsScreen } from './credits';
import { createGuideScreen } from './guide';
import { clear } from './dom';
import { createGarageScreen } from './garage';
import { createPauseScreen } from './pause';
import { createFinaleScreen, createRaceResultsScreen, createResultsScreen } from './results';
import { createSettingsScreen } from './settings';
import { createSetupScreen } from './setup';
import { createSlotsScreen } from './slots';
import { createHelpScreen, createTitleScreen } from './title';
import type { AppApi, Screen, SfxKind } from './types';

type Mode = 'menu' | 'race' | 'results';

const END_DELAY = 1.3;
/** Device pixel ratio above this adds pixels nobody can see but the GPU still has to fill. */
const MAX_DPR = 2;
/** Windows bigger than 4K are rendered below native resolution and scaled up by the browser. */
const MAX_PIXELS = 3840 * 2160;
const SLOW_FRAME_MS = 22;

export class App implements AppApi {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly uiRoot: HTMLElement;
  private readonly input = new Input({
    bindings: () => this.cfg.keys,
    playing: () => this.mode === 'race' && !this.paused,
  });
  private readonly audio = new AudioEngine();
  private cfg: Settings = loadSettings();
  /** The newest features that are switched on: all, unless the address says otherwise. */
  private readonly flags: Features = resolveFeatures(window.location.search);
  /** `?night` in the address puts every race at night, whatever the setting says: a link to try it with, or to show it. */
  private readonly nightInAddress = new URLSearchParams(window.location.search).has('night');
  /** `?touch` in the address plays by touch, whatever the setting says: a link to try it with on a computer. */
  private readonly touchInAddress = new URLSearchParams(window.location.search).has('touch');
  /** The game as an app on the home screen: whether the browser offers it, and the button that asks for it. Off with the kill switch, or in a build that takes the app away. */
  private readonly installer = new Installer(window, this.flags.pwa && APP_KEPT);
  /** Whether the main pointer of this screen is a finger. */
  private readonly coarse = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  /** The fingers on the race, when it is played by touch. */
  private readonly touch = new TouchInput({
    layout: () => (this.mode === 'race' && !this.paused ? this.touchGeometry() : null),
    tap: (id) => this.onTouchTap(id),
  });
  private touchCache: { key: string; layout: TouchLayout } | null = null;
  private readonly pads = new PadInput({
    pads: () => this.cfg.pads,
    read: () => (typeof navigator.getGamepads === 'function' ? Array.from(navigator.getGamepads()) : []),
  });
  private readonly haptics = new Haptics({
    pads: () => this.cfg.pads,
    read: () => (typeof navigator.getGamepads === 'function' ? (Array.from(navigator.getGamepads()) as (RumblePad | null)[]) : []),
    enabled: () => this.cfg.rumble,
    now: () => performance.now(),
  });

  private champion: Championship | null = null;
  /** The save slot (1 to 3) the season being played is kept in. */
  private slot = 1;
  /**
   * Set for a single race or a practice session. The championship behind it is a throwaway one that only holds the
   * players' cars, and nothing is ever saved.
   */
  private raceRules: RaceRules | null = null;
  /** Starts the same kind of single race or practice session again. */
  private repeat: (() => void) | null = null;
  /** Starts the single race that was just run once more on the very same track. */
  private repeatTrack: (() => void) | null = null;
  /** Practice: the players picking weapons in the middle of the session, from whoever pressed up to player `last`. */
  private loadout: { last: number } | null = null;
  private track: Track | null = null;
  private view: RaceView | null = null;
  private mode: Mode = 'menu';
  private screen: Screen | null = null;
  private readonly stack: Screen[] = [];
  private paused = false;
  private raceEnded = false;
  private endTimer = 0;
  private attractTimer = 0;
  private musicRequest: { kind: MusicKind; opts: MusicOptions } | null = null;

  private W = 1;
  private H = 1;
  private last = 0;

  /** Lowers the render resolution (below native) only when the game cannot keep up. */
  private readonly governor = new QualityGovernor();
  private readonly frames = { time: 0, count: 0, slow: 0, worst: 0 };
  private fpsEl: HTMLElement | null = null;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    // The frame is always fully repainted, so an opaque canvas lets the browser skip blending it with the page.
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.uiRoot = uiRoot;
    this.audio.sound = this.cfg.sound;
    this.audio.music = this.cfg.music;
    this.audio.setCustomPreference(this.cfg.menuSong === 'custom');
    this.audio.onCustomFailed = () => {
      void clearMenuSong();
      this.setSettings({ menuSong: 'original', customSongName: '' });
    };
    void this.restoreSong();

    window.addEventListener('resize', () => {
      this.governor.reset();
      this.resize();
      // The controls have moved: a finger that was on one is on nothing now.
      this.touch.cancel();
    });
    window.addEventListener('pointerdown', () => this.wakeAudio());
    // iOS only lets a page make sound from the end of a touch, not from its start.
    window.addEventListener('touchend', () => this.wakeAudio(), { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.audio.suspend();
        if (this.mode === 'race' && !this.paused) this.pause();
        this.touch.cancel();
      } else {
        this.audio.resume();
      }
    });
    this.input.onPress((action, player) => this.onAction(action, player));
    this.pads.onPress((action, player) => this.onAction(action, player));
    this.resize();
    this.bindTouch();
    this.syncTouchClass();
    // A tablet whose keyboard comes off becomes a touch screen, and the other way round.
    this.coarse?.addEventListener?.('change', () => this.syncTouchClass());
    if (new URLSearchParams(window.location.search).has('fps')) this.toggleFps();
    this.toTitle();
  }

  start(): void {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  /* ---------------------------------------------------------------- loop */

  private frame = (now: number): void => {
    const raw = now - this.last;
    const dt = Math.min(0.1, raw / 1000);
    this.last = now;
    this.trackFrame(raw);
    this.pads.poll(now);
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

  /* ---------------------------------------------------------- performance */

  private toggleFps(): void {
    if (this.fpsEl) {
      this.fpsEl.remove();
      this.fpsEl = null;
      return;
    }
    const el = document.createElement('div');
    el.className = 'fps-meter';
    document.body.append(el);
    this.fpsEl = el;
  }

  /** Counts frames over one-second windows for the FPS readout and the resolution governor. */
  private trackFrame(rawMs: number): void {
    // Frames after a tab switch or a one-off stall say nothing about sustained speed.
    if (document.hidden || rawMs > 250) return;
    const f = this.frames;
    f.time += rawMs;
    f.count++;
    if (rawMs > SLOW_FRAME_MS) f.slow++;
    f.worst = Math.max(f.worst, rawMs);
    if (f.time < 1000) return;

    const fps = (f.count * 1000) / f.time;
    if (this.fpsEl) {
      const q = this.governor.quality;
      const scaled = q < 0.995 ? ` · ${Math.round(q * 100)}% res` : '';
      this.fpsEl.textContent = `${Math.round(fps)} fps · worst ${Math.round(f.worst)} ms · ${this.W}×${this.H}${scaled}`;
    }
    if (this.governor.update(fps, f.slow / f.count) !== null) this.resize();
    f.time = 0;
    f.count = 0;
    f.slow = 0;
    f.worst = 0;
  }

  /** Hands every human player's controls to the race: their keys, their game pad if they have one, and the screen when it is played by touch. */
  private feedKeys(view: RaceView): void {
    const i = this.input;
    // By touch there is one driver, whose throttle is held for them: the pedal that is left is the brake.
    const touch = this.touchDrives(view) ? this.touch : null;
    for (const human of view.race.humans) {
      const p = human.player;
      const k = human.keys;
      const pad = this.pads.stateOf(p)?.held;
      const brake = i.isDown(p, 'brake') || !!pad?.has('brake') || !!touch?.held('brake');
      k.up = i.isDown(p, 'accel') || !!pad?.has('accel') || (!!touch && !brake);
      k.down = brake;
      k.left = i.isDown(p, 'steerL');
      k.right = i.isDown(p, 'steerR');
      k.front = i.isDown(p, 'front') || !!pad?.has('front') || !!touch?.held('front');
      k.rear = i.isDown(p, 'rear') || !!pad?.has('rear') || !!touch?.held('rear');
      k.mine = i.isDown(p, 'mine') || !!pad?.has('mine') || !!touch?.held('mine');
      k.nitro = i.isDown(p, 'nitro') || !!pad?.has('nitro') || !!touch?.held('nitro');
      k.jump = i.isDown(p, 'jump') || !!pad?.has('jump') || !!touch?.held('jump');
      // The stick only takes over steering while it is moved, so the keys still work for the same player.
      const steer = this.pads.stateOf(p)?.steer ?? 0;
      k.stick = steer !== 0 ? steer : (touch?.steer(this.cfg.touchSteer) ?? null);
    }
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const nativeW = window.innerWidth * dpr;
    const nativeH = window.innerHeight * dpr;
    const k = Math.min(1, Math.sqrt(MAX_PIXELS / (nativeW * nativeH))) * this.governor.quality;
    this.W = Math.max(2, Math.floor(nativeW * k));
    this.H = Math.max(2, Math.floor(nativeH * k));
    this.canvas.width = this.W;
    this.canvas.height = this.H;
  }

  /* --------------------------------------------------------------- touch */

  /** Whether the game is played by touch on this screen (see `touchWanted`). Asked for when it matters, because the setting can change. */
  touchOn(): boolean {
    return touchWanted(this.flags.touch, this.cfg.touch, this.coarse?.matches ?? false, this.touchInAddress);
  }

  /** The page wears its touch clothes (bigger buttons, no keyboard hints) while it is played by touch. */
  private syncTouchClass(): void {
    document.documentElement.classList.toggle('touch', this.touchOn());
  }

  /** A race is played by touch when the screen is, and one person has the whole of it: the people of a shared screen need keys. */
  private touchDrives(view: RaceView): boolean {
    return this.touchOn() && view.race.humans.length === 1;
  }

  /** Where the controls of the race on screen are, or null when it is not played by touch. */
  private touchGeometry(): TouchLayout | null {
    const view = this.view;
    if (!view || !this.touchDrives(view)) return null;
    const race = view.race;
    const practice = race.practice !== null;
    const { nitro, jump } = specialsOf(race.humans[0]!.car, practice);
    const skip = race.humansDone && race.phase === 'running';
    const w = window.innerWidth;
    const h = window.innerHeight;
    const key = `${w}x${h}${nitro ? 'n' : ''}${jump ? 'j' : ''}${practice ? 'p' : ''}${skip ? 's' : ''}`;
    if (this.touchCache?.key !== key) this.touchCache = { key, layout: touchLayout(w, h, { nitro, jump, practice, skip }) };
    return this.touchCache.layout;
  }

  /** What the race view draws over the picture when the race is played by touch: the layout is in CSS pixels, and the canvas has `px` pixels to each. */
  private touchView(): TouchView | null {
    const layout = this.touchGeometry();
    return layout ? { layout, px: this.W / window.innerWidth, input: this.touch } : null;
  }

  private onTouchTap(id: TapButton): void {
    this.onAction(id === 'pause' ? 'pause' : id === 'reset' ? 'reset' : 'confirm', 0);
  }

  /** Listens to the fingers on the picture of the race. They are the controls while it is played by touch, and nothing otherwise. */
  private bindTouch(): void {
    const c = this.canvas;
    const at = (e: PointerEvent): [number, number] => {
      const r = c.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    c.addEventListener('pointerdown', (e) => {
      if (!this.touch.down(e.pointerId, ...at(e))) return;
      e.preventDefault();
      try {
        // The finger stays the control's even when it slides off the picture.
        c.setPointerCapture(e.pointerId);
      } catch {
        // A pointer that is already gone has nothing to capture.
      }
    });
    c.addEventListener('pointermove', (e) => this.touch.move(e.pointerId, ...at(e)));
    const lift = (e: PointerEvent): void => this.touch.up(e.pointerId);
    c.addEventListener('pointerup', lift);
    c.addEventListener('pointercancel', lift);
    c.addEventListener('lostpointercapture', lift);
    // A long press must not open a menu in the middle of a race.
    c.addEventListener('contextmenu', (e) => {
      if (this.touchOn()) e.preventDefault();
    });
  }

  /** Lets go of every key and every finger. */
  private releaseControls(): void {
    this.input.releaseAll();
    this.touch.cancel();
  }

  /* --------------------------------------------------------------- input */

  private wakeAudio(): void {
    this.audio.ensure();
    const want = this.musicRequest;
    if (want) this.audio.startMusic(want.kind, { ...want.opts, fresh: false });
  }

  private firstGesture = true;

  private onAction(action: Action, player: number): void {
    if (this.firstGesture) {
      this.firstGesture = false;
      this.wakeAudio();
    }
    if (action === 'mute') {
      this.setSettings({ sound: !this.cfg.sound });
      return;
    }
    if (action === 'fps') {
      this.toggleFps();
      return;
    }
    if (this.mode === 'race') {
      if (this.paused) {
        this.screen?.onAction(action, player);
        return;
      }
      const view = this.view;
      if (!view) return;
      if (action === 'pause') this.pause();
      else if (action === 'reset') view.requestReset(player);
      else if (action === 'confirm') {
        if (view.race.humansDone) view.race.skip();
        // In practice ENTER opens the weapons of whoever pressed it; the keyboard's ENTER belongs to nobody, so player 1.
        else if (this.raceRules?.practice) this.beginLoadout(Math.max(0, player), Math.max(0, player));
      }
      return;
    }
    this.screen?.onAction(action, player);
  }

  /* ---------------------------------------------------------------- audio */

  sfx(kind: SfxKind): void {
    this.audio.ensure();
    this.audio.play(kind === 'back' ? 'move' : kind, { volume: 0.8 });
  }

  private music(kind: MusicKind, opts: MusicOptions = {}): void {
    this.musicRequest = { kind, opts };
    this.audio.startMusic(kind, opts);
  }

  /* ----------------------------------------------------------- AppApi bits */

  settings(): Settings {
    return this.cfg;
  }

  installState(): InstallState {
    return this.installer.state();
  }

  install(): Promise<InstallOutcome> {
    return this.installer.install();
  }

  private labelCache: { keys: Settings['keys']; pads: Settings['pads']; labels: ControlLabels[] } | null = null;

  /** The names of a player's controls. The same objects come back until the keys or pads change, so drawing them is free. */
  controlLabels(player: number): ControlLabels {
    const cache = this.labelCache;
    if (!cache || cache.keys !== this.cfg.keys || cache.pads !== this.cfg.pads) {
      this.labelCache = { keys: this.cfg.keys, pads: this.cfg.pads, labels: [] };
    }
    const labels = this.labelCache!.labels;
    return (labels[player] ??= controlLabels(this.cfg, player));
  }

  setSettings(patch: Partial<Settings>): void {
    this.cfg = { ...this.cfg, ...patch };
    saveSettings(this.cfg);
    this.audio.setSound(this.cfg.sound);
    this.audio.setMusic(this.cfg.music);
    this.audio.setCustomPreference(this.cfg.menuSong === 'custom');
    if (this.view) this.view.race.assist = this.cfg.aids;
    this.syncTouchClass();
  }

  /* ------------------------------------------------- the player's own song */

  /** Loads the saved file, if any, so it can play as soon as the browser lets the page make sound. */
  private async restoreSong(): Promise<void> {
    if (!this.cfg.customSongName) return;
    const stored = await loadMenuSong();
    if (stored) this.audio.setCustomSong(stored.blob);
    else this.setSettings({ menuSong: 'original', customSongName: '' });
  }

  customSong(): { name: string } | null {
    return this.cfg.customSongName ? { name: this.cfg.customSongName } : null;
  }

  async importSong(file: File): Promise<{ ok: boolean; message: string }> {
    const problem = checkSongFile(file);
    if (problem) return { ok: false, message: problem };
    this.audio.ensure();
    if (!(await this.audio.tryCustomSong(file))) return { ok: false, message: "Your browser can't play that file. Try an MP3 or M4A." };
    let message = `Now playing “${songLabel(file.name)}”. The file stays on this device.`;
    try {
      await saveMenuSong(file.name, file);
    } catch {
      message = `Now playing “${songLabel(file.name)}”, but this browser will not keep it for next time.`;
    }
    this.setSettings({ menuSong: 'custom', customSongName: file.name });
    return { ok: true, message };
  }

  removeSong(): void {
    void clearMenuSong();
    this.setSettings({ menuSong: 'original', customSongName: '' });
    this.audio.setCustomSong(null);
  }

  savedGames(): (Championship | null)[] {
    // With the slots switched off the game keeps the one save it always had; the other slots are not even read, and stay as they are.
    if (!this.flags.slots) return Array.from({ length: SLOT_COUNT }, (_, i) => (i === 0 ? loadChampionship(1) : null));
    return loadSlots();
  }

  deleteSave(slot: number): void {
    if (slot === 1 || this.flags.slots) clearChampionship(slot);
  }

  careerStats(): CareerStats {
    return loadStats();
  }

  resetCareer(): void {
    clearStats();
  }

  features(): Features {
    return this.flags;
  }

  /**
   * Tells the counter that this was played; whether it is counted at all (the switch, the host, the site) is for the counter to decide.
   * It is a courtesy to the owner of the game, so whatever goes wrong in it is let go: a race starts whether it is counted or not.
   */
  private count(event: GameEvent): void {
    try {
      countEvent(browserPage(), gameCounter(this.flags.analytics), event);
    } catch {
      // Nothing to do about it.
    }
  }

  champ(): Championship {
    if (!this.champion) throw new Error('No championship in progress');
    return this.champion;
  }

  rules(): RaceRules | null {
    return this.raceRules;
  }

  save(): void {
    if (this.champion && !this.raceRules) saveChampionship(this.champion, this.slot);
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

  openGuide(): void {
    this.mount(createGuideScreen(this), true);
  }

  openSettings(): void {
    this.mount(createSettingsScreen(this), true);
  }

  openControls(player = 0): void {
    this.mount(createControlsScreen(this, player), true);
  }

  openCredits(): void {
    this.mount(createCreditsScreen(this), true);
  }

  openSlots(): void {
    this.mount(createSlotsScreen(this), true);
  }

  openCareer(): void {
    this.mount(createCareerScreen(this), true);
  }

  captureKey(fn: (e: KeyboardEvent) => void): () => void {
    return this.input.capture(fn);
  }

  capturePad(fn: (index: number) => void): () => void {
    return this.pads.capture(fn);
  }

  connectedPads(): { index: number; name: string }[] {
    return this.pads.connected().map((s) => ({ index: s.index, name: padName(s.id) }));
  }

  closeOverlay(): void {
    const top = this.screen;
    const below = this.stack.pop();
    if (!top || !below) return;
    top.dispose?.();
    top.el.remove();
    below.el.style.display = '';
    this.screen = below;
    below.onResume?.();
  }

  openSetup(mode: GameMode = 'championship', players = 1, cars?: number): void {
    this.backdrop(true);
    this.mount(createSetupScreen(this, mode, players, cars));
  }

  /* ------------------------------------------------------------------ flow */

  toTitle(): void {
    this.disposeView();
    this.champion = null;
    this.raceRules = null;
    this.repeat = null;
    this.repeatTrack = null;
    this.loadout = null;
    this.paused = false;
    this.mode = 'menu';
    this.startAttract();
    this.backdrop(false);
    this.mount(createTitleScreen(this));
    this.music('menu');
  }

  continueGame(slot = 1): void {
    // With the slots switched off only the first exists, whatever is asked.
    const at = this.flags.slots ? clampSlot(slot) : 1;
    const saved = loadChampionship(at);
    if (!saved) return;
    this.slot = at;
    this.champion = saved;
    this.raceRules = null;
    if (championshipOver(saved)) this.showFinale();
    else this.goGarage();
  }

  startChampionship(opts: NewChampionshipOptions, slot = 1): void {
    // The slots are only offered while their kill switch is on; with it off the one save the game always had is the one used.
    this.slot = this.flags.slots ? clampSlot(slot) : 1;
    // The DAMAGE option is only offered while its kill switch is on; whatever is asked, a switched-off feature stays off.
    this.champion = createChampionship({ ...opts, hardcore: opts.hardcore === true && this.flags.hardcore });
    this.raceRules = null;
    this.save();
    this.count('championship-started');
    this.goGarage();
  }

  startSingleRace(opts: SingleRaceOptions): void {
    this.beginSingleRace(opts, opts);
  }

  /**
   * `played` is what the race is made from; `opts` is what RACE AGAIN starts over from, so that a race played on the same
   * track as before does not pin every later RACE AGAIN to that track.
   */
  private beginSingleRace(opts: SingleRaceOptions, played: SingleRaceOptions): void {
    const { champ, rules } = createSingleRace(played);
    this.champion = champ;
    this.raceRules = rules;
    this.repeat = () => this.startSingleRace(opts);
    // The seed, the scenery and the width of the road are all it takes to bring the same track (and the same opponents) back.
    this.repeatTrack = () => this.beginSingleRace(opts, { ...opts, seed: champ.seed, theme: rules.theme, ...(this.track ? { width: this.track.width } : {}) });
    this.track = null;
    this.goGarage();
  }

  startPractice(opts: PracticeOptions): void {
    const { champ, rules } = createPractice(opts);
    this.champion = champ;
    this.raceRules = rules;
    this.repeat = () => this.startPractice(opts);
    this.repeatTrack = null;
    this.track = null;
    this.count('practice-started');
    this.goGarage();
  }

  /** A single race again: the same options, but a new track and new opponents. */
  raceAgain(): void {
    this.repeat?.();
  }

  sameTrack(): void {
    this.repeatTrack?.();
  }

  trackCode(): string | null {
    return this.champion && this.raceRules?.mode === 'race' ? encodeTrackCode(this.champion.seed, this.raceRules.theme, this.track?.width) : null;
  }

  /** How wide the roads of the next races are: what a track code asked for, otherwise what the settings say (the usual with the option switched off). */
  private trackWidth(): TrackWidth {
    return this.flags.width ? (this.raceRules?.width ?? this.cfg.trackWidth) : 'normal';
  }

  /** Each player in turn visits the garage, then the race starts. */
  private goGarage(player = 0): void {
    const champ = this.champ();
    // The whole party sees the same next track, so it is made once per round.
    if (player === 0 || !this.track) this.track = buildTrack(champ, champ.round, this.raceRules?.theme, this.trackWidth());
    this.mode = 'menu';
    if (player === 0) {
      this.startAttract();
      this.music('menu');
    }
    this.backdrop(true);
    this.mount(createGarageScreen(this, this.track, player, { loadout: this.raceRules?.practice != null }));
  }

  garageDone(player: number): void {
    if (this.loadout) {
      if (player < this.loadout.last) this.mountLoadout(player + 1);
      else this.finishLoadout();
      return;
    }
    if (player + 1 < this.champ().players.length) this.goGarage(player + 1);
    else this.startRace();
  }

  /* ---------------------------------------------------------------- loadout */

  openLoadout(): void {
    this.beginLoadout(0, this.champ().players.length - 1);
  }

  /** Practice: freezes the race while the players from `first` to `last` pick their weapons. */
  private beginLoadout(first: number, last: number): void {
    if (this.mode !== 'race' || !this.view || !this.raceRules?.practice || !this.track || this.loadout) return;
    // A game pad can belong to a player slot that nobody is playing in: its press must not freeze the race for a screen that cannot open.
    if (first < 0 || last >= this.champ().players.length) return;
    if (!this.paused) this.freeze();
    this.loadout = { last };
    this.mountLoadout(first);
  }

  private mountLoadout(player: number): void {
    this.backdrop(true);
    this.mount(createGarageScreen(this, this.track!, player, { loadout: true, inRace: true, lastPlayer: this.loadout!.last }));
  }

  /** The cars take on the weapons their players chose, and the session goes on. */
  private finishLoadout(): void {
    this.loadout = null;
    const view = this.view;
    const champ = this.champion;
    if (view && champ) {
      view.race.humans.forEach((human, i) => {
        const player = champ.players[i];
        if (player) human.car.setLoadout(player.front, player.rear, player.mine, playerSetup(champ, i).levels);
      });
    }
    this.resume();
  }

  private showFinale(): void {
    this.mode = 'menu';
    this.startAttract();
    this.backdrop(true);
    this.mount(createFinaleScreen(this));
  }

  /** `restart` is the pause menu's RESTART: the same race over again, which is not another race to count. */
  private startRace(restart = false): void {
    const champ = this.champ();
    const track = this.track ?? buildTrack(champ, champ.round, this.raceRules?.theme, this.trackWidth());
    this.track = track;
    this.disposeView();
    const race = createRace(champ, track, { assist: this.cfg.aids, rules: this.raceRules, damage: this.flags.hardcore, mystery: this.flags.mystery, hazards: this.flags.hazards });
    this.view = new RaceView(race, {
      audio: this.audio,
      hud: true,
      keys: (player) => this.controlLabels(player),
      rumble: (player, amount) => this.haptics.shake(player, amount),
      // Night is only how a race looks, so it can be switched in the middle of one; its kill switch beats the setting and the address.
      night: () => this.flags.night && (this.cfg.night || this.nightInAddress),
      touch: () => this.touchView(),
    });
    this.mode = 'race';
    this.paused = false;
    this.loadout = null;
    this.raceEnded = false;
    this.releaseControls();
    this.hideUi();
    for (const event of eventsOnRaceStart({ restart, practice: this.raceRules?.practice != null })) this.count(event);
    // Each kind of track has its own song; its intro is timed to end as the lights go out.
    const songId = THEME_SONG[track.theme];
    const intro = loadSong(songId).introSeconds;
    this.music('race', { song: songId, fresh: true, leadIn: Math.max(0, COUNTDOWN_TIME - intro - 0.12) });
  }

  restartRace(): void {
    this.startRace(true);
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
    this.mode = 'results';
    view.paused = true;
    this.raceEnded = false;
    this.backdrop(true);
    let seasonOver = false;
    if (this.raceRules) {
      // A single race has no prize money or points to hand out.
      const trophies = this.recordCareer(results, 0);
      this.mount(createRaceResultsScreen(this, { results, trophies, trackName: track.name, laps: race.laps }));
    } else {
      const outcomes = recordRace(champ, results, track, race.laps, this.flags.hardcore);
      this.save();
      const season = championshipOver(champ) ? { won: standings(champ)[0]?.car === 0, hardcore: champ.hardcore === true && this.flags.hardcore } : undefined;
      // The race that ends the season, once: the finale shown again by CONTINUE is not another championship.
      seasonOver = season !== undefined;
      const trophies = this.recordCareer(results, outcomes[0]?.total ?? 0, season);
      this.mount(createResultsScreen(this, { results, outcomes, trophies, trackName: track.name, laps: race.laps }));
    }
    for (const event of eventsOnRaceEnd({ practice: this.raceRules?.practice != null, seasonOver })) this.count(event);
    this.music('menu');
  }

  /** Adds the race to the career of player 1, and says which trophies it earned (none, and nothing kept, with the career switched off). */
  private recordCareer(results: RaceResultEntry[], money: number, season?: RaceRecord['season']): Trophy[] {
    if (!this.flags.career) return [];
    const record = recordFromResults(results, money, season);
    if (!record) return [];
    const stats = loadStats();
    const trophies = addRace(stats, record);
    saveStats(stats);
    return trophies;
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
    this.freeze();
    this.mount(createPauseScreen(this));
  }

  /** Stops the race and the sound of it; whatever menu comes next is up to the caller. */
  private freeze(): void {
    if (!this.view) return;
    this.paused = true;
    this.view.paused = true;
    this.audio.silenceLoops();
    this.releaseControls();
    this.backdrop(true);
  }

  resume(): void {
    if (!this.view) return;
    this.paused = false;
    this.view.paused = false;
    this.releaseControls();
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
      players: [{ name: 'Attract', modelId: CAR_MODEL_ORDER[seed % CAR_MODEL_ORDER.length]!, color: CAR_COLORS[seed % CAR_COLORS.length]! }],
      difficulty: 'normal',
      totalRaces: 8,
      seed,
    });
    champ.round = seed % 6;
    const track = buildTrack(champ, champ.round, undefined, this.trackWidth());
    const race = createRace(champ, track, { attract: true });
    this.view = new RaceView(race, { audio: null, hud: false, keys: (player) => this.controlLabels(player) });
    this.attractTimer = 0;
  }

  private checkAttract(dt: number): void {
    const view = this.view;
    if (!view || view.race.phase !== 'over') return;
    this.attractTimer += dt;
    if (this.attractTimer > 1.5) this.startAttract();
  }
}
