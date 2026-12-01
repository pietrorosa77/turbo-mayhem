/**
 * The career of the person at the keyboard (player 1): what they have done in every race they ran, and the trophies those
 * deeds earn. Pure: the app hands over what each race came to (`addRace`), and `core/storage.ts` keeps the numbers between
 * visits. Nothing here touches a race or a save, so the whole thing can be switched off (`?off=career`) without a trace.
 */

/** The deeds that are counted. */
export interface Tally {
  races: number;
  wins: number;
  podiums: number;
  fastestLaps: number;
  championships: number;
  hardcoreTitles: number;
  kills: number;
  wrecks: number;
  cleanWins: number;
  lastStanding: number;
  ramps: number;
  boosts: number;
  crates: number;
  money: number;
}

export type TallyKey = keyof Tally;

/** Every counter, in the order the career screen shows them, with its name. */
export const TALLY: readonly { key: TallyKey; label: string }[] = [
  { key: 'races', label: 'Races' },
  { key: 'wins', label: 'Wins' },
  { key: 'podiums', label: 'Podiums' },
  { key: 'fastestLaps', label: 'Fastest laps' },
  { key: 'championships', label: 'Championships' },
  { key: 'hardcoreTitles', label: 'Hardcore titles' },
  { key: 'kills', label: 'Cars wrecked' },
  { key: 'wrecks', label: 'Times wrecked' },
  { key: 'cleanWins', label: 'Clean wins' },
  { key: 'lastStanding', label: 'Last car standing' },
  { key: 'ramps', label: 'Ramps taken' },
  { key: 'boosts', label: 'Boost strips' },
  { key: 'crates', label: 'Mystery crates' },
  { key: 'money', label: 'Prize money won' },
];

export interface CareerStats extends Tally {
  /** The trophies earned, by id. They stay earned whatever the numbers say later. */
  unlocked: string[];
}

/** No counter goes past this, whatever is stored or added: a damaged value must not turn the screen into `Infinity`. */
export const COUNT_CAP = 1e12;

export function emptyStats(): CareerStats {
  return { ...Object.fromEntries(TALLY.map((t) => [t.key, 0])), unlocked: [] } as unknown as CareerStats;
}

/** What one race came to, for player 1. */
export interface RaceRecord {
  /** Where player 1 finished, among how many cars. */
  position: number;
  cars: number;
  /** Crossed the line, or won by being the last car on the road: a car that did neither has no place worth counting. */
  placed: boolean;
  /** Won by being the last car on the road (where wrecks stay out). */
  survived: boolean;
  fastestLap: boolean;
  /** Cars wrecked, and how many times player 1 was wrecked. */
  kills: number;
  wrecks: number;
  boosts: number;
  ramps: number;
  crates: number;
  /** What a championship race paid (prize, cash, bonus): nothing for a single race. */
  money: number;
  /** Set when this was the last race of a season: whether player 1 took the title, and whether the season was hardcore. */
  season?: { won: boolean; hardcore: boolean };
}

/** What the career reads of one car's line in the results of a race (a `RaceResultEntry` has all of it). */
export interface ResultLine {
  car: number;
  position: number;
  finished: boolean;
  survived: boolean;
  fastestLap: boolean;
  kills: number;
  wrecks?: number;
  boosts?: number;
  ramps?: number;
  crates?: number;
}

/**
 * What a race came to for player 1, who always drives car 0, from the results of all its cars; null if there is no such car.
 * A line that does not say how often something happened says none.
 */
export function recordFromResults(results: readonly ResultLine[], money: number, season?: RaceRecord['season']): RaceRecord | null {
  const mine = results.find((r) => r.car === 0);
  if (!mine) return null;
  return {
    position: mine.position,
    cars: results.length,
    placed: mine.finished || mine.survived,
    survived: mine.survived,
    fastestLap: mine.fastestLap,
    kills: mine.kills,
    wrecks: mine.wrecks ?? 0,
    boosts: mine.boosts ?? 0,
    ramps: mine.ramps ?? 0,
    crates: mine.crates ?? 0,
    money,
    ...(season ? { season } : {}),
  };
}

/** A race of fewer cars than this has no podium worth the name. */
export const PODIUM_CARS = 4;

/** A trophy: a deed and how many times it takes. */
export interface Trophy {
  id: string;
  name: string;
  text: string;
  /** A symbol for its medal. */
  glyph: string;
  stat: TallyKey;
  need: number;
}

