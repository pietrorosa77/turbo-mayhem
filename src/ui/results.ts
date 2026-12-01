import type { Action } from '../core/input';
import type { Trophy } from '../game/career';
import { championshipOver, driverInfo, standings, type RaceOutcome } from '../game/championship';
import { CAR_MODELS, pointsFor } from '../game/data';
import { isDeathRace } from '../game/modes';
import type { RaceResultEntry } from '../game/race';
import { formatTime } from '../render/hud';
import { copyText, h, money } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

export const ordinal = (n: number): string => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10]}`;
};

const chip = (color: string): HTMLElement => h('span', { class: 'chip-color', style: `background:${color}` });

export interface ResultsData {
  results: RaceResultEntry[];
  /** What each human earned, in player order. */
  outcomes: RaceOutcome[];
  /** The trophies the race earned player 1, if any. */
  trophies?: Trophy[];
  trackName: string;
  laps: number;
}

const line = (label: string, value: number, cls = ''): HTMLElement =>
  h('div', { class: `pay-line ${cls}` }, h('span', null, label), h('b', null, money(value)));

/** The trophies a race earned, a line each: they are player 1's, which a screen shared by several people says. */
const trophyNotes = (trophies: Trophy[] | undefined, many: boolean): HTMLElement[] =>
  (trophies ?? []).map((t) => h('p', { class: 'note earned' }, `★ TROPHY${many ? ' (P1)' : ''}: ${t.name}`, h('small', null, t.text)));

/** A star after the position says the car did not reach the flag. */
const placeText = (outcome: RaceOutcome): string => (outcome.finished ? ordinal(outcome.position) : `${ordinal(outcome.position)}*`);

/** Who a card belongs to when several people play. */
const owner = (index: number, name: string, color: string, right: string): HTMLElement =>
  h('div', { class: 'pay-head' }, h('span', { class: 'pay-who' }, chip(color), `P${index + 1} · ${name}`), h('span', { class: 'pay-pos' }, right));

export function createResultsScreen(app: AppApi, data: ResultsData): Screen {
  const champ = app.champ();
  const { results, outcomes, laps } = data;
  const many = champ.players.length > 1;
  const menu = new Menu((k) => app.sfx(k));
  const winnerTime = results.find((r) => r.finished)?.time ?? 0;
  const over = championshipOver(champ);

  const raceRows = results.map((r) => {
    const info = driverInfo(champ, r.car);
    const human = r.car < champ.players.length;
    const time = r.finished ? (r.position === 1 || r.time === winnerTime ? formatTime(r.time) : `+${(r.time - winnerTime).toFixed(1)}s`) : `Lap ${Math.min(laps, r.lapsDone + 1)}/${laps}`;
    return h(
      'tr',
      { class: human ? 'me' : '' },
      h('td', { class: 'pos' }, String(r.position)),
      h(
        'td',
        null,
        chip(info.color),
        h('span', { class: 'name' }, info.name),
        many && human ? h('span', { class: 'tag player' }, `P${r.car + 1}`) : null,
        r.fastestLap ? h('span', { class: 'tag' }, 'FASTEST LAP') : null,
      ),
      h('td', { class: 'dim car' }, CAR_MODELS[info.modelId].name),
      h('td', { class: r.finished ? '' : 'dim' }, time),
      h('td', { class: 'num kills' }, r.kills > 0 ? String(r.kills) : '-'),
      h('td', { class: 'num pts' }, `+${pointsFor(r.position)}`),
    );
  });

  const gain = new Map(champ.history[champ.history.length - 1]?.positions.map((p) => [p.car, p.points]) ?? []);
  const table = standings(champ).map((row, i) =>
    h(
      'tr',
      { class: row.isPlayer ? 'me' : '' },
      h('td', { class: 'pos' }, String(i + 1)),
      h('td', null, chip(row.color), h('span', { class: 'name' }, row.name)),
      h('td', { class: 'num' }, String(row.wins || '-')),
      h('td', { class: 'num pts' }, String(row.points)),
      h('td', { class: 'num dim gain' }, `+${gain.get(row.car) ?? 0}`),
    ),
  );

  const next = h('button', { class: 'btn big primary', type: 'button' }, over ? 'SEASON RESULT' : 'CONTINUE');
  const go = (): void => {
    app.sfx('select');
    app.afterResults();
  };
  menu.add({ el: next, onActivate: go });

  /** What one human took home from the race, line by line. */
  const earnings = (outcome: RaceOutcome, cash: number): HTMLElement[] => [
    line(`Prize (${ordinal(outcome.position)} place)`, outcome.prize),
    line(`Cash and bounties${outcome.kills ? ` (${outcome.kills} wrecked)` : ''}`, outcome.cash),
    ...(outcome.fastestBonus ? [line('Fastest lap bonus', outcome.fastestBonus)] : []),
    line('TOTAL EARNED', outcome.total, 'total'),
    line('Your cash', cash, 'balance'),
    h('p', { class: 'note' }, `+${outcome.points} championship points`),
    ...(outcome.condition !== undefined ? [h('p', { class: 'note' }, `Hardcore: armor left ${Math.round(outcome.condition * 100)}%. Repairs are in the garage.`)] : []),
  ];

  /** The same, squeezed onto a small card so that four of them fit on one screen. */
  const summary = (outcome: RaceOutcome): string =>
    [`Prize ${money(outcome.prize)}`, `Cash & bounties ${money(outcome.cash)}`, outcome.fastestBonus ? `Fastest lap ${money(outcome.fastestBonus)}` : ''].filter(Boolean).join('  ·  ');

  const payout = many
    ? h(
        'div',
        { class: 'payouts' },
        ...outcomes.map((outcome, i) => {
          const player = champ.players[i]!;
          return h(
            'div',
            { class: 'payout compact' },
            owner(i, player.name, player.color, placeText(outcome)),
            h('div', { class: 'pay-detail' }, summary(outcome)),
            line('TOTAL EARNED', outcome.total, 'total'),
            h(
              'div',
              { class: 'pay-foot' },
              h('span', null, `Cash ${money(player.money)}`),
              outcome.condition !== undefined ? h('span', null, `Armor ${Math.round(outcome.condition * 100)}%`) : null,
              h('span', null, `+${outcome.points} points`),
            ),
          );
        }),
      )
    : h(
        'div',
        { class: 'payout' },
        h('div', { class: 'big-pos' }, placeText(outcomes[0]!)),
        h('div', { class: 'big-label' }, 'YOUR RESULT'),
        ...earnings(outcomes[0]!, champ.players[0]!.money),
        ...trophyNotes(data.trophies, false),
        h('div', { class: 'actions' }, next),
      );

  const el = h(
    'div',
    { class: 'screen results' },
    h(
      'div',
      { class: 'panel full' },
      h('div', { class: 'garage-head' }, h('h2', null, 'RACE RESULTS'), h('div', { class: 'head-right' }, h('span', { class: 'label' }, data.trackName))),
      h(
        'div',
        { class: 'results-body' },
        h(
          'div',
          { class: 'table-wrap' },
          h('h3', { class: 'section' }, 'RACE'),
          h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'P'), h('th', null, 'DRIVER'), h('th', { class: 'car' }, 'CAR'), h('th', null, 'TIME'), h('th', { class: 'num kills' }, 'KILLS'), h('th', { class: 'num' }, 'PTS'))), h('tbody', null, ...raceRows)),
        ),
        h(
          'div',
          { class: 'table-wrap' },
          h('h3', { class: 'section' }, 'CHAMPIONSHIP'),
          h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'DRIVER'), h('th', { class: 'num' }, 'WINS'), h('th', { class: 'num' }, 'PTS'), h('th', { class: 'num gain' }, ''))), h('tbody', null, ...table)),
        ),
        payout,
      ),
      // With several players the cards fill the third column, so the button waits below where it can always be seen.
      many && data.trophies?.length ? h('div', { class: 'trophy-row' }, ...trophyNotes(data.trophies, true)) : null,
      many ? h('div', { class: 'actions footer-actions' }, next) : null,
    ),
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'back') return true;
      return menu.handle(action);
    },
  };
}

export interface RaceResultsData {
  results: RaceResultEntry[];
  /** The trophies the race earned player 1, if any. */
  trophies?: Trophy[];
  trackName: string;
  laps: number;
}

const stat = (label: string, value: string): HTMLElement => h('div', { class: 'pay-line' }, h('span', null, label), h('b', null, value));

/** The result of a single race: who finished where, with nothing to carry over to a next race. */
export function createRaceResultsScreen(app: AppApi, data: RaceResultsData): Screen {
  const champ = app.champ();
  const { results, laps } = data;
  const humans = champ.players.length;
  const many = humans > 1;
  const title = isDeathRace(app.rules(), humans) ? 'DEATH RACE RESULTS' : 'RACE RESULTS';
  const menu = new Menu((k) => app.sfx(k));
  const winnerTime = results.find((r) => r.finished)?.time ?? 0;

  const rows = results.map((r) => {
    const info = driverInfo(champ, r.car);
    const human = r.car < humans;
    const time = r.finished
      ? r.time === winnerTime
        ? formatTime(r.time)
        : `+${(r.time - winnerTime).toFixed(1)}s`
      : r.out
        ? 'OUT'
        : r.survived
          ? 'LAST STANDING'
          : `Lap ${Math.min(laps, r.lapsDone + 1)}/${laps}`;
    return h(
      'tr',
      { class: human ? 'me' : '' },
      h('td', { class: 'pos' }, String(r.position)),
      h(
        'td',
        null,
        chip(info.color),
        h('span', { class: 'name' }, info.name),
        many && human ? h('span', { class: 'tag player' }, `P${r.car + 1}`) : null,
        r.fastestLap ? h('span', { class: 'tag' }, 'FASTEST LAP') : null,
      ),
      h('td', { class: 'dim car' }, CAR_MODELS[info.modelId].name),
      h('td', { class: r.finished || r.survived ? '' : 'dim' }, time),
      h('td', { class: 'dim' }, formatTime(r.bestLap)),
      h('td', { class: 'num kills' }, r.kills > 0 ? String(r.kills) : '-'),
    );
  });

  const again = h('button', { class: 'btn big primary', type: 'button' }, 'RACE AGAIN');
  const same = h('button', { class: 'btn', type: 'button' }, 'SAME TRACK');
  const toMenu = h('button', { class: 'btn', type: 'button' }, 'MAIN MENU');
  menu.add({
    el: again,
    onActivate: () => {
      app.sfx('select');
      app.raceAgain();
    },
  });
  menu.add({
    el: same,
    onActivate: () => {
      app.sfx('select');
      app.sameTrack();
    },
  });
  menu.add({
    el: toMenu,
    onActivate: () => {
      app.sfx('back');
      app.toTitle();
    },
  });

  // The code brings this track back, on any computer: to race it again, or to send to a friend.
  const code = app.trackCode();
  const toast = h('div', { class: 'toast' });
  let toastTimer = 0;
  const say = (msg: string): void => {
    toast.textContent = msg;
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 3200);
  };
  const copyBtn = code ? h('button', { class: 'btn pill', type: 'button' }, 'COPY CODE') : null;
  if (copyBtn && code) {
    menu.add({
      el: copyBtn,
      onActivate: () => {
        void copyText(code).then((ok) => {
          app.sfx(ok ? 'select' : 'error');
          say(ok ? `Track code ${code} copied` : `Your browser would not copy it: the track code is ${code}`);
        });
      },
    });
  }

  const entryOf = (index: number): RaceResultEntry => results.find((r) => r.car === index)!;
  /** A star after the place says the car never reached the flag, unless it won by being the last one on the road. */
  const placeOf = (r: RaceResultEntry): string => (r.finished || r.survived ? ordinal(r.position) : `${ordinal(r.position)}*`);
  /** What became of a car that did not finish. */
  const fate = (r: RaceResultEntry): string => (r.out ? 'Out of the race' : r.survived ? 'Last car standing' : 'Did not finish');

  const summary = many
    ? h(
        'div',
        { class: 'payouts' },
        ...champ.players.map((player, i) => {
          const r = entryOf(i);
          return h(
            'div',
            { class: 'payout compact' },
            owner(i, player.name, player.color, placeOf(r)),
            h('div', { class: 'pay-detail' }, r.finished ? `Time ${formatTime(r.time)}  ·  Best lap ${formatTime(r.bestLap)}` : fate(r)),
            h('div', { class: 'pay-foot' }, h('span', null, `${r.kills} wrecked`), h('span', null, r.fastestLap ? 'fastest lap' : '')),
          );
        }),
      )
    : h(
        'div',
        { class: 'payout' },
        h('div', { class: 'big-pos' }, placeOf(entryOf(0))),
        h('div', { class: 'big-label' }, 'YOUR RESULT'),
        stat('Finish time', entryOf(0).finished ? formatTime(entryOf(0).time) : fate(entryOf(0)).toLowerCase()),
        stat('Best lap', formatTime(entryOf(0).bestLap)),
        stat('Cars wrecked', String(entryOf(0).kills)),
        entryOf(0).fastestLap ? h('p', { class: 'note' }, 'Fastest lap of the race!') : null,
        ...trophyNotes(data.trophies, false),
        h('div', { class: 'actions' }, again, same, toMenu),
      );

  const el = h(
    'div',
    { class: 'screen results' },
    h(
      'div',
      { class: 'panel full' },
      h(
        'div',
        { class: 'garage-head' },
        h('h2', null, title),
        h('div', { class: 'head-right' }, h('span', { class: 'label' }, data.trackName), code ? h('span', { class: 'track-code' }, code) : null, copyBtn),
      ),
      h(
        'div',
        { class: 'results-body single' },
        h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 'tbl' },
            h('thead', null, h('tr', null, h('th', null, 'P'), h('th', null, 'DRIVER'), h('th', { class: 'car' }, 'CAR'), h('th', null, 'TIME'), h('th', null, 'BEST LAP'), h('th', { class: 'num kills' }, 'KILLS'))),
            h('tbody', null, ...rows),
          ),
        ),
        summary,
      ),
      many && data.trophies?.length ? h('div', { class: 'trophy-row' }, ...trophyNotes(data.trophies, true)) : null,
      many ? h('div', { class: 'actions footer-actions' }, again, same, toMenu) : null,
    ),
    toast,
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'back') return true;
      return menu.handle(action);
    },
    dispose: () => window.clearTimeout(toastTimer),
  };
}

export function createFinaleScreen(app: AppApi): Screen {
  const champ = app.champ();
  const rows = standings(champ);
  const champion = rows[0]!;
  const many = champ.players.length > 1;
  const menu = new Menu((k) => app.sfx(k));

  const seasons = champ.players.map((player, i) => ({
    player,
    rank: rows.findIndex((r) => r.player === i) + 1,
    wins: champ.history.filter((r) => r.outcomes[i]?.position === 1).length,
    podiums: champ.history.filter((r) => (r.outcomes[i]?.position ?? Infinity) <= 3).length,
  }));
  const best = seasons.reduce((a, b) => (b.rank < a.rank ? b : a));

  const headline = champion.isPlayer ? (many ? `${champion.name.toUpperCase()} IS THE CHAMPION!` : 'YOU ARE THE CHAMPION!') : `${champion.name.toUpperCase()} WINS THE CHAMPIONSHIP`;
  const tagline = champion.isPlayer
    ? `${champion.name} wins the ${champ.totalRaces}-race season.`
    : many
      ? `Best of the humans: ${best.player.name} in ${ordinal(best.rank)} place.`
      : `You finished the season in ${ordinal(best.rank)} place.`;

  const again = h('button', { class: 'btn big primary', type: 'button' }, 'NEW CHAMPIONSHIP');
  const toMenu = h('button', { class: 'btn', type: 'button' }, 'MAIN MENU');
  menu.add({
    el: again,
    onActivate: () => {
      app.sfx('select');
      app.openSetup('championship', champ.players.length);
    },
  });
  menu.add({
    el: toMenu,
    onActivate: () => {
      app.sfx('back');
      app.toTitle();
    },
  });

  const table = rows.map((row, i) =>
    h(
      'tr',
      { class: row.isPlayer ? 'me' : '' },
      h('td', { class: 'pos' }, String(i + 1)),
      h('td', null, chip(row.color), h('span', { class: 'name' }, row.name), many && row.isPlayer ? h('span', { class: 'tag player' }, `P${row.player + 1}`) : null),
      h('td', { class: 'dim car' }, CAR_MODELS[row.modelId].name),
      h('td', { class: 'num' }, String(row.wins || '-')),
      h('td', { class: 'num pts' }, String(row.points)),
    ),
  );

  const summary = many
    ? h(
        'div',
        { class: 'payouts' },
        ...seasons.map((s, i) =>
          h(
            'div',
            { class: 'payout compact' },
            owner(i, s.player.name, s.player.color, ordinal(s.rank)),
            h('div', { class: 'pay-detail' }, `${s.wins} ${s.wins === 1 ? 'win' : 'wins'}  ·  ${s.podiums} ${s.podiums === 1 ? 'podium' : 'podiums'}`),
            line('Total earnings', s.player.earnings, 'total'),
          ),
        ),
      )
    : h(
        'div',
        { class: 'payout' },
        h('div', { class: 'big-label' }, 'YOUR SEASON'),
        h('div', { class: 'pay-line' }, h('span', null, 'Final rank'), h('b', null, ordinal(best.rank))),
        h('div', { class: 'pay-line' }, h('span', null, 'Race wins'), h('b', null, String(best.wins))),
        h('div', { class: 'pay-line' }, h('span', null, 'Podiums'), h('b', null, String(best.podiums))),
        line('Total earnings', best.player.earnings, 'total'),
        h('div', { class: 'actions' }, again, toMenu),
      );

  const el = h(
    'div',
    { class: 'screen finale' },
    h(
      'div',
      { class: 'panel full' },
      h('div', { class: `trophy ${champion.isPlayer ? 'gold' : ''}` }, champion.isPlayer ? '🏆' : '🏁'),
      h('h2', { class: 'champion' }, headline),
      h('p', { class: 'tagline' }, tagline),
      h(
        'div',
        { class: 'finale-body' },
        h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'DRIVER'), h('th', { class: 'car' }, 'CAR'), h('th', { class: 'num' }, 'WINS'), h('th', { class: 'num' }, 'PTS'))), h('tbody', null, ...table)),
        summary,
      ),
      many ? h('div', { class: 'actions footer-actions' }, again, toMenu) : null,
    ),
  );

  return { el, onAction: (action: Action) => menu.handle(action) };
}
