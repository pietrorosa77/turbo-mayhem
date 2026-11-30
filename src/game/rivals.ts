/**
 * The garage of the computer drivers. A rival earns prize money from the races it really finished in (the season keeps
 * every car's result, see `RaceSummary`) and spends it in the same garage the players use, at the same prices, so a
 * rival that keeps finishing near the front soon has the nitro, the shield and the turbo jumps a player would buy with
 * that money. Nothing about a rival's garage is saved: it is worked out again, the same way every time, from the record
 * of the season, so a saved game picks up exactly where it was.
 */
import { clamp } from '../core/math';
import { Rng, hashInts } from '../core/rng';
import { mapWeaponLevels } from './car';
import type { Championship, DriverProfile, PlayerProfile } from './championship';
import { DIFFICULTIES, FIELD_SIZE, MAX_JUMPS, MAX_NITRO, prizeFor, weaponsForSlot, type SlotId, type UpgradeId, type WeaponId } from './data';
import { buyJump, buyNitro, buyOrUpgradeWeapon, buyUpgrade, buyWheels, jumpOffer, nitroOffer, upgradeCost, weaponOffer, wheelsOffer } from './shop';

/** How a rival likes to spend: on speed, on firepower, or on staying alive. */
export type Build = 'racer' | 'brawler' | 'defender';

/** What one purchase is, in the order a rival wants things. `from` is the first round it will think of buying it. */
type Wish =
  | { kind: 'upgrade'; id: UpgradeId; level: number; from: number }
  | { kind: 'weapon'; id: WeaponId; level: number; from: number }
  | { kind: 'nitro'; count: number; from: number }
  | { kind: 'jump'; count: number; from: number }
  | { kind: 'wheels'; from: number };

const up = (id: UpgradeId, level: number): Wish => ({ kind: 'upgrade', id, level, from: 0 });
const gun = (level: number): Wish => ({ kind: 'weapon', id: 'gun', level, from: 0 });
const arm = (id: WeaponId, level: number, from = 0): Wish => ({ kind: 'weapon', id, level, from });
/** Nobody has nitro in the first race, the turbo jumps and the shield come a little later still, and the wheels last of all. */
const nitro = (count: number): Wish => ({ kind: 'nitro', count, from: 1 });
const jump = (count: number): Wish => ({ kind: 'jump', count, from: 2 });
const shield = (level: number): Wish => arm('shield', level, 2);
const wheels = (): Wish => ({ kind: 'wheels', from: 3 });

/** Everything a rival of that build wants, in the order it wants it: it buys down the list as the money comes in. */
const WISHES: Record<Build, readonly Wish[]> = {
  racer: [
    up('engine', 1), up('tires', 1), nitro(2), gun(2), up('engine', 2), up('tires', 2), jump(1), up('armor', 1),
    arm('laser', 1), nitro(4), up('engine', 3), gun(3), up('tires', 3), jump(2), up('armor', 2), arm('bomb', 1),
    shield(1), nitro(6), up('engine', 4), up('tires', 4), arm('laser', 2), jump(3), up('armor', 3), arm('missile', 1),
    nitro(8), up('engine', 5), up('tires', 5), gun(4), up('armor', 4), wheels(), arm('laser', 3), jump(5), nitro(10), up('armor', 5),
  ],
  brawler: [
    up('engine', 1), gun(2), up('armor', 1), up('tires', 1), arm('bomb', 1), nitro(1), arm('laser', 1), up('engine', 2),
    gun(3), up('armor', 2), arm('missile', 1), nitro(3), up('tires', 2), arm('flame', 1), up('engine', 3), arm('laser', 2),
    arm('missile', 2), up('armor', 3), jump(1), shield(1), nitro(5), up('tires', 3), arm('flame', 2), up('engine', 4),
    arm('bomb', 2), jump(2), up('armor', 4), nitro(7), up('tires', 4), gun(4), wheels(), up('engine', 5), jump(4), nitro(10), up('armor', 5),
  ],
  defender: [
    up('armor', 1), up('engine', 1), up('tires', 1), arm('oil', 1), nitro(2), up('armor', 2), arm('bomb', 1), up('engine', 2),
    shield(1), up('tires', 2), up('armor', 3), jump(1), nitro(4), gun(2), up('engine', 3), arm('laser', 1),
    up('armor', 4), jump(2), arm('oil', 2), shield(2), nitro(6), up('tires', 3), up('engine', 4), up('armor', 5),
    gun(3), jump(3), nitro(8), wheels(), up('tires', 4), up('engine', 5), arm('bomb', 2), jump(5), nitro(10), up('tires', 5),
  ],
};

