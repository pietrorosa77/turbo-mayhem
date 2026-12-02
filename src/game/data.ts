export const FIELD_SIZE = 15;
/** Local players sharing one screen. They take the first places of the field; computer drivers fill the rest. */
export const MAX_PLAYERS = 4;
export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;

/**
 * Where a weapon is mounted. Front and rear are fired by their own keys; `mine` is the drop key (C), which carries
 * mines until the player mounts bombs or an oil slick there instead.
 */
export type SlotId = 'front' | 'rear' | 'mine';
export const SLOT_ORDER: readonly SlotId[] = ['front', 'rear', 'mine'];
/** What each slot is called on screen. */
export const SLOT_NAMES: Readonly<Record<SlotId, string>> = { front: 'FRONT', rear: 'REAR', mine: 'DROP' };
export type WeaponId = 'gun' | 'laser' | 'missile' | 'bomb' | 'mine' | 'flame' | 'oil' | 'plasma' | 'shield';
export type UpgradeId = 'engine' | 'tires' | 'armor';
export type ThemeId = 'meadow' | 'desert' | 'arctic' | 'volcano' | 'city';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type CarModelId =
  | 'cruiser' | 'dart' | 'bruiser' | 'rally' | 'phantom' | 'monster'
  | 'stiletto' | 'fiamma' | 'formula' | 'hotrod' | 'hauler' | 'bubble';

export const MAX_WEAPON_LEVEL = 5;
export const MAX_UPGRADE_LEVEL = 5;

/* ------------------------------------------------------------------ weapons */

