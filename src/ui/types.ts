import type { ControlLabels } from '../core/controls';
import type { Features } from '../core/features';
import type { Action } from '../core/input';
import type { InstallOutcome, InstallState } from '../core/pwa';
import type { Settings } from '../core/storage';
import type { CareerStats } from '../game/career';
import type { Championship, NewChampionshipOptions } from '../game/championship';
import type { GameMode, PracticeOptions, RaceRules, SingleRaceOptions } from '../game/modes';

export interface Screen {
  el: HTMLElement;
  /** Return true when the action was consumed. `player` is who pressed it, or -1 when the key belongs to nobody. */
  onAction(action: Action, player: number): boolean;
  /** An overlay that was opened over this screen (the controls, say) has been closed: what it may have changed can be shown again. */
  onResume?(): void;
  dispose?(): void;
}

export type SfxKind = 'move' | 'select' | 'error' | 'buy' | 'back';

/** Everything a screen may ask of the application. */
export interface AppApi {
  sfx(kind: SfxKind): void;
  /** Which of the newest features are on: all of them unless the address switched some off (see `core/features.ts`). */
  features(): Features;
  /** Whether the game is played with fingers on this screen: the controls are then buttons on the screen, and there are no keys to press. */
  touchOn(): boolean;
  settings(): Settings;
  setSettings(patch: Partial<Settings>): void;
  /** Whether the browser can put the game on the home screen with a button (`ready`), only by hand from the share sheet (`ios`), or not at all (`none`: it is installed already, or the app is off). */
  installState(): InstallState;
  /** Asks the browser to put the game on the home screen. */
  install(): Promise<InstallOutcome>;
  /** What a player's controls are called on screen: their keys, or the buttons of their game pad. */
  controlLabels(player: number): ControlLabels;
  /** The menu song the player picked from their own files, if there is one. */
  customSong(): { name: string } | null;
  /** Use an audio file from the player's computer as the menu music. */
  importSong(file: File): Promise<{ ok: boolean; message: string }>;
  /** Forget the player's own menu song. */
  removeSong(): void;
  /** The seasons in the save slots, first to last, with null for an empty slot. With the slots switched off only the first can hold one. */
  savedGames(): (Championship | null)[];
  /** The season being played, or the throwaway one behind a single race or a practice session. */
  champ(): Championship;
  /** What is special about the race being set up or driven when it is not part of a championship, otherwise null. */
  rules(): RaceRules | null;
  save(): void;
  /** Goes on with the season in a save slot (1 to 3, the first by default). */
  continueGame(slot?: number): void;
  /** Empties a save slot, for good. */
  deleteSave(slot: number): void;
  /** Opens the list of saved seasons, to continue one or delete it. */
  openSlots(): void;
  /** Opens the career: the statistics and the trophies of player 1. */
  openCareer(): void;
  /** What the career of player 1 comes to so far. */
  careerStats(): CareerStats;
  /** Wipes the career clean: the statistics and the trophies. */
  resetCareer(): void;
  /** The screen for starting a game in that mode, with that many people already chosen to play (1 to 4) and, for a single race, that many cars on the grid. */
  openSetup(mode?: GameMode, players?: number, cars?: number): void;
  /** Starts a championship, saved in a slot (1 to 3, the first by default; always the first with the slots switched off). */
  startChampionship(opts: NewChampionshipOptions, slot?: number): void;
  startSingleRace(opts: SingleRaceOptions): void;
  startPractice(opts: PracticeOptions): void;
  /** Opens ON THE TRACK: what lies on a track, with a picture of each thing. */
  openGuide(): void;
  openHelp(): void;
  /** Sound, music, driving aids, the menu song and the controls. */
  openSettings(): void;
  /** The screen where the players pick their keys and game pads, opening on that player (0 is the first). */
  openControls(player?: number): void;
  openCredits(): void;
  /** The game pads that can be used right now. */
  connectedPads(): { index: number; name: string }[];
  /** Hands the next button pressed on any game pad to `fn` (the pad's number). Returns a function that stops waiting. */
  capturePad(fn: (index: number) => void): () => void;
  /** Hands the next key press to `fn` instead of the game. Returns a function that stops waiting. */
  captureKey(fn: (e: KeyboardEvent) => void): () => void;
  closeOverlay(): void;
  toTitle(): void;
  /** A player has finished in the garage: the next player goes in, or the race starts after the last one. */
  garageDone(player: number): void;
  /** Practice: every player picks weapons again, in the middle of the session. */
  openLoadout(): void;
  afterResults(): void;
  /** After a single race: the same kind of race again, on a new track. */
  raceAgain(): void;
  /** After a single race: the very same track (and drivers) once more. */
  sameTrack(): void;
  /** The code of the track of the single race being played, which brings the same track back; null in any other game. */
  trackCode(): string | null;
  resume(): void;
  restartRace(): void;
}