/** The plasma cannon kills in one hit: a few of the hardest drivers buy one (once they can pay for it), late in a season. */
const PLASMA_FIRST_ROUND = 4;
const PLASMA_SHARE = 0.16;
/** No more than this share of its money goes on nitro and turbo jumps in one visit to the garage. */
const CONSUMABLE_SHARE = 0.35;

/** How much a rival of each build likes each weapon, for choosing what to mount among the ones it owns. */
const FRONT_TASTE: Record<Build, Partial<Record<WeaponId, number>>> = {
  racer: { gun: 3, laser: 3, missile: 1, flame: 1, plasma: 8 },
  brawler: { gun: 1, laser: 2, missile: 3, flame: 3, plasma: 8 },
  defender: { gun: 2, laser: 2, missile: 2, flame: 1, plasma: 8 },
};
const REAR_TASTE: Record<Build, Partial<Record<WeaponId, number>>> = {
  racer: { gun: 3, bomb: 2, oil: 1, laser: 1, flame: 1, plasma: 8 },
  brawler: { gun: 1, bomb: 2, oil: 1, laser: 2, flame: 2, plasma: 8 },
  defender: { gun: 1, bomb: 3, oil: 3, laser: 1, flame: 1, plasma: 8 },
};

/** What the races of a season pay a driver of the middle of the field, before a round's raise, and what the computer assumes when it has no record. */
const TYPICAL_PRIZE = 1700;
const TYPICAL_PICKUPS = 500;

/** Roughly how many of its nitro canisters and turbo jumps a rival burns in a race it has no record of. */
const NITRO_PER_RACE = { min: 1, max: 3 };
const JUMPS_PER_RACE = { min: 0, max: 1 };

/** The way a rival likes to spend. Pushy drivers fight, careful ones race, and the others go whichever way their luck runs. */
export function buildOf(champ: Championship, driver: DriverProfile): Build {
  const roll = new Rng(hashInts(champ.seed, driver.slot, 0xb17d)).next() * 0.7 + (driver.aggression - 0.3) * 0.43;
  return roll < 0.33 ? 'racer' : roll < 0.66 ? 'defender' : 'brawler';
}

/** Whether this rival is one of the few that go for the plasma cannon: only on the hardest setting. */
export function wantsPlasma(champ: Championship, driver: DriverProfile): boolean {
  return champ.difficulty === 'hard' && new Rng(hashInts(champ.seed, driver.slot, 0x91a)).chance(PLASMA_SHARE);
}

function wishesOf(champ: Championship, driver: DriverProfile, build: Build, specials: boolean): readonly Wish[] {
  let list: Wish[] = [...WISHES[build]];
  if (wantsPlasma(champ, driver)) {
    // Right after its first missile, or the first thing that is not a gun, whichever build it is.
    const at = list.findIndex((w) => w.kind === 'weapon' && (w.id === 'missile' || w.id === 'laser'));
    list.splice(at < 0 ? list.length : at + 1, 0, arm('plasma', 1, PLASMA_FIRST_ROUND));
  }
  // A practice session is for trying weapons on the computer cars: they carry none of the special equipment.
  if (!specials) list = list.filter((w) => w.kind !== 'nitro' && w.kind !== 'jump' && w.kind !== 'wheels' && !(w.kind === 'weapon' && w.id === 'shield'));
  return list;
}

