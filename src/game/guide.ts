/**
 * The guide to what lies on a track: what each thing is called and what it does, as the game shows it in ON THE TRACK. The
 * numbers in the texts are the game's own (they are read from the constants the rules use), so the guide cannot go out of
 * date. The pictures are in `src/render/guideArt.ts`.
 */
import type { FeatureId, Features } from '../core/features';
import { ALL_TERRAIN_TIME, CAR_MODELS, CAR_MODEL_ORDER, ICE_GRIP, JUMP_TIME, SHIELD_TIME } from './data';
import { BOOST_TIME, type PadKind } from './pads';
import {
  AMMO_CRATE_SHARE,
  CASH_CRATES,
  MYSTERY_CASH,
  MYSTERY_REPAIR_SHARE,
  MYSTERY_RESPAWN,
  MYSTERY_TURBO_TIME,
  PICKUP_RESPAWN,
  PLASMA_WRECK_TIME,
  REPAIR_CRATE_SHARE,
  TIRES_RESPAWN,
  WRECK_TIME,
  type PickupKind,
} from './race';
import { BOMB_FUSE, MINE_ARM, MINE_LIFE, MINE_OWNER_SAFE, OIL_IMMUNITY, OIL_LIFE } from './weapons';

export type GuideId =
  | 'cash' | 'ammo' | 'repair' | 'tires' | 'mystery'
  | 'boost' | 'ramp' | 'mud' | 'ice'
  | 'mine' | 'oil' | 'bomb' | 'wreck'
  | 'line' | 'rough' | 'barrier';

export interface GuideEntry {
  id: GuideId;
  name: string;
  text: string;
}

export interface GuideGroup {
  title: string;
  intro: string;
  entries: GuideEntry[];
}

/** The entry of every kind of pickup and of pad. A new kind will not compile until the guide has a place for it. */
export const GUIDE_OF_PICKUP: Readonly<Record<PickupKind, GuideId>> = { cash: 'cash', ammo: 'ammo', repair: 'repair', tires: 'tires', mystery: 'mystery' };
export const GUIDE_OF_PAD: Readonly<Record<PadKind, GuideId>> = { boost: 'boost', ramp: 'ramp', mud: 'mud', ice: 'ice' };

/** A number as it reads in a sentence: no stray decimals. */
const num = (v: number): string => String(Math.round(v * 100) / 100);
const percent = (share: number): string => `${Math.round(share * 100)}%`;
const money = (v: number): string => `$${v}`;

function sentenceList(items: string[], word: 'and' | 'or' = 'and'): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;
}

/** The cars that are hardly slowed down by rough ground, by name. */
function roughRiders(): string {
  return sentenceList(CAR_MODEL_ORDER.filter((id) => CAR_MODELS[id].offroad <= 0.6).map((id) => CAR_MODELS[id].name));
}

