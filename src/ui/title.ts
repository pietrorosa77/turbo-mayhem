import type { Action } from '../core/input';
import { BUILD } from '../core/build';
import { describeOff } from '../core/features';
import { keyLabel, type BindAction } from '../core/keymap';
import { h, money } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

export function createTitleScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const list = h('div', { class: 'menu' });
  const saved = app.savedGame();

  const addButton = (label: string, sub: string | null, onActivate: () => void): void => {
    const el = h('button', { class: 'btn big', type: 'button' }, h('span', { class: 'btn-label' }, label), sub ? h('span', { class: 'btn-sub' }, sub) : null);
    list.append(el);
    menu.add({
      el,
      onActivate: () => {
        app.sfx('select');
        onActivate();
      },
    });
  };

  if (saved) {
    const done = saved.round >= saved.totalRaces;
    const who = saved.players.length > 1 ? `${saved.players.length} players` : money(saved.players[0]!.money);
    const where = done ? 'Season complete' : `Race ${saved.round + 1} of ${saved.totalRaces}  ·  ${who}`;
    addButton('CONTINUE', saved.hardcore ? `${where}  ·  HARDCORE` : where, () => app.continueGame());
  }
  addButton('NEW CHAMPIONSHIP', null, () => app.openSetup('championship'));
  addButton('SINGLE RACE', 'one race on a track you pick', () => app.openSetup('race'));
  addButton('PRACTICE', 'try every weapon', () => app.openSetup('practice'));
  addButton('MULTIPLAYER', '2 to 4 players  ·  split screen', () => app.openSetup('championship', 2));
  addButton('DEATH RACE', '2 to 4 players  ·  no computer cars', () => app.openSetup('race', 2, 2));
  addButton('HOW TO PLAY', null, () => app.openHelp());
  addButton('SETTINGS', 'sound  ·  music  ·  controls', () => app.openSettings());

  const creditsEl = h('button', { class: 'btn big', type: 'button' }, h('span', { class: 'btn-label' }, 'CREDITS'));
  list.append(creditsEl);
  menu.add({
    el: creditsEl,
    onActivate: () => {
      app.sfx('select');
      app.openCredits();
    },
  });

  const off = describeOff(app.features());
  const el = h(
    'div',
    { class: 'screen title' },
    h('div', { class: 'logo' }, h('span', { class: 'logo-top' }, 'TURBO'), h('span', { class: 'logo-bottom' }, 'MAYHEM')),
    h('p', { class: 'tagline' }, 'Race. Shoot. Upgrade. Win the championship.'),
    list,
    // Which version this is (to tell a deploy from the one before it) and, when something is switched off in the address, what.
    h('p', { class: 'hint' }, '↑ ↓ select   ·   ENTER confirm', h('span', { class: 'build' }, `build ${BUILD}`), off ? h('span', { class: 'build off' }, off) : null),
  );

  return { el, onAction: (action: Action) => menu.handle(action) };
}

