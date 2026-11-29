import type { Action } from '../core/input';
import type { Settings } from '../core/storage';
import type { Championship, NewChampionshipOptions } from '../game/championship';

export interface Screen {
  el: HTMLElement;
  /** Return true when the action was consumed. */
  onAction(action: Action, e: KeyboardEvent): boolean;
  dispose?(): void;
}

export type SfxKind = 'move' | 'select' | 'error' | 'buy' | 'back';

/** Everything a screen may ask of the application. */
export interface AppApi {
  sfx(kind: SfxKind): void;
  settings(): Settings;
  setSettings(patch: Partial<Settings>): void;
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
  openSetup(): void;
  startChampionship(opts: NewChampionshipOptions): void;
  openHelp(): void;
  /** The screen where the player picks their keys. */
  openControls(): void;
  /** Hands the next key press to `fn` instead of the game. Returns a function that stops waiting. */
  captureKey(fn: (e: KeyboardEvent) => void): () => void;
  closeOverlay(): void;
  toTitle(): void;
  startRace(): void;
  afterResults(): void;
  resume(): void;
  restartRace(): void;
}