/** The price of the next step towards a wish, or null once the wish is met (or there is nothing more to buy for it). */
function nextCost(g: PlayerProfile, wish: Wish): number | null {
  switch (wish.kind) {
    case 'upgrade':
      return g.upgrades[wish.id] >= wish.level ? null : upgradeCost(g, wish.id);
    case 'weapon': {
      if (g.weapons[wish.id] >= wish.level) return null;
      const offer = weaponOffer(g, wish.id);
      return offer.kind === 'max' ? null : offer.cost;
    }
    case 'nitro': {
      const offer = nitroOffer(g);
      return g.nitro >= wish.count || offer.kind === 'full' ? null : offer.cost;
    }
    case 'jump': {
      const offer = jumpOffer(g);
      return g.jumps >= wish.count || offer.kind === 'full' ? null : offer.cost;
    }
    case 'wheels': {
      const offer = wheelsOffer(g);
      return offer.kind === 'owned' ? null : offer.cost;
    }
  }
}

function buy(g: PlayerProfile, wish: Wish): void {
  switch (wish.kind) {
    case 'upgrade':
      buyUpgrade(g, wish.id);
      break;
    case 'weapon':
      buyOrUpgradeWeapon(g, wish.id);
      break;
    case 'nitro':
      buyNitro(g);
      break;
    case 'jump':
      buyJump(g);
      break;
    case 'wheels':
      buyWheels(g);
      break;
  }
}

/**
 * Goes down the list buying what the money allows. A rival that is short of cash for something it could have after the
 * next race waits for it (and buys nothing else meanwhile); something further away it gives up on for now and goes on to
 * the next thing, so the wheels never hold up the engine. Nitro and turbo jumps get used up and have to be bought again,
 * so no more than a share of what the rival has goes on them in one visit: the engine keeps getting its turn.
 */
function shop(g: PlayerProfile, wishes: readonly Wish[], round: number, nextIncome: number): void {
  const allowance = g.money * CONSUMABLE_SHARE;
  let spent = 0;
  for (const wish of wishes) {
    if (wish.from > round) continue;
    const consumable = wish.kind === 'nitro' || wish.kind === 'jump';
    for (;;) {
      const cost = nextCost(g, wish);
      if (cost === null || (consumable && spent + cost > allowance)) break;
      if (g.money >= cost) {
        buy(g, wish);
        if (consumable) spent += cost;
        continue;
      }
      if (cost <= g.money + nextIncome) return;
      break;
    }
  }
}

/** What a driver in the middle of the field takes home from a race, as a rough guide to how much there is to save up for. */
function typicalIncome(round: number, budget: number): number {
  return (TYPICAL_PRIZE * (1 + 0.12 * round) + TYPICAL_PICKUPS) * budget;
}

interface RaceRecord {
  earned: number;
  /** What was left of its nitro and its turbo jumps after the race, when the season says. */
  nitro: number | null;
  jumps: number | null;
}

/** What the season recorded of the rival in a race; null for a race that was not run, or a save that kept no such record. */
function recorded(champ: Championship, driver: DriverProfile, round: number): RaceRecord | null {
  const race = champ.history.find((h) => h.round === round);
  const result = race?.positions.find((p) => p.car === driver.slot);
  if (!result) return null;
  return {
    earned: result.earned ?? prizeFor(result.position, round),
    nitro: result.nitro ?? null,
    jumps: result.jumps ?? null,
  };
}

/** Where a rival would usually finish, by its skill among the computer drivers, with a bad day or a good one now and then. */
function guessedPlace(champ: Championship, driver: DriverProfile, round: number): number {
  const rank = champ.drivers.filter((d) => d.skill > driver.skill).length;
  const spread = Math.max(1, champ.drivers.length - 1);
  // The people playing take a few places of the field themselves, so even the best computer driver does not always win.
  const usual = 1 + (rank / spread) * (FIELD_SIZE - 3);
  const luck = new Rng(hashInts(champ.seed, driver.slot, round, 0x5e1)).normal() * 2.6;
  return clamp(Math.round(usual + luck), 1, FIELD_SIZE);
}

