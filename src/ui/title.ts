import type { Action } from '../core/input';
import { BUILD } from '../core/build';
import { describeOff } from '../core/features';
import { keyLabel, type BindAction } from '../core/keymap';
import { clear, h, money } from './dom';
import { Menu } from './menu';
import { NEEDS_KEYS, needsKeys } from './slots';
import type { AppApi, Screen } from './types';

export function createTitleScreen(app: AppApi): Screen {
  const menu = new Menu((k) => app.sfx(k));
  const list = h('div', { class: 'menu' });
  /** Which button of the last row (CAREER or CREDITS) is meant, kept when the menu is drawn again. */
  let lastRowChoice = 0;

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

  /** CREDITS, and CAREER beside it when that is on: one row of the menu either way, so the menu is no taller. */
  const addLastRow = (): void => {
    const credits = h('button', { class: 'btn big', type: 'button' }, h('span', { class: 'btn-label' }, 'CREDITS'));
    if (!app.features().career) {
      list.append(credits);
      menu.add({
        el: credits,
        onActivate: () => {
          app.sfx('select');
          app.openCredits();
        },
      });
      return;
    }
    const career = h('button', { class: 'btn big', type: 'button' }, h('span', { class: 'btn-label' }, 'CAREER'));
    const row = h('div', { class: 'menu-row' }, career, credits);
    list.append(row);
    // The row is one item of the menu; which of its two buttons is meant is a thing of its own (left and right, or the mouse).
    const choose = (to: number): void => {
      lastRowChoice = to;
      career.classList.toggle('on', to === 0);
      credits.classList.toggle('on', to === 1);
    };
    choose(lastRowChoice);
    career.addEventListener('mouseenter', () => choose(0));
    credits.addEventListener('mouseenter', () => choose(1));
    career.addEventListener('click', () => choose(0));
    credits.addEventListener('click', () => choose(1));
    menu.add({
      el: row,
      onLeft: () => {
        choose(0);
        app.sfx('move');
      },
      onRight: () => {
        choose(1);
        app.sfx('move');
      },
      onActivate: () => {
        app.sfx('select');
        if (lastRowChoice === 0) app.openCareer();
        else app.openCredits();
      },
    });
  };

  /** Draws the list of buttons. It is drawn again when an overlay closes, because what the saves hold may have changed under it. */
  const build = (): void => {
    clear(list);
    menu.clear();
    const saved = app.savedGames().flatMap((champ, i) => (champ ? [{ champ, slot: i + 1 }] : []));
    if (saved.length === 1) {
      const { champ, slot } = saved[0]!;
      const done = champ.round >= champ.totalRaces;
      const who = champ.players.length > 1 ? `${champ.players.length} players` : money(champ.players[0]!.money);
      const where = done ? 'Season complete' : `Race ${champ.round + 1} of ${champ.totalRaces}  ·  ${who}`;
      if (needsKeys(app, champ)) addButton('CONTINUE', NEEDS_KEYS, () => app.sfx('error'));
      else addButton('CONTINUE', champ.hardcore ? `${where}  ·  HARDCORE` : where, () => app.continueGame(slot));
    } else if (saved.length > 1) {
      addButton('CONTINUE', `${saved.length} saved seasons  ·  pick one`, () => app.openSlots());
    }
    addButton('NEW CHAMPIONSHIP', null, () => app.openSetup('championship'));
    addButton('SINGLE RACE', 'one race on a track you pick', () => app.openSetup('race'));
    addButton('PRACTICE', 'try every weapon', () => app.openSetup('practice'));
    // Sharing a screen takes a keyboard or a game pad each: with fingers there is one person.
    if (!app.touchOn()) {
      addButton('MULTIPLAYER', '2 to 4 players  ·  split screen', () => app.openSetup('championship', 2));
      addButton('DEATH RACE', '2 to 4 players  ·  no computer cars', () => app.openSetup('race', 2, 2));
    }
    addButton('HOW TO PLAY', null, () => app.openHelp());
    addButton('SETTINGS', app.touchOn() ? 'sound  ·  music  ·  touch' : 'sound  ·  music  ·  controls', () => app.openSettings());
    addButton('BACK TO GAME COLLECTION', null, () => window.location.assign('https://pietrorosa77.github.io/tank-arena/arcade/'));
    addLastRow();
  };
  build();

  /** An overlay was closed: draw the buttons again (the saves may have changed) and keep the same one selected. */
  const rebuild = (): void => {
    const keep = menu.index;
    build();
    menu.select(Math.min(keep, menu.items.length - 1), false, true);
  };

  const off = describeOff(app.features());
  const el = h(
    'div',
    { class: 'screen title' },
    h('div', { class: 'logo' }, h('span', { class: 'logo-top' }, 'TURBO'), h('span', { class: 'logo-bottom' }, 'MAYHEM')),
    h('p', { class: 'tagline' }, 'Race. Shoot. Upgrade. Win the championship.'),
    list,
    // Which version this is (to tell a deploy from the one before it) and, when something is switched off in the address, what.
    h('p', { class: 'hint' }, h('span', { class: 'kbd' }, '↑ ↓ select   ·   ENTER confirm'), h('span', { class: 'build' }, `build ${BUILD}`), off ? h('span', { class: 'build off' }, off) : null),
  );

  return { el, onAction: (action: Action) => menu.handle(action), onResume: rebuild };
}

