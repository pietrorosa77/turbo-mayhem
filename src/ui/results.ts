import type { Action } from '../core/input';
import { championshipOver, driverInfo, standings, type RaceOutcome } from '../game/championship';
import { CAR_MODELS, pointsFor } from '../game/data';
import type { RaceResultEntry } from '../game/race';
import { formatTime } from '../render/hud';
import { h, money } from './dom';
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
  outcome: RaceOutcome;
  trackName: string;
  laps: number;
}

export function createResultsScreen(app: AppApi, data: ResultsData): Screen {
  const champ = app.champ();
  const { results, outcome, laps } = data;
  const menu = new Menu((k) => app.sfx(k));
  const winnerTime = results.find((r) => r.finished)?.time ?? 0;
  const over = championshipOver(champ);

  const raceRows = results.map((r) => {
    const info = driverInfo(champ, r.car);
    const player = r.car === 0;
    const time = r.finished ? (r.position === 1 || r.time === winnerTime ? formatTime(r.time) : `+${(r.time - winnerTime).toFixed(1)}s`) : `Lap ${Math.min(laps, r.lapsDone + 1)}/${laps}`;
    return h(
      'tr',
      { class: player ? 'me' : '' },
      h('td', { class: 'pos' }, String(r.position)),
      h('td', null, chip(info.color), h('span', { class: 'name' }, info.name), r.fastestLap ? h('span', { class: 'tag' }, 'FASTEST LAP') : null),
      h('td', { class: 'dim' }, CAR_MODELS[info.modelId].name),
      h('td', { class: r.finished ? '' : 'dim' }, time),
      h('td', { class: 'num' }, r.kills > 0 ? String(r.kills) : '-'),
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
      h('td', { class: 'num dim' }, `+${gain.get(row.car) ?? 0}`),
    ),
  );

  const line = (label: string, value: number, cls = ''): HTMLElement =>
    h('div', { class: `pay-line ${cls}` }, h('span', null, label), h('b', null, money(value)));

  const next = h('button', { class: 'btn big primary', type: 'button' }, over ? 'SEASON RESULT' : 'CONTINUE');
  const go = (): void => {
    app.sfx('select');
    app.afterResults();
  };
  menu.add({ el: next, onActivate: go });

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
          h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'P'), h('th', null, 'DRIVER'), h('th', null, 'CAR'), h('th', null, 'TIME'), h('th', { class: 'num' }, 'KILLS'), h('th', { class: 'num' }, 'PTS'))), h('tbody', null, ...raceRows)),
        ),
        h(
          'div',
          { class: 'table-wrap' },
          h('h3', { class: 'section' }, 'CHAMPIONSHIP'),
          h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'DRIVER'), h('th', { class: 'num' }, 'WINS'), h('th', { class: 'num' }, 'PTS'), h('th', { class: 'num' }, ''))), h('tbody', null, ...table)),
        ),
        h(
          'div',
          { class: 'payout' },
          h('div', { class: 'big-pos' }, outcome.finished ? ordinal(outcome.position) : `${ordinal(outcome.position)}*`),
          h('div', { class: 'big-label' }, 'YOUR RESULT'),
          line(`Prize (${ordinal(outcome.position)} place)`, outcome.prize),
          line(`Cash and bounties${outcome.kills ? ` (${outcome.kills} wrecked)` : ''}`, outcome.cash),
          outcome.fastestBonus ? line('Fastest lap bonus', outcome.fastestBonus) : null,
          line('TOTAL EARNED', outcome.total, 'total'),
          line('Your cash', champ.player.money, 'balance'),
          h('p', { class: 'note' }, `+${outcome.points} championship points`),
          h('div', { class: 'actions' }, next),
        ),
      ),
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

export function createFinaleScreen(app: AppApi): Screen {
  const champ = app.champ();
  const rows = standings(champ);
  const champion = rows[0]!;
  const playerRank = rows.findIndex((r) => r.isPlayer) + 1;
  const youWon = champion.isPlayer;
  const wins = champ.history.filter((r) => r.outcome.position === 1).length;
  const podiums = champ.history.filter((r) => r.outcome.position <= 3).length;
  const menu = new Menu((k) => app.sfx(k));

  const again = h('button', { class: 'btn big primary', type: 'button' }, 'NEW CHAMPIONSHIP');
  const toMenu = h('button', { class: 'btn', type: 'button' }, 'MAIN MENU');
  menu.add({
    el: again,
    onActivate: () => {
      app.sfx('select');
      app.openSetup();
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
      h('td', null, chip(row.color), h('span', { class: 'name' }, row.name)),
      h('td', { class: 'dim' }, CAR_MODELS[row.modelId].name),
      h('td', { class: 'num' }, String(row.wins || '-')),
      h('td', { class: 'num pts' }, String(row.points)),
    ),
  );

  const el = h(
    'div',
    { class: 'screen finale' },
    h(
      'div',
      { class: 'panel full' },
      h('div', { class: `trophy ${youWon ? 'gold' : ''}` }, youWon ? '🏆' : '🏁'),
      h('h2', { class: 'champion' }, youWon ? 'YOU ARE THE CHAMPION!' : `${champion.name.toUpperCase()} WINS THE CHAMPIONSHIP`),
      h('p', { class: 'tagline' }, youWon ? `${champ.player.name} wins the ${champ.totalRaces}-race season.` : `You finished the season in ${ordinal(playerRank)} place.`),
      h(
        'div',
        { class: 'finale-body' },
        h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'DRIVER'), h('th', null, 'CAR'), h('th', { class: 'num' }, 'WINS'), h('th', { class: 'num' }, 'PTS'))), h('tbody', null, ...table)),
        h(
          'div',
          { class: 'payout' },
          h('div', { class: 'big-label' }, 'YOUR SEASON'),
          h('div', { class: 'pay-line' }, h('span', null, 'Final rank'), h('b', null, ordinal(playerRank))),
          h('div', { class: 'pay-line' }, h('span', null, 'Race wins'), h('b', null, String(wins))),
          h('div', { class: 'pay-line' }, h('span', null, 'Podiums'), h('b', null, String(podiums))),
          h('div', { class: 'pay-line total' }, h('span', null, 'Total earnings'), h('b', null, money(champ.totalEarnings))),
          h('div', { class: 'actions' }, again, toMenu),
        ),
      ),
    ),
  );

  return { el, onAction: (action: Action) => menu.handle(action) };
}