/** The record of a race that has no record: what the rival would have won, by where it would have finished. */
function imagined(champ: Championship, driver: DriverProfile, round: number, g: PlayerProfile): RaceRecord {
  const rng = new Rng(hashInts(champ.seed, driver.slot, round, 0x6b2));
  return {
    earned: prizeFor(guessedPlace(champ, driver, round), round) + TYPICAL_PICKUPS * rng.range(0.4, 1.6),
    nitro: Math.max(0, g.nitro - rng.int(NITRO_PER_RACE.min, NITRO_PER_RACE.max)),
    jumps: Math.max(0, g.jumps - rng.int(JUMPS_PER_RACE.min, JUMPS_PER_RACE.max)),
  };
}

function choose(rng: Rng, options: readonly WeaponId[], taste: Partial<Record<WeaponId, number>>, fallback: WeaponId): WeaponId {
  const weights = options.map((id) => taste[id] ?? 0);
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return fallback;
  let roll = rng.next() * total;
  for (let i = 0; i < options.length; i++) {
    roll -= weights[i]!;
    if (roll < 0) return options[i]!;
  }
  return fallback;
}

/** Puts the weapons it owns on the car: a different front and rear one from race to race, as the old rivals did, and never a plasma cannon on both. */
function mountWeapons(g: PlayerProfile, rng: Rng, build: Build): void {
  const owned = (slot: SlotId): WeaponId[] => weaponsForSlot(slot).filter((id) => g.weapons[id] > 0);
  g.front = choose(rng, owned('front'), FRONT_TASTE[build], 'gun');
  g.rear = choose(rng, owned('rear').filter((id) => id !== 'plasma' || g.front !== 'plasma'), REAR_TASTE[build], 'gun');
  // The shield takes the place of the mines: fired by the drop key, it leaves both of the guns.
  g.mine = g.weapons.shield > 0 ? 'shield' : 'mine';
}

/**
 * The garage of a computer driver at the start of `round` (0 is the first race): what it has bought with what it earned.
 * The rounds before are replayed from the season's record (where it finished, what it collected, what it burned);
 * for a round with no record (a single race stands for a few rounds of a season) it is worked out from the driver's skill.
 * `specials` is false for practice, where the targets carry no nitro, turbo jumps, shield or special wheels.
 */
export function rivalGarage(champ: Championship, driver: DriverProfile, round: number, specials = true): PlayerProfile {
  const diff = DIFFICULTIES[champ.difficulty];
  const build = buildOf(champ, driver);
  const wishes = wishesOf(champ, driver, build, specials);
  const garage: PlayerProfile = {
    name: driver.name,
    modelId: driver.modelId,
    color: driver.color,
    money: diff.aiStart,
    earnings: 0,
    upgrades: { engine: 0, tires: 0, armor: 0 },
    weapons: mapWeaponLevels((id) => (id === 'gun' || id === 'mine' ? 1 : 0)),
    front: 'gun',
    rear: 'gun',
    mine: 'mine',
    wheels: false,
    nitro: 0,
    jumps: 0,
  };
  let income = typicalIncome(0, diff.aiBudget);
  for (let q = 0; q < round; q++) {
    shop(garage, wishes, q, income);
    const record = recorded(champ, driver, q) ?? imagined(champ, driver, q, garage);
    income = record.earned * diff.aiBudget;
    garage.money += income;
    garage.earnings += income;
    // What was not burned stays in the boot; a record that does not say counts as burned.
    garage.nitro = clamp(Math.floor(record.nitro ?? 0), 0, Math.min(garage.nitro, MAX_NITRO));
    garage.jumps = clamp(Math.floor(record.jumps ?? 0), 0, Math.min(garage.jumps, MAX_JUMPS));
  }
  shop(garage, wishes, round, income);
  mountWeapons(garage, new Rng(hashInts(champ.seed, driver.slot, round, 0x3a7)), build);
  return garage;
}