export interface WeaponDef {
  id: WeaponId;
  name: string;
  blurb: string;
  mounts: SlotId[];
  buyPrice: number;
  /** Cost to go from level L to L+1, indexed by L-1. */
  upgradePrices: number[];
  baseAmmo: number;
  baseDamage: number;
  baseCooldown: number;
  range: number;
  /** Shown in the garage instead of a damage number, for weapons that do something other than plain damage. */
  effect?: string;
  /** A stream of many small shots: the garage shows how many per second. */
  rapid?: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  gun: {
    id: 'gun',
    name: 'Machine Gun',
    blurb: 'Rapid-fire bullets. Mounts on the front or the rear.',
    mounts: ['front', 'rear'],
    buyPrice: 0,
    upgradePrices: [350, 700, 1200, 1900],
    baseAmmo: 90,
    baseDamage: 2.6,
    baseCooldown: 0.1,
    range: 650,
    rapid: true,
  },
  laser: {
    id: 'laser',
    name: 'Laser',
    blurb: 'Instant beam that never misses what it points at. Front or rear.',
    mounts: ['front', 'rear'],
    buyPrice: 1800,
    upgradePrices: [500, 900, 1500, 2300],
    baseAmmo: 24,
    baseDamage: 10,
    baseCooldown: 0.5,
    range: 720,
  },
  missile: {
    id: 'missile',
    name: 'Missiles',
    blurb: 'Homing rockets with a blast radius. Front only.',
    mounts: ['front'],
    buyPrice: 1500,
    upgradePrices: [500, 900, 1500, 2300],
    baseAmmo: 6,
    baseDamage: 20,
    baseCooldown: 1.0,
    range: 900,
  },
  bomb: {
    id: 'bomb',
    name: 'Bombs',
    blurb: 'Lobbed out of the back, explodes after a short fuse. Rear or drop key.',
    mounts: ['rear', 'mine'],
    buyPrice: 900,
    upgradePrices: [400, 800, 1300, 2000],
    baseAmmo: 5,
    baseDamage: 34,
    baseCooldown: 0.9,
    range: 260,
  },
  mine: {
    id: 'mine',
    name: 'Mines',
    blurb: 'Dropped on the road, explodes when a car drives over it. Drop key only.',
    mounts: ['mine'],
    buyPrice: 0,
    upgradePrices: [300, 600, 1000, 1600],
    baseAmmo: 4,
    baseDamage: 20,
    baseCooldown: 0.45,
    range: 0,
  },
  flame: {
    id: 'flame',
    name: 'Flamethrower',
    blurb: 'A stream of fire that burns whatever is close. Short range. Front or rear.',
    mounts: ['front', 'rear'],
    buyPrice: 1100,
    upgradePrices: [400, 750, 1200, 1800],
    baseAmmo: 100,
    baseDamage: 1.7,
    baseCooldown: 0.055,
    range: 175,
    rapid: true,
  },
  oil: {
    id: 'oil',
    name: 'Oil Slick',
    blurb: 'Leaves a slick on the road behind you that spins out every car driving through it. Rear or drop key.',
    mounts: ['rear', 'mine'],
    buyPrice: 700,
    upgradePrices: [300, 550, 900, 1400],
    baseAmmo: 4,
    baseDamage: 0,
    baseCooldown: 0.9,
    range: 0,
    effect: 'Spins cars out',
  },
  plasma: {
    id: 'plasma',
    name: 'Plasma Cannon',
    blurb: 'One bolt, one wreck: whatever it hits is destroyed. Only a few shots and a long reload. Front or rear.',
    mounts: ['front', 'rear'],
    buyPrice: 4000,
    upgradePrices: [1500, 2400, 3500, 5000],
    baseAmmo: 3,
    baseDamage: 9999,
    baseCooldown: 2.4,
    range: 900,
    effect: 'Destroys on a hit',
  },
  shield: {
    id: 'shield',
    name: 'Magnetic Shield',
    blurb: 'A field that bounces bullets away and stops every weapon for a few seconds, the plasma cannon too. Fits any slot.',
    mounts: ['front', 'rear', 'mine'],
    buyPrice: 3000,
    upgradePrices: [1000, 1600, 2400, 3400],
    baseAmmo: 2,
    baseDamage: 0,
    baseCooldown: 9,
    range: 0,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['gun', 'laser', 'flame', 'missile', 'bomb', 'oil', 'plasma', 'shield', 'mine'];

export interface WeaponStats {
  damage: number;
  maxAmmo: number;
  cooldown: number;
  range: number;
}

export function weaponStats(id: WeaponId, level: number): WeaponStats {
  const def = WEAPONS[id];
  const l = Math.max(1, level) - 1;
  return {
    damage: def.baseDamage * (1 + 0.28 * l),
    maxAmmo: Math.round(def.baseAmmo * (1 + 0.3 * l)),
    cooldown: def.baseCooldown * (1 - 0.05 * l),
    range: def.range,
  };
}

export function weaponsForSlot(slot: SlotId): WeaponId[] {
  return WEAPON_ORDER.filter((id) => WEAPONS[id].mounts.includes(slot));
}

/** Seconds the magnetic shield stays up: four at the first level, five at the last. */
export const SHIELD_TIME = 4;
const SHIELD_TIME_PER_LEVEL = 0.25;
/** How far the shield reaches beyond the body of the car (world units): bullets bounce off this far out. */
export const SHIELD_REACH = 9;

export function shieldDuration(level: number): number {
  return SHIELD_TIME + SHIELD_TIME_PER_LEVEL * (Math.max(1, level) - 1);
}

/** What a weapon does besides damage, for the garage: the same text for every level, except where the level matters. */
export function weaponEffect(id: WeaponId, level: number): string | undefined {
  if (id === 'shield') return `Stops every weapon for ${+shieldDuration(level).toFixed(2)}s`;
  return WEAPONS[id].effect;
}

/* ----------------------------------------------------------------- upgrades */

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  blurb: string;
  /** Cost to go from level L to L+1, indexed by L. */
  costs: number[];
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  engine: {
    id: 'engine',
    name: 'Engine',
    blurb: 'Higher top speed and sharper acceleration.',
    costs: [700, 1200, 2000, 3200, 5000],
  },
  tires: {
    id: 'tires',
    name: 'Tires',
    blurb: 'More grip in corners and less slowdown off the tarmac.',
    costs: [500, 900, 1500, 2400, 3800],
  },
  armor: {
    id: 'armor',
    name: 'Armor',
    blurb: 'More hit points and less damage taken.',
    costs: [500, 900, 1500, 2400, 3800],
  },
};

export const UPGRADE_ORDER: UpgradeId[] = ['engine', 'tires', 'armor'];

/** Gain per upgrade level, shared by the physics and the shop text. */
export const UPGRADE_EFFECTS = {
  // Engines add acceleration more than top speed, so a quick car does not outrun its grip as easily.
  engine: { speed: 0.035, accel: 0.09 },
  tires: { grip: 0.07, steer: 0.03, offroad: 0.06 },
  armor: { hp: 0.18, reduction: 0.035 },
} as const;

export interface UpgradeLevels {
  engine: number;
  tires: number;
  armor: number;
}

/* --------------------------------------------------------------- car models */

export interface CarModel {
  id: CarModelId;
  name: string;
  blurb: string;
  length: number;
  width: number;
  mass: number;
  topSpeed: number;
  accel: number;
  brake: number;
  grip: number;
  steer: number;
  hp: number;
  /** Multiplier on off-road drag (lower is better). */
  offroad: number;
  /** 1-10 bars used by the UI. */
  stats: { speed: number; accel: number; handling: number; armor: number };
}

export const CAR_MODELS: Record<CarModelId, CarModel> = {
  cruiser: {
    id: 'cruiser',
    name: 'Street Cruiser',
    blurb: 'Balanced all-rounder. Easy to drive and forgiving.',
    length: 50, width: 26, mass: 1.0,
    topSpeed: 560, accel: 470, brake: 700, grip: 960, steer: 3.2, hp: 125, offroad: 1.0,
    stats: { speed: 6, accel: 6, handling: 6, armor: 6 },
  },
  dart: {
    id: 'dart',
    name: 'Hot Dart',
    blurb: 'Light and twitchy. Fast and nimble but breaks easily.',
    length: 46, width: 24, mass: 0.8,
    topSpeed: 600, accel: 520, brake: 735, grip: 1040, steer: 3.5, hp: 95, offroad: 1.0,
    stats: { speed: 8, accel: 8, handling: 8, armor: 3 },
  },
  bruiser: {
    id: 'bruiser',
    name: 'Road Bruiser',
    blurb: 'Heavy muscle car. Wins the shoving matches.',
    length: 54, width: 28, mass: 1.35,
    topSpeed: 575, accel: 500, brake: 685, grip: 850, steer: 2.9, hp: 170, offroad: 0.95,
    stats: { speed: 7, accel: 7, handling: 4, armor: 8 },
  },
  rally: {
    id: 'rally',
    name: 'Dirt Rally',
    blurb: 'Superb grip and hardly slowed by rough ground.',
    length: 48, width: 26, mass: 1.0,
    topSpeed: 540, accel: 480, brake: 700, grip: 1070, steer: 3.4, hp: 130, offroad: 0.55,
    stats: { speed: 5, accel: 6, handling: 9, armor: 6 },
  },
  phantom: {
    id: 'phantom',
    name: 'Night Phantom',
    blurb: 'Low-slung supercar with the highest top speed.',
    length: 52, width: 25, mass: 0.9,
    topSpeed: 640, accel: 560, brake: 735, grip: 920, steer: 3.1, hp: 100, offroad: 1.1,
    stats: { speed: 10, accel: 9, handling: 6, armor: 3 },
  },
  monster: {
    id: 'monster',
    name: 'Mega Monster',
    blurb: 'Armoured truck. Slow to launch, very hard to kill.',
    length: 56, width: 32, mass: 1.8,
    topSpeed: 500, accel: 430, brake: 665, grip: 850, steer: 2.7, hp: 210, offroad: 0.5,
    stats: { speed: 4, accel: 4, handling: 4, armor: 10 },
  },
  stiletto: {
    id: 'stiletto',
    name: 'Stiletto',
    blurb: 'Razor-sharp wedge supercar. Brutal launch and brakes, but it breaks like glass.',
    length: 54, width: 27, mass: 0.85,
    topSpeed: 625, accel: 610, brake: 760, grip: 905, steer: 3.2, hp: 92, offroad: 1.15,
    stats: { speed: 9, accel: 10, handling: 6, armor: 2 },
  },
  fiamma: {
    id: 'fiamma',
    name: 'Fiamma GT',
    blurb: 'Elegant Italian-style coupe. Silky handling for a clean line, but a bump hurts.',
    length: 52, width: 26, mass: 0.95,
    topSpeed: 615, accel: 540, brake: 750, grip: 1010, steer: 3.4, hp: 108, offroad: 1.05,
    stats: { speed: 8, accel: 8, handling: 8, armor: 4 },
  },
  formula: {
    id: 'formula',
    name: 'Open Wheeler',
    blurb: 'Exposed wheels and razor reflexes. Grips like glue, but one hit from disaster.',
    length: 50, width: 24, mass: 0.7,
    topSpeed: 630, accel: 570, brake: 780, grip: 1130, steer: 3.7, hp: 72, offroad: 1.3,
    stats: { speed: 9, accel: 9, handling: 10, armor: 1 },
  },
  hotrod: {
    id: 'hotrod',
    name: 'Hot Rod',
    blurb: 'Huge blown engine and not much sense. Wild off the line and loose in the corners.',
    length: 54, width: 28, mass: 1.15,
    topSpeed: 585, accel: 610, brake: 690, grip: 800, steer: 2.9, hp: 118, offroad: 1.0,
    stats: { speed: 7, accel: 10, handling: 3, armor: 5 },
  },
  hauler: {
    id: 'hauler',
    name: 'Trail Hauler',
    blurb: 'Rugged pickup. Shrugs off rough ground and rough drivers.',
    length: 58, width: 30, mass: 1.5,
    topSpeed: 520, accel: 450, brake: 685, grip: 880, steer: 2.9, hp: 178, offroad: 0.6,
    stats: { speed: 5, accel: 5, handling: 5, armor: 8 },
  },
  bubble: {
    id: 'bubble',
    name: 'City Bubble',
    blurb: 'Tiny and quick to turn. A small target, but made of tin.',
    length: 38, width: 24, mass: 0.6,
    topSpeed: 520, accel: 500, brake: 700, grip: 1030, steer: 3.8, hp: 78, offroad: 1.0,
    stats: { speed: 5, accel: 7, handling: 8, armor: 2 },
  },
};

/** The order in the pick-a-car screen. New cars go at the end, so the default picks of the players stay as they were. */
export const CAR_MODEL_ORDER: CarModelId[] = [
  'cruiser', 'dart', 'bruiser', 'rally', 'phantom', 'monster',
  'stiletto', 'fiamma', 'formula', 'hotrod', 'hauler', 'bubble',
];

export const CAR_COLORS = [
  '#e63946', '#1d6fe5', '#f4c20d', '#2bb673', '#ff7f11',
  '#8e44ad', '#00c2d1', '#ff5d8f', '#f1f1f1', '#2d2d34',
  '#9be564', '#118a7e', '#8c2f39', '#c0c0c8', '#b5651d',
];

export const DRIVER_NAMES = [
  'Rusty Rivet', 'Nitro Nina', 'Bolt Bianchi', 'Dusty Doyle', 'Viper Vance', 'Turbo Tess',
  'Gravel Gus', 'Sparky Sam', 'Crash Carter', 'Lola Lightfoot', 'Mad Mike Malone', 'Drift Dora',
  'Blaze Barker', 'Ratchet Rita', 'Skid Sid', 'Hammer Hank', 'Burnout Bea', 'Zed Zoom',
  'Pistons Pete', 'Clutch Clara', 'Gasket Gabe', 'Axle Annie', 'Fuse Frankie', 'Octane Olga',
];

/* ------------------------------------------------------------------- themes */

export type SceneryKind =
  | 'tree' | 'bush' | 'rock' | 'flowers' | 'cactus' | 'pine' | 'ice' | 'lavarock' | 'building' | 'crates';

export interface Theme {
  id: ThemeId;
  name: string;
  ground: string;
  groundSpecks: string[];
  shoulder: string;
  shoulderSpecks: string[];
  road: string;
  roadSpecks: string[];
  edgeLine: string;
  centerLine: string;
  curbA: string;
  curbB: string;
  barrier: 'tires' | 'concrete' | 'fence' | 'snow' | 'rock';
  barrierColors: [string, string];
  roadGrip: number;
  offroadGrip: number;
  offroadDrag: number;
  scenery: SceneryKind[];
  ambient: 'none' | 'snow' | 'dust' | 'embers';
  names: string[];
}

export const THEMES: Record<ThemeId, Theme> = {
  meadow: {
    id: 'meadow',
    name: 'Green Valley',
    ground: '#3f8f3a',
    groundSpecks: ['#357a31', '#4ca145', '#2f6f2c'],
    shoulder: '#8f8760',
    shoulderSpecks: ['#7d764f', '#a39a70', '#6f6847'],
    road: '#464a52',
    roadSpecks: ['#3d4148', '#50555d', '#5a5f67'],
    edgeLine: '#f2f2f2',
    centerLine: '#f6d743',
    curbA: '#d93a3a',
    curbB: '#f2f2f2',
    barrier: 'tires',
    barrierColors: ['#1d1d22', '#e8e8e8'],
    roadGrip: 1.0,
    offroadGrip: 0.62,
    offroadDrag: 0.9,
    scenery: ['tree', 'tree', 'bush', 'flowers', 'rock'],
    ambient: 'none',
    names: ['Green Valley Circuit', 'Sunny Meadows', 'Clover Run', 'Orchard Loop', 'Windmill Sprint', 'Daisy Hill Raceway', 'Farmland Frenzy', 'Brook Bend Speedway'],
  },
  desert: {
    id: 'desert',
    name: 'Dusty Canyon',
    ground: '#d6b177',
    groundSpecks: ['#c9a165', '#e2c08a', '#bd9457'],
    shoulder: '#b58b52',
    shoulderSpecks: ['#a47b45', '#c49b61', '#97703b'],
    road: '#5d564e',
    roadSpecks: ['#534d46', '#686158', '#736b60'],
    edgeLine: '#f4efe4',
    centerLine: '#f0c040',
    curbA: '#c8472f',
    curbB: '#f4efe4',
    barrier: 'fence',
    barrierColors: ['#6b4423', '#caa66a'],
    roadGrip: 0.97,
    offroadGrip: 0.5,
    offroadDrag: 1.3,
    scenery: ['cactus', 'rock', 'rock', 'bush'],
    ambient: 'dust',
    names: ['Dusty Canyon', 'Scorpion Flats', 'Mirage Mile', 'Dune Rush', 'Cactus Creek', 'Sandstorm GP', 'Oasis Loop', 'Mesa Run'],
  },
  arctic: {
    id: 'arctic',
    name: 'Frostbite Valley',
    ground: '#e8f2f8',
    groundSpecks: ['#d8e8f2', '#f6fbff', '#c9dcea'],
    shoulder: '#c4d8e6',
    shoulderSpecks: ['#b3cadb', '#d6e6f1', '#a6bfd2'],
    road: '#586470',
    roadSpecks: ['#4f5b66', '#64717d', '#76828d'],
    edgeLine: '#ffffff',
    centerLine: '#7fd0ff',
    curbA: '#2f7fd6',
    curbB: '#ffffff',
    barrier: 'snow',
    barrierColors: ['#f4fafe', '#9ec3dc'],
    roadGrip: 0.72,
    offroadGrip: 0.5,
    offroadDrag: 0.7,
    scenery: ['pine', 'pine', 'ice', 'rock'],
    ambient: 'snow',
    names: ['Frostbite Circuit', 'Icicle Pass', 'Glacier Run', 'Snowdrift Sprint', 'Polar Loop', 'Blizzard Bend', 'Penguin Pike', 'Whiteout Way'],
  },
  volcano: {
    id: 'volcano',
    name: 'Ember Ridge',
    ground: '#2d1f20',
    groundSpecks: ['#241819', '#3b2829', '#4a2a22'],
    shoulder: '#4d2f27',
    shoulderSpecks: ['#3f251f', '#5d382e', '#6e3f2d'],
    road: '#27272b',
    roadSpecks: ['#202024', '#303035', '#3a3a40'],
    edgeLine: '#ffb347',
    centerLine: '#ff7a2f',
    curbA: '#ff5a1f',
    curbB: '#2a2a2a',
    barrier: 'rock',
    barrierColors: ['#1b1416', '#ff6a2a'],
    roadGrip: 0.95,
    offroadGrip: 0.6,
    offroadDrag: 1.0,
    scenery: ['lavarock', 'lavarock', 'rock'],
    ambient: 'embers',
    names: ['Magma Run', 'Ember Ridge', 'Ash Valley', 'Inferno Loop', 'Obsidian Pass', 'Cinder Circuit', 'Lava Lane', 'Caldera Cup'],
  },
  city: {
    id: 'city',
    name: 'Neon City',
    ground: '#666b75',
    groundSpecks: ['#5d626b', '#70757f', '#555a63'],
    shoulder: '#8a8f99',
    shoulderSpecks: ['#7d828c', '#979ca6', '#72777f'],
    road: '#383b42',
    roadSpecks: ['#31343a', '#40434b', '#4a4d55'],
    edgeLine: '#f4f4f4',
    centerLine: '#ffd23f',
    curbA: '#e0e0e0',
    curbB: '#e23b3b',
    barrier: 'concrete',
    barrierColors: ['#b8bcc4', '#e23b3b'],
    roadGrip: 1.0,
    offroadGrip: 0.7,
    offroadDrag: 0.8,
    scenery: ['building', 'building', 'crates', 'tree'],
    ambient: 'none',
    names: ['Downtown Dash', 'Neon Boulevard', 'Harbor Rush', 'Skyline Circuit', 'Midnight Mile', 'Rooftop Loop', 'Subway Sprint', 'Chrome Avenue'],
  },
};

export const THEME_ORDER: ThemeId[] = ['meadow', 'desert', 'arctic', 'volcano', 'city'];

/* ------------------------------------------------------------------ economy */

export const PRIZE_BASE = [5000, 3800, 3000, 2400, 2000, 1700, 1450, 1250, 1050, 900, 750, 620, 500, 400, 300];
export const POINTS_TABLE = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
export const KILL_BOUNTY = 150;
export const FASTEST_LAP_BONUS = 300;
export const START_MONEY = 1500;
/** The dealer's fee for swapping your car for another model: the same for every car, and the upgrades, weapons and equipment go across to the new one. */
export const CAR_SWAP_PRICE = 1500;
/**
 * Hardcore damage (a championship option): the car's condition (how much of its full armor it has) lasts from race to race and
 * repairs cost money. A hit point costs this much to put back, a repair puts back this share of the full armor, and whatever
 * the damage the mechanics get the car going again with at least MIN_CONDITION of it, even when there is no money to pay them.
 */
export const REPAIR_PRICE_PER_HP = 6;
export const REPAIR_STEP = 0.25;
export const MIN_CONDITION = 0.25;
/** Seconds the all-terrain tires power-up lasts: for that long the ground slows a car down nowhere. */
export const ALL_TERRAIN_TIME = 12;
/** A car on a patch of ice keeps this share of the grip of the road, whatever tires it has: steering and braking hardly bite. (Mud needs no number: it works as rough ground does.) */
export const ICE_GRIP = 0.38;

/* ---------------------------------------------------------------- equipment */

/** Wheels that grip everywhere for good, like the tire power-up that never runs out: by far the dearest thing in the garage. */
export const WHEELS_PRICE = 20000;
/** One canister of nitro, and how many a car can carry. Whatever is left after a race is kept for the next. */
export const NITRO_PRICE = 500;
export const MAX_NITRO = 10;
/** A canister burns for this many seconds, pushing this many times harder and letting the car go this many times faster. */
export const NITRO_TIME = 3;
export const NITRO_ACCEL = 3;
export const NITRO_SPEED = 1.5;
/** The last part of a burn dies away instead of cutting off. */
export const NITRO_FADE = 0.7;
/** A turbo jump: the car leaps off the ground, over rivals, mines and corners. What a charge costs, and how many a car holds. */
export const JUMP_PRICE = 700;
export const MAX_JUMPS = 5;
/** Seconds in the air. The car flies on the way it was going, so a jump is as long as its speed times this. */
export const JUMP_TIME = 0.9;
/** The turbo kick at take-off: the car leaves this much faster, and never slower than JUMP_MIN_SPEED (units per second). */
export const JUMP_BOOST = 1.08;
export const JUMP_MIN_SPEED = 330;
/** The special equipment as the garage names it. */
export const EQUIPMENT = {
  wheels: { name: 'All-Terrain Wheels', blurb: 'Grass, sand and mud grip like tarmac, for good: leaving the track never slows you down.' },
  nitro: { name: 'Nitro', blurb: `A massive push for ${NITRO_TIME} seconds. A canister each, ${MAX_NITRO} at most.` },
  jump: { name: 'Turbo Jump', blurb: `A turbo leap of ${JUMP_TIME} seconds over rivals, mines and corners. A charge each, ${MAX_JUMPS} at most.` },
} as const;
/** What the "pietro" cheat gives. Any balance at or above INFINITE_MONEY_SHOWN is displayed as infinity. */
export const INFINITE_MONEY = 1e15;
export const INFINITE_MONEY_SHOWN = 1e12;
export const isInfiniteMoney = (amount: number): boolean => amount >= INFINITE_MONEY_SHOWN;

export function prizeFor(position: number, round: number): number {
  const base = PRIZE_BASE[position - 1] ?? 0;
  return Math.round((base * (1 + 0.12 * round)) / 10) * 10;
}

export function pointsFor(position: number): number {
  return POINTS_TABLE[position - 1] ?? 0;
}

/* --------------------------------------------------------------- difficulty */

export interface DifficultyDef {
  id: Difficulty;
  name: string;
  blurb: string;
  /** Multiplier on AI speed and cornering commitment. */
  aiSpeed: number;
  /** How much of the money a computer driver wins (prizes, cash, bounties) it gets to spend in the garage. */
  aiBudget: number;
  /** The cash a computer driver starts a season with. */
  aiStart: number;
  /** Max rubber-banding speed adjustment (fraction). */
  catchUp: number;
  aggression: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  easy: {
    id: 'easy', name: 'Rookie', blurb: 'Relaxed opponents. A good place to learn the tracks.',
    aiSpeed: 0.92, aiBudget: 0.55, aiStart: 0, catchUp: 0.02, aggression: 0.55,
  },
  normal: {
    id: 'normal', name: 'Pro', blurb: 'Competitive opponents that fight back.',
    aiSpeed: 0.97, aiBudget: 1.0, aiStart: 600, catchUp: 0.04, aggression: 0.8,
  },
  hard: {
    id: 'hard', name: 'Legend', blurb: 'Ruthless opponents that upgrade fast.',
    aiSpeed: 1.0, aiBudget: 1.6, aiStart: START_MONEY, catchUp: 0.05, aggression: 1.0,
  },
};

export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'normal', 'hard'];

export const SEASON_LENGTHS = [4, 6, 8, 10];

/**
 * How wide the road is. The usual one is narrow for a car this fast (even a careful keyboard driver spends a good part of every
 * lap on the grass), so a wider one is an option: more room either side of the line, and gentler corners. The factor is what the
 * width of the road is multiplied by (see `TrackOptions.width` in `trackgen.ts`); the barriers, the pads and the crates follow.
 */
export type TrackWidth = 'normal' | 'wide' | 'extra';
export const TRACK_WIDTH_ORDER: TrackWidth[] = ['normal', 'wide', 'extra'];

export const TRACK_WIDTHS: Record<TrackWidth, { name: string; factor: number; blurb: string }> = {
  normal: { name: 'NORMAL', factor: 1, blurb: 'the road as it always was' },
  wide: { name: 'WIDE', factor: 1.4, blurb: 'more room to make a mistake' },
  extra: { name: 'EXTRA WIDE', factor: 1.8, blurb: 'a lot more room: the easiest to drive' },
};

export const isTrackWidth = (value: unknown): value is TrackWidth => typeof value === 'string' && Object.prototype.hasOwnProperty.call(TRACK_WIDTHS, value);