export function createHelpScreen(app: AppApi): Screen {
  const key = (k: string): HTMLElement => h('kbd', null, k);
  const row = (keys: HTMLElement[], text: string): HTMLElement =>
    h('div', { class: 'help-row' }, h('div', { class: 'help-keys' }, ...keys), h('div', { class: 'help-text' }, text));
  const bindings = app.settings().keys;
  /** The keys of an action as they are set right now. */
  const keysOf = (action: BindAction): HTMLElement[] => bindings[action].map((token) => key(keyLabel(token)));

  const close = (): void => {
    app.sfx('back');
    app.closeOverlay();
  };
  const back = h('button', { class: 'btn', type: 'button', onclick: close }, 'BACK');
  const openGuide = (): void => {
    app.sfx('select');
    app.openGuide();
  };
  // In the corner of the heading, where it is seen at once (the rest of the page is long); it comes first in the menu order and
  // BACK is the one selected, so ENTER closes the page as it always did.
  const guide = h('button', { class: 'btn pill', type: 'button' }, 'ON THE TRACK');
  const menu = new Menu((k) => app.sfx(k));
  menu.add({ el: guide, onActivate: openGuide });
  menu.add({ el: back, onActivate: close });
  menu.select(1, false);

  const el = h(
    'div',
    { class: 'screen help' },
    h(
      'div',
      { class: 'panel wide' },
      h('div', { class: 'panel-head' }, h('h2', null, 'HOW TO PLAY'), guide),
      h(
        'div',
        { class: 'help-grid' },
        h(
          'div',
          null,
          h('h3', null, 'CONTROLS'),
          row(keysOf('accel'), 'Accelerate'),
          row(keysOf('brake'), 'Brake, then reverse'),
          row(keysOf('steerL'), 'Steer left'),
          row(keysOf('steerR'), 'Steer right'),
          row(keysOf('front'), 'Fire FRONT weapon (guns, laser, flames, missiles, plasma, or the magnetic shield)'),
          row(keysOf('rear'), 'Fire REAR weapon (guns, laser, flames, bombs, oil, plasma, or the magnetic shield)'),
          row(keysOf('mine'), 'DROP mines behind you (or the bombs, oil slick or magnetic shield you mounted on this key in the garage)'),
          row(keysOf('nitro'), 'NITRO: a massive burst of speed for a few seconds. One canister per press, bought in the garage'),
          row(keysOf('jump'), 'TURBO JUMP: leap over cars, mines and the bends of the track. One per press, bought in the garage'),
          row(keysOf('reset'), 'Put your car back on the road'),
          row([...keysOf('pause'), key('ESC')], 'Pause'),
          row(keysOf('mute'), 'Sound on / off'),
          row(keysOf('fps'), 'Show the frame rate'),
          h('p', { class: 'help-note' }, 'These are the keys of player 1, as you have chosen them. Players 2 to 4 and game pads: see CONTROLS in SETTINGS. You can also change your keys from the garage and the setup, before a race. A game pad rumbles when your car is hit (PAD RUMBLE in SETTINGS).'),
        ),
        h(
          'div',
          null,
          h('h3', null, 'WAYS TO PLAY'),
          h('ul', { class: 'rules' },
            h('li', null, 'CHAMPIONSHIP: a season of races against computer drivers - 14 of them on your own. Each race has a brand new track.'),
            h('li', null, 'SINGLE RACE: one race. Pick the track, the laps, how many cars race (2 to 15), whether wrecks come back or stay OUT, how tough the computer is and how much cash you have for the garage. Nothing is saved. Every track has a TRACK CODE (in the garage and on the results): type it in the setup, or play SAME TRACK on the results, to race that track again.'),
            h('li', null, 'DEATH RACE: a single race with only the players in it, 2 to 4 of them on the same screen. Every car is a person: no computer cars, no one to hide behind. It is a single race with CARS set to the number of players - choose it in the setup. Set WRECKS to OUT and a wrecked car is out for good: the last car on the road wins.'),
            h('li', null, 'PRACTICE: an endless drive with every weapon, unlimited nitro and turbo jumps and a fully upgraded car, and computer cars to try them on. Press ENTER to change your weapons.'),
            h('li', null, 'Up to 4 players can share the screen: choose MULTIPLAYER, or set the players in any of the setups. Players 2 to 4 have their own keys (see CONTROLS) or a game pad, and each one has a garage and a wallet of their own.'),
          ),
          h('h3', null, 'THE CHAMPIONSHIP'),
          h('ul', { class: 'rules' },
            h('li', null, 'Your finishing position earns prize money and championship points.'),
            h('li', null, 'Wrecking rivals pays a bounty. Cash, ammo and repair crates lie along the road.'),
            h('li', null, 'Grab the violet TIRE for ALL-TERRAIN TIRES: for 12 seconds grass, sand and snow slow you down no more than the road.'),
            h('li', null, 'BOOST STRIPS (yellow chevrons) on the straights give you a burst of nitro for free if you drive along them. A RAMP (a grey wedge with a striped lip) throws you into the air along the road, like a free turbo jump: you fly over whatever is below. Both are the same for everybody, the computer drivers included.'),
            h('li', null, 'Pink MYSTERY CRATES hold one surprise: a shield, a free turbo, armor, full magazines or cash. MUD slows a car down like the grass, and ICE takes the grip away from everybody; both lie on one half of a straight, so there is a clean way past.'),
            h('li', null, 'Spend your money in the garage on engine, tires, armor and better weapons. Your rivals earn prize money from every race too, and shop for the same things: the ones who finish well soon turn up with nitro, shields and turbo jumps.'),
            h('li', null, 'The garage also sells SPECIAL EQUIPMENT: NITRO canisters (up to 10) and TURBO JUMPS (up to 5) - what you do not use stays for the next race - and, for a fortune, ALL-TERRAIN WHEELS that grip everywhere for good.'),
            h('li', null, 'The DEALERSHIP in the garage swaps your car for any other of the twelve models for a flat $1,500: use the arrows on the CAR row, then ENTER. Your upgrades, weapons and equipment go across to the new car, but nothing is paid back for the old one.'),
            h('li', null, 'Set DAMAGE to HARDCORE when you start a championship and the armor you finish a race with is the armor you start the next one with: the garage WORKSHOP repairs a quarter at a time, for money. The mechanics always leave you at least a quarter of your armor.'),
            h('li', null, 'The TURBO JUMP throws your car into the air for about a second. You fly over rivals, walls, mines and oil - and over the bend itself, if you aim well - but you cannot steer or brake up there and weapons can still hit you. Land on the road: the barrier pushes you back if you come down outside it.'),
            h('li', null, 'The MAGNETIC SHIELD fits any weapon slot. Fire it and for 4 to 5 seconds every weapon is stopped - bullets bounce off, even the plasma bolt - but bumping into cars and walls still hurts.'),
            h('li', null, 'The PLASMA CANNON destroys any car in one hit, but it has only a few shots and a long reload. The OIL SLICK spins out whoever drives through it.'),
            h('li', null, 'Speed without grip is hard to keep on the road: pair engine upgrades with tires. The garage CONTROL bar shows how well your car holds its line.'),
            h('li', null, 'Driving aids (on by default, switch them in SETTINGS) brake for you when you are about to overshoot a corner.'),
            h('li', null, 'Cash, ammo and repair crates, BOOST STRIPS, RAMPS, mines, oil... ON THE TRACK (the button at the top of this page, and TRACK GUIDE in the pause menu) shows a picture of everything you find on a track and says what it does.'),
            h('li', null, 'Grass and snow slow you down. Walls hurt. Mines and bombs spin cars out.'),
            h('li', null, 'Want your own music in the menus? Choose an audio file in MENU SONG, in SETTINGS. It plays from your computer and is never uploaded.'),
            h('li', null, 'Most points after the last race is the champion.'),
          ),
        ),
      ),
      h('div', { class: 'actions' }, back),
    ),
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'pause' || action === 'back') {
        close();
        return true;
      }
      return menu.handle(action);
    },
  };
}