export const TROPHIES: readonly Trophy[] = [
  { id: 'first-flag', name: 'First Flag', text: 'Run your first race.', glyph: '⚑', stat: 'races', need: 1 },
  { id: 'winner', name: 'Winner', text: 'Win a race.', glyph: '★', stat: 'wins', need: 1 },
  { id: 'podium-regular', name: 'Podium Regular', text: `Finish on the podium 10 times, in races of ${PODIUM_CARS} cars or more.`, glyph: '▲', stat: 'podiums', need: 10 },
  { id: 'serial-winner', name: 'Serial Winner', text: 'Win 10 races.', glyph: '★', stat: 'wins', need: 10 },
  { id: 'marathon', name: 'Marathon', text: 'Run 50 races.', glyph: '⚑', stat: 'races', need: 50 },
  { id: 'champion', name: 'Champion', text: 'Win a championship.', glyph: '♛', stat: 'championships', need: 1 },
  { id: 'hardcore-hero', name: 'Hardcore Hero', text: 'Win a hardcore championship.', glyph: '⚔', stat: 'hardcoreTitles', need: 1 },
  { id: 'fast-lapper', name: 'Fastest of Them All', text: 'Set the fastest lap of the race 5 times.', glyph: '✦', stat: 'fastestLaps', need: 5 },
  { id: 'demolition', name: 'Demolition Derby', text: 'Wreck 25 cars.', glyph: '☠', stat: 'kills', need: 25 },
  { id: 'untouchable', name: 'Untouchable', text: 'Win a race without being wrecked once.', glyph: '✚', stat: 'cleanWins', need: 1 },
  { id: 'last-standing', name: 'Last Car Standing', text: 'Win a race where wrecks stay out, as the last car on the road.', glyph: '⚐', stat: 'lastStanding', need: 1 },
  { id: 'daredevil', name: 'Daredevil', text: 'Take 10 ramps.', glyph: '↗', stat: 'ramps', need: 10 },
  { id: 'gambler', name: 'Gambler', text: 'Open 15 mystery crates.', glyph: '?', stat: 'crates', need: 15 },
  { id: 'tycoon', name: 'Tycoon', text: 'Win $100,000 in prize money.', glyph: '$', stat: 'money', need: 100000 },
];

const add = (value: number, by: number): number => Math.min(COUNT_CAP, value + Math.max(0, Math.floor(Number.isFinite(by) ? by : 0)));

/** How far along a trophy is: what the career has, at most what it takes. */
export function trophyProgress(stats: CareerStats, trophy: Trophy): { have: number; need: number } {
  return { have: Math.min(stats[trophy.stat], trophy.need), need: trophy.need };
}

/** The trophies a career has earned, in the order the game lists them. */
export function earnedTrophies(stats: CareerStats): Trophy[] {
  return TROPHIES.filter((t) => stats.unlocked.includes(t.id));
}

/** Gives every trophy whose deed is done and that is not yet earned; returns those. */
export function unlockTrophies(stats: CareerStats): Trophy[] {
  const fresh = TROPHIES.filter((t) => !stats.unlocked.includes(t.id) && stats[t.stat] >= t.need);
  for (const t of fresh) stats.unlocked.push(t.id);
  return fresh;
}

/** Adds one race to a career (in place) and returns the trophies it earned. */
export function addRace(stats: CareerStats, race: RaceRecord): Trophy[] {
  const won = race.placed && race.position === 1;
  stats.races = add(stats.races, 1);
  if (won) stats.wins = add(stats.wins, 1);
  if (race.placed && race.cars >= PODIUM_CARS && race.position <= 3) stats.podiums = add(stats.podiums, 1);
  if (race.fastestLap) stats.fastestLaps = add(stats.fastestLaps, 1);
  stats.kills = add(stats.kills, race.kills);
  stats.wrecks = add(stats.wrecks, race.wrecks);
  if (won && race.wrecks === 0) stats.cleanWins = add(stats.cleanWins, 1);
  if (won && race.survived) stats.lastStanding = add(stats.lastStanding, 1);
  stats.ramps = add(stats.ramps, race.ramps);
  stats.boosts = add(stats.boosts, race.boosts);
  stats.crates = add(stats.crates, race.crates);
  stats.money = add(stats.money, race.money);
  if (race.season?.won) {
    stats.championships = add(stats.championships, 1);
    if (race.season.hardcore) stats.hardcoreTitles = add(stats.hardcoreTitles, 1);
  }
  return unlockTrophies(stats);
}

/**
 * Makes whatever was read from disk into a career: each counter is a whole number from none to the cap, a trophy is only kept
 * if the game knows it, and anything else (a stranger's file, a damaged one, nothing at all) is an empty career.
 */
export function sanitizeStats(value: unknown): CareerStats {
  const stats = emptyStats();
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return stats;
  const saved = value as Record<string, unknown>;
  for (const { key } of TALLY) {
    const n = saved[key];
    stats[key] = typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.min(COUNT_CAP, Math.floor(n)) : 0;
  }
  if (Array.isArray(saved.unlocked)) {
    const known = new Set(TROPHIES.map((t) => t.id));
    stats.unlocked = [...new Set(saved.unlocked.filter((id): id is string => typeof id === 'string' && known.has(id)))];
  }
  return stats;
}
