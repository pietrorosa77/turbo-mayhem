import type { PlayerProfile } from './championship';
import { INFINITE_MONEY, MAX_JUMPS, MAX_NITRO, MAX_UPGRADE_LEVEL, MAX_WEAPON_LEVEL, UPGRADE_ORDER, WEAPON_ORDER } from './data';

export type Cheat = 'money' | 'maxed';

/** Secret driver names. Matching ignores capital letters and spaces around the name. */
const CHEAT_NAMES = new Map<string, Cheat>([
  // Unlimited money: everything in the garage is free.
  ['pietro', 'money'],
  // A fully upgraded car: every upgrade at the top level, every weapon (the shield too) owned at the top level,
  // the special wheels, and a boot full of nitro and turbo jumps.
  ['champion', 'maxed'],
]);

export function cheatFor(name: string): Cheat | null {
  return CHEAT_NAMES.get(name.trim().toLowerCase()) ?? null;
}

/**
 * Applies the cheat for the player's name, if there is one. It can be applied again at any time (e.g. when a
 * save is loaded). `fresh` is true for a new championship: only then is the weapon loadout of a maxed car chosen
 * (missiles in front, bombs behind); a loaded save keeps the weapons as the player mounted them.
 */
export function applyCheat(player: PlayerProfile, fresh: boolean): void {
  switch (cheatFor(player.name)) {
    case 'money':
      player.money = Math.max(player.money, INFINITE_MONEY);
      break;
    case 'maxed':
      for (const id of UPGRADE_ORDER) player.upgrades[id] = MAX_UPGRADE_LEVEL;
      for (const id of WEAPON_ORDER) player.weapons[id] = MAX_WEAPON_LEVEL;
      player.wheels = true;
      player.nitro = MAX_NITRO;
      player.jumps = MAX_JUMPS;
      if (fresh) {
        player.front = 'missile';
        player.rear = 'bomb';
      }
      break;
    case null:
      break;
  }
}
