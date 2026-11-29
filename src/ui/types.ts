import type { ControlLabels } from '../core/controls';
import type { Action } from '../core/input';
import type { Settings } from '../core/storage';
import type { Championship, NewChampionshipOptions } from '../game/championship';

export interface Screen {
  el: HTMLElement;
  /** Return true when the action was consumed. `player` is who pressed it, or -1 when the key belongs to nobody. */
  onAction(action: Action, player: number): boolean;
  dispose?(): void;
}

export type SfxKind = 'move' | 'select' | 'error' | 'buy' | 'back';

/** Everything a screen may ask of the application. */
export interface AppApi {
  sfx(kind: SfxKind): void;
  settings(): Settings;
  setSettings(patch: Partial<Settings>): void;
  /** What a player's controls are called on screen: their keys, or the buttons of their game pad. */
  controlLabels(player: number): ControlLabels;
  /** The menu song the player picked from their own files, if there is one. */
  customSong(): { name: string } | null;
  /** Use an audio file from the player's computer as the menu music. */
  importSong(file: File): Promise<{ ok: boolean; message: string }>;
  /** Forget the player's own menu song. */
  removeSong(): void;
  savedGame(): Championship | null;
  champ(): Championship;
  save(): void;
  continueGame(): void;
  /** The screen for starting a championship, with that many people already chosen to play (1 to 4). */
  openSetup(players?: number): void;
  startChampionship(opts: NewChampionshipOptions): void;
  openHelp(): void;
  /** The screen where the players pick their keys and game pads. */
  openControls(): void;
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
  afterResults(): void;
  resume(): void;
  restartRace(): void;
}