export function createHelpScreen(app: AppApi): Screen {
  /** Played with fingers: the controls on this page are the buttons on the screen, not keys. */
  const touch = app.touchOn();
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
          ...(touch
            ? [
                row([key('AUTO')], 'The car accelerates by itself'),
                row([key('SLIDE')], 'Slide your left thumb along the bar to steer: the further from the middle, the harder the wheels turn'),
                row([key('BRAKE')], 'Hold it to slow down, then reverse'),
                row([key('FRONT')], 'Fire the FRONT weapon (guns, laser, flames, missiles, plasma, or the magnetic shield)'),
                row([key('REAR')], 'Fire the REAR weapon (guns, laser, flames, bombs, oil, plasma, or the magnetic shield)'),
                row([key('DROP')], 'DROP mines behind you (or the bombs, oil slick or magnetic shield you mounted there in the garage)'),
                row([key('NITRO')], 'A massive burst of speed for a few seconds. One canister per tap, bought in the garage'),
                row([key('JUMP')], 'TURBO JUMP: leap over cars, mines and the bends of the track. One per tap, bought in the garage'),
                row([key('RESET')], 'Put your car back on the road'),
                row([key('❚❚')], 'Pause'),
                h('p', { class: 'help-note' }, 'Right thumb on the buttons, left thumb on the bar: you can fire, brake and steer at once. The game is best with the phone on its side. If the steering is too quick or too slow, change TOUCH SENSITIVITY in SETTINGS (or SENSITIVITY in the pause menu). TOUCH CONTROLS in SETTINGS turns all this off, for a keyboard or a game pad.'),
              ]
            : [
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
              ]),
        ),
        h(
          'div',
          null,
          h('h3', null, 'WAYS TO PLAY'),
          h('ul', { class: 'rules' },
            h('li', null, 'CHAMPIONSHIP: a season of races against computer drivers - 14 of them on your own. Each race has a brand new track.'),
            h('li', null, 'SINGLE RACE: one race. Pick the track, the laps, how many cars race (2 to 15), whether wrecks come back or stay OUT, how tough the computer is and how much cash you have for the garage. Nothing is saved. Every track has a TRACK CODE (in the garage and on the results): type it in the setup, or play SAME TRACK on the results, to race that track again.'),
            h('li', null, 'DEATH RACE: a single race with only the players in it, 2 to 4 of them on the same screen. Every car is a person: no computer cars, no one to hide behind. It is a single race with CARS set to the number of players - choose it in the setup. Set WRECKS to OUT and a wrecked car is out for good: the last car on the road wins.'),
            h('li', null, `PRACTICE: an endless drive with every weapon, unlimited nitro and turbo jumps and a fully upgraded car, and computer cars to try them on. ${touch ? 'Tap WEAPONS' : 'Press ENTER'} to change your weapons.`),
            touch
              ? h('li', null, 'MULTIPLAYER and DEATH RACE need a keyboard or a game pad for each person, so they are not on the menu while the game is played by touch. Turn TOUCH CONTROLS off in SETTINGS to bring them back.')
              : h('li', null, 'Up to 4 players can share the screen: choose MULTIPLAYER, or set the players in any of the setups. Players 2 to 4 have their own keys (see CONTROLS) or a game pad, and each one has a garage and a wallet of their own.'),
          ),
          h('h3', null, 'THE CHAMPIONSHIP'),
          h('ul', { class: 'rules' },
            h('li', null, 'Your finishing position earns prize money and championship points.'),
            h('li', null, 'Wrecking rivals pays a bounty. Cash, ammo and repair crates lie along the road.'),
            h('li', null, 'Grab the violet TIRE for ALL-TERRAIN TIRES: for 12 seconds grass, sand and snow slow you down no more than the road.'),
            h('li', null, 'BOOST STRIPS (yellow chevrons) on the straights give you a burst of nitro for free if you drive along them. A RAMP (a grey wedge with a striped lip) throws you into the air along the road, like a free turbo jump: you fly over whatever is below. Both are the same for everybody, the computer drivers included.'),
            h('li', null, 'Pink MYSTERY CRATES hold one surprise: a shield, a free turbo, armor, full magazines or cash. MUD slows a car down like the grass, and ICE takes the grip away from everybody; both lie on one half of a straight, so there is a clean way past.'),
            h('li', null, 'NIGHT MODE (in SETTINGS, and in the pause menu during a race) puts the race in the dark: headlights, street lamps and glowing pickups light the way. It only changes how the race looks. Add ?night to the address to try it without changing anything.'),
            h('li', null, 'Spend your money in the garage on engine, tires, armor and better weapons. Your rivals earn prize money from every race too, and shop for the same things: the ones who finish well soon turn up with nitro, shields and turbo jumps.'),
            h('li', null, 'The garage also sells SPECIAL EQUIPMENT: NITRO canisters (up to 10) and TURBO JUMPS (up to 5) - what you do not use stays for the next race - and, for a fortune, ALL-TERRAIN WHEELS that grip everywhere for good.'),
            h('li', null, 'The DEALERSHIP in the garage swaps your car for any other of the twelve models for a flat $1,500: use the arrows on the CAR row, then ENTER. Your upgrades, weapons and equipment go across to the new car, but nothing is paid back for the old one.'),
            h('li', null, 'Set DAMAGE to HARDCORE when you start a championship and the armor you finish a race with is the armor you start the next one with: the garage WORKSHOP repairs a quarter at a time, for money. The mechanics always leave you at least a quarter of your armor.'),
            h('li', null, 'Three seasons can be saved at once. A new championship goes in the first empty slot (change it on the SAVE IN row of the setup), and CONTINUE lets you pick when more than one is saved.'),
            h('li', null, 'CAREER, next to CREDITS on the main menu, keeps the statistics and the TROPHIES of player 1 over every race: wins, podiums, cars wrecked, ramps, mystery crates, prize money...'),
            h('li', null, 'The TURBO JUMP throws your car into the air for about a second. You fly over rivals, walls, mines and oil - and over the bend itself, if you aim well - but you cannot steer or brake up there and weapons can still hit you. Land on the road: the barrier pushes you back if you come down outside it.'),
            h('li', null, 'The MAGNETIC SHIELD fits any weapon slot. Fire it and for 4 to 5 seconds every weapon is stopped - bullets bounce off, even the plasma bolt - but bumping into cars and walls still hurts.'),
            h('li', null, 'The PLASMA CANNON destroys any car in one hit, but it has only a few shots and a long reload. The OIL SLICK spins out whoever drives through it.'),
            h('li', null, 'Speed without grip is hard to keep on the road: pair engine upgrades with tires. The garage CONTROL bar shows how well your car holds its line.'),
            h('li', null, 'Driving aids (on by default, switch them in SETTINGS) brake for you when you are about to overshoot a corner.'),
            h('li', null, 'Keep ending up on the grass? TRACK WIDTH (in SETTINGS, and on the setup of every game) gives you WIDE or EXTRA WIDE roads: more room either side of the line, and gentler corners. It applies from the next race on, and the TRACK CODE of a single race remembers it.'),
            h('li', null, 'Cash, ammo and repair crates, BOOST STRIPS, RAMPS, mines, oil... ON THE TRACK (the button at the top of this page, and TRACK GUIDE in the pause menu) shows a picture of everything you find on a track and says what it does.'),
            h('li', null, 'Grass and snow slow you down. Walls hurt. Mines and bombs spin cars out.'),
            h('li', null, 'Want your own music in the menus? Choose an audio file in MENU SONG, in SETTINGS. It plays from your computer and is never uploaded.'),
            h('li', null, 'INSTALL APP (in SETTINGS, where your browser offers it; on an iPhone use Share, then Add to Home Screen) puts the game on your home screen: it opens full screen, with no address bar, and starts even without a connection. A new version still reaches you by itself whenever you are online.'),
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