export const TRACK_GUIDE: readonly GuideGroup[] = [
  {
    title: 'PICK-UPS',
    intro: 'Drive through one to take it. They lie along every track, one to three side by side, and come back after a while. The computer drivers take them too.',
    entries: [
      {
        id: 'cash',
        name: 'Cash crate',
        text: `Money for your winnings: ${sentenceList([...CASH_CRATES].sort((a, b) => a - b).map(money), 'or')} a crate, paid out when the race is over. Back ${num(PICKUP_RESPAWN)} seconds after somebody takes it.`,
      },
      {
        id: 'ammo',
        name: 'Ammo crate',
        text: `Refills ${percent(AMMO_CRATE_SHARE)} of every magazine you carry: front, rear and drop. Back after ${num(PICKUP_RESPAWN)} seconds.`,
      },
      {
        id: 'repair',
        name: 'Repair',
        text: `Gives back ${percent(REPAIR_CRATE_SHARE)} of your armor, never more than a full bar. Back after ${num(PICKUP_RESPAWN)} seconds.`,
      },
      {
        id: 'tires',
        name: 'All-terrain tires',
        text: `For ${num(ALL_TERRAIN_TIME)} seconds grass, sand, snow and ash slow you down no more than tarmac, and a violet ring turns round the car. A wreck takes them off, and they are slow to come back (${num(TIRES_RESPAWN)} seconds). The all-terrain wheels from the garage do the same for good.`,
      },
      {
        id: 'mystery',
        name: 'Mystery crate',
        text: `A pink crate with a question mark, on its own. What is in it is drawn when you open it, and used on the spot: a free turbo (${num(MYSTERY_TURBO_TIME)} seconds of nitro), a magnetic shield (${num(SHIELD_TIME)} seconds), ${percent(MYSTERY_REPAIR_SHARE)} of your armor back, every magazine full, or ${sentenceList([...MYSTERY_CASH].sort((a, b) => a - b).map(money), 'or')} for your winnings. Back after ${num(MYSTERY_RESPAWN)} seconds.`,
      },
    ],
  },
  {
    title: 'PADS ON THE ROAD',
    intro: 'Painted on the straights, the same for everybody, the computer drivers too. Drive along the arrows: backing over a pad, crawling or crossing it sideways does nothing.',
    entries: [
      {
        id: 'boost',
        name: 'Boost strip',
        text: `Drive along it and the nitro burns for ${num(BOOST_TIME)} seconds, free: no canister is used. The brakes still work, so brake in good time for the corner that follows. You find them near the start of a straight.`,
      },
      {
        id: 'ramp',
        name: 'Ramp',
        text: `Drive onto it and you take off, as with a turbo jump that costs no charge: ${num(JUMP_TIME)} seconds in the air, along the road, over cars, mines and oil. You cannot steer or brake until you land. Often off to one side, so you can choose to miss it.`,
      },
    ],
  },
  {
    title: 'PATCHES ON THE ROAD',
    intro: 'Wet and slippery ground on one half of a straight, so there is always a clean way past. It works on every car that drives onto it, whichever way and however fast, the computer drivers too (they do not steer round it). A car in the air flies over it.',
    entries: [
      {
        id: 'mud',
        name: 'Mud',
        text: `Rough ground laid on the road: it slows you down and takes your grip away, as the grass beside the track does. Better tires help, the ${roughRiders()} hardly mind it, and all-terrain tires or wheels cancel it.`,
      },
      {
        id: 'ice',
        name: 'Ice',
        text: `A pale, glossy sheet. Your grip drops to ${percent(ICE_GRIP)} of the road's, so steering and braking hardly work for as long as you are on it: hold the wheel straight, or steer round it. Nothing cancels it, not even all-terrain tires or wheels. Most common on arctic tracks.`,
      },
    ],
  },
  {
    title: 'LEFT BEHIND BY THE CARS',
    intro: 'Dropped, thrown or left by the cars, yours included. A turbo jump flies over every one of them. A magnetic shield also keeps you safe from the mines, the bombs and the oil.',
    entries: [
      {
        id: 'mine',
        name: 'Mine',
        text: `Dropped with the drop key. It arms after ${num(MINE_ARM)} seconds (the car that dropped it stays safe for ${num(MINE_OWNER_SAFE)} seconds), then goes off under the first car that drives over it: damage and a spin-out. It lies there for ${num(MINE_LIFE)} seconds.`,
      },
      {
        id: 'oil',
        name: 'Oil slick',
        text: `A black puddle that stays ${num(OIL_LIFE)} seconds. Every car that drives through it spins out once, without damage, and cannot be spun by oil again for ${num(OIL_IMMUNITY)} seconds. The computer drivers steer round it.`,
      },
      {
        id: 'bomb',
        name: 'Bomb',
        text: `Thrown out behind a car: a black ball with a blinking red light. It goes off after ${num(BOMB_FUSE)} seconds, or sooner if a car comes close. The blast is wide, spins cars out and pushes them away, so keep clear.`,
      },
      {
        id: 'wreck',
        name: 'Burning wreck',
        text: `A car that has blown up lies burning where it stopped, and it is solid: steer round it, or jump it. After ${num(WRECK_TIME)} seconds (${num(PLASMA_WRECK_TIME)} after a plasma hit) it is put back on the road. In a race where wrecks stay out it is never put back.`,
      },
    ],
  },
  {
    title: 'THE TRACK',
    intro: 'What the road is made of.',
    entries: [
      {
        id: 'line',
        name: 'Start / finish line',
        text: 'The chequered line. Every time you cross it you complete a lap, and the first car over it on the last lap wins.',
      },
      {
        id: 'rough',
        name: 'Rough ground',
        text: `The grass, sand, snow or ash beside the tarmac. It slows you down and takes your grip away. Better tires help, the ${roughRiders()} hardly mind it, and all-terrain tires or wheels cancel it.`,
      },
      {
        id: 'barrier',
        name: 'Barrier',
        text: 'The wall of tires, fence, snow, concrete or rock at the edge of the track. Brushing it only slows you down; a hard hit costs armor. A turbo jump can fly over it, but a car that lands beyond it is pushed back onto the road.',
      },
    ],
  },
];

/** Every entry, in the order the guide shows them. */
export const GUIDE_ENTRIES: readonly GuideEntry[] = TRACK_GUIDE.flatMap((group) => group.entries);

/** The entries that belong to a feature that can be switched off (`?off=` in the address): the guide leaves out what is not in the game. */
export const GUIDE_FEATURE: Readonly<Partial<Record<GuideId, FeatureId>>> = { mystery: 'mystery', mud: 'hazards', ice: 'hazards' };

/** The guide as it is with these features on or off: no entry for a thing that will not be on the road, and no group left empty. */
export function trackGuide(features: Features): GuideGroup[] {
  const shown = (entry: GuideEntry): boolean => {
    const feature = GUIDE_FEATURE[entry.id];
    return feature === undefined || features[feature];
  };
  return TRACK_GUIDE.map((group) => ({ ...group, entries: group.entries.filter(shown) })).filter((group) => group.entries.length > 0);
}

export function guideEntry(id: GuideId): GuideEntry {
  const entry = GUIDE_ENTRIES.find((e) => e.id === id);
  if (!entry) throw new Error(`No guide entry for ${id}`);
  return entry;
}
