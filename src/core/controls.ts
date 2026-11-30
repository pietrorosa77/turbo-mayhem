import { bindingLabel, slotAction, type DriveAction, type KeyBindings } from './keymap';

/** What each of a player's controls is called on screen: the keys they chose, or the buttons of their game pad. */
export interface ControlLabels {
  accel: string;
  brake: string;
  /** What steers the car, shown as one item: "← →", "A D" or "L-STICK". */
  steer: string;
  front: string;
  rear: string;
  mine: string;
  nitro: string;
  jump: string;
  reset: string;
}

/** The game pad layout: triggers for the pedals, the stick to steer, the face buttons for the weapons, the bumpers for nitro and the jump. */
export const PAD_LABELS: ControlLabels = { accel: 'RT', brake: 'LT', steer: 'L-STICK', front: 'X', rear: 'Y', mine: 'B', nitro: 'RB', jump: 'LB', reset: 'BACK' };

export function keyLabels(keys: KeyBindings, player: number): ControlLabels {
  const label = (action: DriveAction): string => bindingLabel(keys, slotAction(player, action));
  return {
    accel: label('accel'),
    brake: label('brake'),
    steer: `${label('steerL')} ${label('steerR')}`,
    front: label('front'),
    rear: label('rear'),
    mine: label('mine'),
    nitro: label('nitro'),
    jump: label('jump'),
    reset: label('reset'),
  };
}

/** The labels of one player, for their game pad if they have one and for their keys otherwise. */
export function controlLabels(settings: { keys: KeyBindings; pads: readonly (number | null)[] }, player: number): ControlLabels {
  return settings.pads[player] != null ? PAD_LABELS : keyLabels(settings.keys, player);
}
