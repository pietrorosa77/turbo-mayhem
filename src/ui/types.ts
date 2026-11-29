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
  savedGame(): Championship | null;
  champ(): Championship;
  save(): void;
  continueGame(): void;
  openSetup(): void;
  startChampionship(opts: NewChampionshipOptions): void;
  openHelp(): void;
  closeOverlay(): void;
  toTitle(): void;
  startRace(): void;
  afterResults(): void;
  resume(): void;
  restartRace(): void;
}
