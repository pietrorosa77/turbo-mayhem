/**
 * The garage: what everything costs and how a car is fitted out. The same rules serve the people at the garage and the
 * computer drivers, who shop here too (see `rivals.ts`), so what a rival can afford is what a player could.
 */
import {
  CAR_SWAP_PRICE,
  JUMP_PRICE,
  MAX_JUMPS,
  MAX_NITRO,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  NITRO_PRICE,
  REPAIR_PRICE_PER_HP,
  REPAIR_STEP,
  UPGRADES,
  WEAPONS,
  WHEELS_PRICE,
  type CarModelId,
  type SlotId,
  type UpgradeId,
  type WeaponId,
} from './data';
import { buildSpec } from './car';
import type { PlayerProfile } from './championship';

/** What a car owns, which is all the shop needs to know about the buyer. */
export type Buyer = PlayerProfile;

/** How much of its full armor the car has, its condition: all of it unless a hardcore season has left it damaged. */
export function conditionOf(player: Pick<PlayerProfile, 'condition'>): number {
  return Math.min(1, Math.max(0, player.condition ?? 1));
}

/**
 * Repairs, in a hardcore season: each puts back a share of the car's full armor (REPAIR_STEP) for what the hit points cost,
 * to the nearest $10. A car with more armor has more to put back, so the same share costs more.
 */
export type RepairOffer = { kind: 'repair'; cost: number; to: number } | { kind: 'sound'; cost: 0 };

export function repairOffer(player: Buyer): RepairOffer {
  const have = conditionOf(player);
  if (have >= 1) return { kind: 'sound', cost: 0 };
  const to = Math.min(1, have + REPAIR_STEP);
  const hitPoints = buildSpec(player.modelId, player.upgrades).maxHp;
  return { kind: 'repair', to, cost: Math.max(10, Math.round(((to - have) * hitPoints * REPAIR_PRICE_PER_HP) / 10) * 10) };
}

export function buyRepair(player: Buyer): boolean {
  const offer = repairOffer(player);
  if (offer.kind === 'sound' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.condition = offer.to;
  return true;
}

/**
 * The dealership: any model of car can be had for a flat fee, and the upgrades, weapons and equipment go across to it, so a
 * change of car is a change of taste and handling and never a step back. Nothing is paid back for the old car. The new car
 * is a new car: a hardcore season's damage stays behind with the old one.
 */
export type CarOffer = { kind: 'swap'; cost: number } | { kind: 'owned'; cost: 0 };

export function carOffer(player: Buyer, id: CarModelId): CarOffer {
  return player.modelId === id ? { kind: 'owned', cost: 0 } : { kind: 'swap', cost: CAR_SWAP_PRICE };
}

export function buyCar(player: Buyer, id: CarModelId): boolean {
  const offer = carOffer(player, id);
  if (offer.kind === 'owned' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.modelId = id;
  if (player.condition !== undefined) player.condition = 1;
  return true;
}

export function upgradeCost(player: Buyer, id: UpgradeId): number | null {
  const level = player.upgrades[id];
  return level >= MAX_UPGRADE_LEVEL ? null : UPGRADES[id].costs[level]!;
}

export function buyUpgrade(player: Buyer, id: UpgradeId): boolean {
  const cost = upgradeCost(player, id);
  if (cost === null || player.money < cost) return false;
  player.money -= cost;
  player.upgrades[id] += 1;
  return true;
}

export type WeaponOffer = { kind: 'buy' | 'upgrade'; cost: number } | { kind: 'max'; cost: 0 };

export function weaponOffer(player: Buyer, id: WeaponId): WeaponOffer {
  const level = player.weapons[id];
  if (level <= 0) return { kind: 'buy', cost: WEAPONS[id].buyPrice };
  if (level >= MAX_WEAPON_LEVEL) return { kind: 'max', cost: 0 };
  return { kind: 'upgrade', cost: WEAPONS[id].upgradePrices[level - 1]! };
}

export function buyOrUpgradeWeapon(player: Buyer, id: WeaponId): boolean {
  const offer = weaponOffer(player, id);
  if (offer.kind === 'max' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.weapons[id] += 1;
  return true;
}

export function canMount(player: Buyer, slot: SlotId, id: WeaponId): boolean {
  return player.weapons[id] > 0 && WEAPONS[id].mounts.includes(slot);
}

export function equipWeapon(player: Buyer, slot: SlotId, id: WeaponId): boolean {
  if (!canMount(player, slot, id)) return false;
  player[slot] = id;
  return true;
}

/** The special wheels are bought once; they are never lost. */
export type WheelsOffer = { kind: 'buy'; cost: number } | { kind: 'owned'; cost: 0 };

export function wheelsOffer(player: Buyer): WheelsOffer {
  return player.wheels ? { kind: 'owned', cost: 0 } : { kind: 'buy', cost: WHEELS_PRICE };
}

export function buyWheels(player: Buyer): boolean {
  const offer = wheelsOffer(player);
  if (offer.kind === 'owned' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.wheels = true;
  return true;
}

/** Nitro is sold one canister at a time, up to what the boot holds. */
export type NitroOffer = { kind: 'buy'; cost: number } | { kind: 'full'; cost: 0 };

export function nitroOffer(player: Buyer): NitroOffer {
  return player.nitro >= MAX_NITRO ? { kind: 'full', cost: 0 } : { kind: 'buy', cost: NITRO_PRICE };
}

export function buyNitro(player: Buyer): boolean {
  const offer = nitroOffer(player);
  if (offer.kind === 'full' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.nitro += 1;
  return true;
}

/** Turbo jumps are sold like nitro: one charge at a time, up to what the boot holds. */
export type JumpOffer = { kind: 'buy'; cost: number } | { kind: 'full'; cost: 0 };

export function jumpOffer(player: Buyer): JumpOffer {
  return player.jumps >= MAX_JUMPS ? { kind: 'full', cost: 0 } : { kind: 'buy', cost: JUMP_PRICE };
}

export function buyJump(player: Buyer): boolean {
  const offer = jumpOffer(player);
  if (offer.kind === 'full' || player.money < offer.cost) return false;
  player.money -= offer.cost;
  player.jumps += 1;
  return true;
}
