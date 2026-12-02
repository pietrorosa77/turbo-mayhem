import type { Action } from '../core/input';
import { clamp } from '../core/math';
import { buildSpec } from '../game/car';
import {
  buyCar,
  buyJump,
  buyNitro,
  buyOrUpgradeWeapon,
  buyRepair,
  buyUpgrade,
  buyWheels,
  canMount,
  carOffer,
  conditionOf,
  equipWeapon,
  jumpOffer,
  nitroOffer,
  raceLaps,
  repairOffer,
  upgradeCost,
  weaponOffer,
  wheelsOffer,
} from '../game/championship';
import {
  CAR_MODELS,
  CAR_MODEL_ORDER,
  EQUIPMENT,
  MAX_JUMPS,
  MAX_NITRO,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  SLOT_NAMES,
  SLOT_ORDER,
  THEMES,
  TRACK_WIDTHS,
  UPGRADES,
  UPGRADE_EFFECTS,
  UPGRADE_ORDER,
  WEAPONS,
  WEAPON_ORDER,
  weaponEffect,
  weaponStats,
  type SlotId,
  type UpgradeId,
  type WeaponId,
} from '../game/data';
import { isDeathRace } from '../game/modes';
import type { Track } from '../game/track';
import { drawTrackPreview } from '../render/preview';
import { SPECIAL_RIM_COLOR, carPreviewUrl, equipmentIconUrl, upgradeIconUrl, weaponIconUrl } from '../render/sprites';
import { clear, h, money, pips } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

const pct = (v: number): string => `+${Math.round(v * 100)}%`;
const fmt = (n: number): string => (n < 10 ? n.toFixed(1) : String(Math.round(n)));

/** The four ratings of a car (1 to 10), as the dealership shows them. */
const RATINGS = [
  ['speed', 'SPEED'],
  ['accel', 'ACCEL'],
  ['handling', 'HANDLING'],
  ['armor', 'ARMOR'],
] as const;

function effectText(id: UpgradeId, level: number): string {
  const fx = UPGRADE_EFFECTS;
  switch (id) {
    case 'engine':
      return `Top speed ${pct(fx.engine.speed * level)}  ·  Acceleration ${pct(fx.engine.accel * level)}`;
    case 'tires':
      return `Grip ${pct(fx.tires.grip * level)}  ·  Steering ${pct(fx.tires.steer * level)}  ·  Rough-ground drag -${Math.round(fx.tires.offroad * level * 100)}%`;
    case 'armor':
      return `Hit points ${pct(fx.armor.hp * level)}  ·  Damage taken -${(fx.armor.reduction * level * 100).toFixed(1).replace('.0', '')}%`;
  }
}

/** One line about a weapon: what it does to a car, how much there is of it, how fast it comes. */
function weaponLine(id: WeaponId, level: number, infiniteAmmo: boolean): string {
  const st = weaponStats(id, Math.max(1, level));
  const stock = id === 'shield' ? 'Charges' : 'Ammo';
  const parts = [weaponEffect(id, Math.max(1, level)) ?? `Damage ${fmt(st.damage)}`, infiniteAmmo ? `${stock} ∞` : `${stock} ${st.maxAmmo}`];
  if (WEAPONS[id].rapid) parts.push(`${(1 / st.cooldown).toFixed(0)}/s`);
  else if (st.cooldown >= 1.5) parts.push(`reload ${st.cooldown.toFixed(1)}s`);
  return parts.join('  ·  ');
}

export interface GarageOptions {
  /** Practice: everything is owned already, so the screen only chooses which weapons to carry. */
  loadout?: boolean;
  /** In the middle of a practice session: leaving the screen goes back to the race. */
  inRace?: boolean;
  /** The last player to visit in this round of visits: the one who starts the race (or goes back to it). */
  lastPlayer?: number;
}

/**
 * The garage of one player. With several players each visits in turn (`index` is who), and the last one starts the race.
 */
export function createGarageScreen(app: AppApi, track: Track, index = 0, opts: GarageOptions = {}): Screen {
  const champ = app.champ();
  const rules = app.rules();
  const loadout = opts.loadout ?? false;
  const inRace = opts.inRace ?? false;
  const player = champ.players[index]!;
  /** A hardcore season (and its kill switch is on): damage stays with the car, and repairs are sold here. */
  const hardcore = champ.hardcore === true && app.features().hardcore && !rules;
  const many = champ.players.length > 1;
  const last = index >= (opts.lastPlayer ?? champ.players.length - 1);
  const menu = new Menu((k) => app.sfx(k));
  const refreshers: (() => void)[] = [];
  const refreshAll = (): void => refreshers.forEach((fn) => fn());
  const weaponRows = new Map<number, WeaponId>();
  /** Played with fingers: the weapons fire from buttons on the screen, and there are no keys to name. */
  const touch = app.touchOn();
  /** What this player's front, rear and drop controls are called. */
  const keyOf = (action: SlotId): string => app.controlLabels(index)[action];
  /** The key (or button) that lights the nitro. */
  const nitroKey = (): string => app.controlLabels(index).nitro;
  /** The key (or button) that makes the turbo jump. */
  const jumpKey = (): string => app.controlLabels(index).jump;
  /** A slot as the player sees it: its name and the key that fires it. */
  const slotText = (slot: SlotId): string => (touch ? SLOT_NAMES[slot] : `${SLOT_NAMES[slot]} (${keyOf(slot)})`);
  /** A slot on a badge: the key that fires it, then its name. */
  const slotBadge = (slot: SlotId): string => (touch ? SLOT_NAMES[slot] : `${keyOf(slot)} ${SLOT_NAMES[slot]}`);

  const toastEl = h('div', { class: 'toast' });
  let toastTimer = 0;
  const toast = (msg: string): void => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2600);
  };
  /** The line of keys under the garage: it follows the player's own keys, which they can change from here. */
  const hintEl = h('p', { class: 'hint kbd' });
  refreshers.push(() => {
    hintEl.textContent = `↑ ↓ select  ·  ENTER ${loadout ? 'mount' : 'buy / upgrade'}  ·  ${keyOf('front')} mount front  ·  ${keyOf('rear')} mount rear  ·  ${keyOf('mine')} mount drop`;
  });

  const moneyEl = h('div', { class: 'money' });
  const theme = THEMES[track.theme];
  const laps = raceLaps(track, rules);

  /* ------------------------------------------------------------- car panel */

  const preview = h('img', { class: 'car-preview small', alt: 'Your car' });
  const carName = h('h3', { class: 'car-name' });
  const statsEl = h('div', { class: 'stats' });
  const tipEl = h('p', { class: 'setup-tip' });
  const loadoutEl = h('div', { class: 'loadout' });

  const statRow = (label: string, value: string, ratio: number): HTMLElement =>
    h('div', { class: 'stat' }, h('span', null, label), h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(Math.min(1, ratio) * 100)}%` })), h('b', null, value));

  refreshers.push(() => {
    const spec = buildSpec(player.modelId, player.upgrades);
    // How tightly the car can still turn at top speed; speed without grip is what makes cars hard to keep on the road.
    const control = Math.round(clamp(((spec.grip * 0.92) / spec.topSpeed - 1) / 1.2 * 9 + 1, 1, 10) * 10) / 10;
    preview.src = carPreviewUrl(player.modelId, player.color, 1, 360, player.wheels);
    carName.textContent = `${CAR_MODELS[player.modelId].name}`;
    clear(statsEl);
    statsEl.append(
      statRow('TOP SPEED', `${Math.round(spec.topSpeed * 0.45)} km/h`, spec.topSpeed / 800),
      statRow('ACCELERATION', `${Math.round(spec.accel)}`, spec.accel / 900),
      statRow('GRIP', `${Math.round(spec.grip)}`, spec.grip / 1700),
      statRow('CONTROL', control.toFixed(1), control / 10),
      statRow('ARMOR', hardcore ? `${Math.round(spec.maxHp * conditionOf(player))} / ${Math.round(spec.maxHp)} HP` : `${Math.round(spec.maxHp)} HP`, (hardcore ? spec.maxHp * conditionOf(player) : spec.maxHp) / 400),
    );
    tipEl.textContent = control < 5.5 ? 'Fast but hard to keep on the road. Tires add grip, which is what keeps a quick car under control.' : '';
    tipEl.style.display = control < 5.5 ? '' : 'none';
    clear(loadoutEl);
    const chip = (key: string, label: string, id: WeaponId): HTMLElement =>
      h('div', { class: 'chip' }, h('kbd', null, key), h('span', null, label), h('img', { src: weaponIconUrl(id, 40), alt: '' }), h('b', null, `${WEAPONS[id].name} L${player.weapons[id]}`));
    loadoutEl.append(...SLOT_ORDER.map((slot) => chip(keyOf(slot), SLOT_NAMES[slot], player[slot])));
    loadoutEl.append(
      h(
        'div',
        { class: 'chip' },
        h('kbd', null, nitroKey()),
        h('span', null, 'NITRO'),
        h('img', { src: equipmentIconUrl('nitro', 40), alt: '' }),
        h('b', null, loadout ? '∞' : `${player.nitro} / ${MAX_NITRO}`),
      ),
      h(
        'div',
        { class: 'chip' },
        h('kbd', null, jumpKey()),
        h('span', null, 'JUMP'),
        h('img', { src: equipmentIconUrl('jump', 40), alt: '' }),
        h('b', null, loadout ? '∞' : `${player.jumps} / ${MAX_JUMPS}`),
      ),
    );
    moneyEl.textContent = money(player.money);
  });

  const mapCanvas = h('canvas', { class: 'track-preview', width: 360, height: 200 });
  drawTrackPreview(mapCanvas, track);
  const deathRace = isDeathRace(rules, champ.players.length);
  const heading = rules ? (rules.practice ? 'PRACTICE' : deathRace ? 'DEATH RACE' : 'SINGLE RACE') : `RACE ${champ.round + 1} OF ${champ.totalRaces}`;
  const raceInfo = [
    theme.name,
    rules?.practice ? 'endless' : `${laps} laps`,
    `${(track.length * 0.09 / 1000).toFixed(1)} km`,
    ...(rules?.mode === 'race' ? [`${rules.cars} cars`] : []),
    ...(rules?.mode === 'race' && rules.wrecks === 'out' ? ['wrecks are OUT'] : []),
    ...(track.width !== 'normal' ? [`${TRACK_WIDTHS[track.width].name} ROAD`] : []),
    ...(hardcore ? ['HARDCORE'] : []),
  ];
  const code = app.trackCode();
  const raceCard = h(
    'div',
    { class: 'race-card' },
    h('div', { class: 'race-round' }, heading),
    mapCanvas,
    h('div', { class: 'race-name' }, track.name),
    h('div', { class: 'race-info' }, raceInfo.join('  ·  ')),
    code ? h('div', { class: 'race-code' }, `TRACK CODE  ${code}`) : null,
  );

  /* ----------------------------------------------------------------- shop */

  const list = h('div', { class: 'shop-list' });

  const startLabel = last ? (inRace ? 'BACK TO PRACTICE' : loadout ? 'START PRACTICE' : 'START RACE') : 'DONE';
  const startSub = last ? (inRace ? 'carry on ▶' : `${track.name} ▶`) : `${champ.players[index + 1]!.name} is next ▶`;
  const startBtn = h(
    'button',
    { class: 'btn big primary', type: 'button' },
    h('span', { class: 'btn-label' }, startLabel),
    h('span', { class: 'btn-sub' }, startSub),
  );
  list.append(startBtn);
  menu.add({
    el: startBtn,
    onActivate: () => {
      app.sfx('select');
      app.garageDone(index);
    },
  });

  // The keys can be changed right here, before the race, without leaving for the main menu: the controls open over the garage
  // (on this player's keys) and the garage is as it was when they close. A game played with fingers has none to change.
  if (!touch) {
    const controlsBtn = h(
      'button',
      { class: 'btn', type: 'button' },
      h('span', { class: 'btn-label' }, 'CONTROLS'),
      h('span', { class: 'btn-sub' }, many ? `P${index + 1}'s keys and game pad` : 'your keys and game pad'),
    );
    list.append(controlsBtn);
    menu.add({
      el: controlsBtn,
      onActivate: () => {
        app.sfx('select');
        app.openControls(index);
      },
    });
  }

  if (!loadout && hardcore) {
    list.append(h('h3', { class: 'section' }, 'WORKSHOP'));
    const repairEffect = h('div', { class: 'row-effect' });
    const repairLevel = h('div', { class: 'row-level' });
    const repairPrice = h('div', { class: 'price' });
    const repairRow = h(
      'div',
      { class: 'shop-row upgrade' },
      h('img', { class: 'row-icon', src: upgradeIconUrl('armor', 56), alt: '' }),
      h('div', { class: 'row-title' }, 'REPAIR', repairLevel),
      repairEffect,
      repairPrice,
    );
    list.append(repairRow);
    menu.add({
      el: repairRow,
      onActivate: () => {
        const offer = repairOffer(player);
        if (offer.kind === 'sound') {
          app.sfx('error');
          toast('The car is as good as new');
        } else if (buyRepair(player)) {
          app.sfx('buy');
          app.save();
          toast(`Repaired: armor ${Math.round(conditionOf(player) * 100)}%`);
          refreshAll();
        } else {
          app.sfx('error');
          toast(`You need ${money(offer.cost - player.money)} more`);
        }
      },
    });
    refreshers.push(() => {
      const have = conditionOf(player);
      const full = Math.round(buildSpec(player.modelId, player.upgrades).maxHp);
      clear(repairLevel);
      repairLevel.append(pips(Math.round(have * 4), 4));
      repairEffect.textContent = `Hardcore: damage stays with the car until it is repaired.  Armor ${Math.round(have * 100)}%  (${Math.round(full * have)} of ${full} HP)`;
      const offer = repairOffer(player);
      repairPrice.textContent = offer.kind === 'sound' ? 'AS NEW' : `+${Math.round((offer.to - have) * 100)}% · ${money(offer.cost)}`;
      repairPrice.className = offer.kind === 'sound' ? 'price max' : player.money < offer.cost ? 'price cant' : 'price';
    });
  }

  if (!loadout) {
    list.append(h('h3', { class: 'section' }, 'CAR UPGRADES'));
    for (const id of UPGRADE_ORDER) {
      const def = UPGRADES[id];
      const effect = h('div', { class: 'row-effect' });
      const levelEl = h('div', { class: 'row-level' });
      const priceEl = h('div', { class: 'price' });
      const el = h(
        'div',
        { class: 'shop-row upgrade' },
        h('img', { class: 'row-icon', src: upgradeIconUrl(id, 56), alt: '' }),
        h('div', { class: 'row-title' }, def.name, levelEl),
        effect,
        priceEl,
      );
      list.append(el);
      menu.add({
        el,
        onActivate: () => {
          const cost = upgradeCost(player, id);
          if (cost === null) {
            app.sfx('error');
            toast(`${def.name} is already at the maximum level`);
          } else if (buyUpgrade(player, id)) {
            app.sfx('buy');
            app.save();
            toast(`${def.name} upgraded to level ${player.upgrades[id]}`);
            refreshAll();
          } else {
            app.sfx('error');
            toast(`You need ${money(cost - player.money)} more`);
          }
        },
      });
      refreshers.push(() => {
        const lvl = player.upgrades[id];
        effect.textContent = lvl === 0 ? def.blurb : effectText(id, lvl);
        clear(levelEl);
        levelEl.append(pips(lvl, MAX_UPGRADE_LEVEL));
        const cost = upgradeCost(player, id);
        priceEl.textContent = cost === null ? 'MAX' : `UPGRADE ${money(cost)}`;
        priceEl.className = cost === null ? 'price max' : player.money < cost ? 'price cant' : 'price';
      });
    }
  }

  if (!loadout) {
    list.append(h('h3', { class: 'section' }, 'DEALERSHIP'));
    let shown = Math.max(0, CAR_MODEL_ORDER.indexOf(player.modelId));
    const dealerIcon = h('img', { class: 'row-icon', alt: '' });
    const dealerName = h('span', { class: 'dealer-name' });
    const dealerEffect = h('div', { class: 'row-effect' });
    const dealerPrice = h('div', { class: 'price' });
    const refreshDealer = (): void => {
      const id = CAR_MODEL_ORDER[shown]!;
      const model = CAR_MODELS[id];
      const mine = CAR_MODELS[player.modelId].stats;
      dealerIcon.src = carPreviewUrl(id, player.color, 1, 120, player.wheels);
      dealerName.textContent = model.name;
      clear(dealerEffect);
      dealerEffect.append(
        model.blurb,
        h(
          'div',
          { class: 'deltas' },
          ...RATINGS.map(([key, label]) => {
            const gap = model.stats[key] - mine[key];
            return h('span', null, `${label} ${model.stats[key]}`, gap === 0 ? null : h('b', { class: gap > 0 ? 'up' : 'down' }, gap > 0 ? ` ▲${gap}` : ` ▼${-gap}`));
          }),
        ),
      );
      const offer = carOffer(player, id);
      dealerPrice.textContent = offer.kind === 'owned' ? 'YOUR CAR' : `SWAP ${money(offer.cost)}`;
      dealerPrice.className = offer.kind === 'owned' ? 'price max' : player.money < offer.cost ? 'price cant' : 'price';
    };
    const browse = (dir: number): void => {
      shown = (shown + dir + CAR_MODEL_ORDER.length) % CAR_MODEL_ORDER.length;
      app.sfx('move');
      refreshDealer();
    };
    const arrow = (dir: number, glyph: string): HTMLElement =>
      h(
        'button',
        {
          class: 'arrow',
          type: 'button',
          tabindex: -1,
          onclick: (e: Event) => {
            e.stopPropagation();
            browse(dir);
            (e.currentTarget as HTMLElement).blur();
          },
        },
        glyph,
      );
    const dealerRow = h('div', { class: 'shop-row upgrade dealer' }, dealerIcon, h('div', { class: 'row-title' }, 'CAR', arrow(-1, '◀'), dealerName, arrow(1, '▶')), dealerEffect, dealerPrice);
    list.append(dealerRow);
    menu.add({
      el: dealerRow,
      onLeft: () => browse(-1),
      onRight: () => browse(1),
      onActivate: () => {
        const id = CAR_MODEL_ORDER[shown]!;
        const offer = carOffer(player, id);
        if (offer.kind === 'owned') {
          app.sfx('error');
          toast(`The ${CAR_MODELS[id].name} is the car you drive already`);
        } else if (buyCar(player, id)) {
          app.sfx('buy');
          app.save();
          toast(`${CAR_MODELS[id].name} is yours, with everything you had fitted to the old car`);
          refreshAll();
        } else {
          app.sfx('error');
          toast(`You need ${money(offer.cost - player.money)} more`);
        }
      },
    });
    refreshers.push(refreshDealer);
  }

  if (!loadout) {
    list.append(h('h3', { class: 'section' }, 'SPECIAL EQUIPMENT'));

    const wheelsEffect = h('div', { class: 'row-effect' }, EQUIPMENT.wheels.blurb);
    const wheelsLevel = h('div', { class: 'row-level' });
    const wheelsPrice = h('div', { class: 'price' });
    const wheelsRow = h(
      'div',
      { class: 'shop-row upgrade' },
      h('img', { class: 'row-icon', src: equipmentIconUrl('wheels', 56, SPECIAL_RIM_COLOR), alt: '' }),
      h('div', { class: 'row-title' }, EQUIPMENT.wheels.name, wheelsLevel),
      wheelsEffect,
      wheelsPrice,
    );
    list.append(wheelsRow);
    menu.add({
      el: wheelsRow,
      onActivate: () => {
        const offer = wheelsOffer(player);
        if (offer.kind === 'owned') {
          app.sfx('error');
          toast('You already have the all-terrain wheels');
        } else if (buyWheels(player)) {
          app.sfx('buy');
          app.save();
          toast('All-terrain wheels fitted: the ground never slows you down now');
          refreshAll();
        } else {
          app.sfx('error');
          toast(`You need ${money(offer.cost - player.money)} more`);
        }
      },
    });
    refreshers.push(() => {
      const offer = wheelsOffer(player);
      clear(wheelsLevel);
      if (offer.kind === 'buy') wheelsLevel.append(h('span', { class: 'unowned' }, 'NOT OWNED'));
      wheelsPrice.textContent = offer.kind === 'owned' ? 'OWNED' : `BUY ${money(offer.cost)}`;
      wheelsPrice.className = offer.kind === 'owned' ? 'price max' : player.money < offer.cost ? 'price cant' : 'price';
    });

    const nitroEffect = h('div', { class: 'row-effect' });
    const nitroLevel = h('div', { class: 'row-level' });
    const nitroPrice = h('div', { class: 'price' });
    const nitroRow = h(
      'div',
      { class: 'shop-row upgrade' },
      h('img', { class: 'row-icon', src: equipmentIconUrl('nitro', 56), alt: '' }),
      h('div', { class: 'row-title' }, EQUIPMENT.nitro.name, nitroLevel),
      nitroEffect,
      nitroPrice,
    );
    list.append(nitroRow);
    menu.add({
      el: nitroRow,
      onActivate: () => {
        const offer = nitroOffer(player);
        if (offer.kind === 'full') {
          app.sfx('error');
          toast(`You can only carry ${MAX_NITRO} canisters of nitro`);
        } else if (buyNitro(player)) {
          app.sfx('buy');
          app.save();
          toast(`Nitro bought: ${player.nitro} of ${MAX_NITRO} canisters`);
          refreshAll();
        } else {
          app.sfx('error');
          toast(`You need ${money(offer.cost - player.money)} more`);
        }
      },
    });
    refreshers.push(() => {
      const offer = nitroOffer(player);
      nitroEffect.textContent = `${EQUIPMENT.nitro.blurb}  ·  ${touch ? 'tap NITRO' : `press ${nitroKey()}`}`;
      clear(nitroLevel);
      nitroLevel.append(pips(player.nitro, MAX_NITRO));
      nitroPrice.textContent = offer.kind === 'full' ? 'FULL' : `BUY 1 · ${money(offer.cost)}`;
      nitroPrice.className = offer.kind === 'full' ? 'price max' : player.money < offer.cost ? 'price cant' : 'price';
    });

    const jumpEffect = h('div', { class: 'row-effect' });
    const jumpLevel = h('div', { class: 'row-level' });
    const jumpPrice = h('div', { class: 'price' });
    const jumpRow = h(
      'div',
      { class: 'shop-row upgrade' },
      h('img', { class: 'row-icon', src: equipmentIconUrl('jump', 56), alt: '' }),
      h('div', { class: 'row-title' }, EQUIPMENT.jump.name, jumpLevel),
      jumpEffect,
      jumpPrice,
    );
    list.append(jumpRow);
    menu.add({
      el: jumpRow,
      onActivate: () => {
        const offer = jumpOffer(player);
        if (offer.kind === 'full') {
          app.sfx('error');
          toast(`You can only carry ${MAX_JUMPS} turbo jumps`);
        } else if (buyJump(player)) {
          app.sfx('buy');
          app.save();
          toast(`Turbo jump bought: ${player.jumps} of ${MAX_JUMPS}`);
          refreshAll();
        } else {
          app.sfx('error');
          toast(`You need ${money(offer.cost - player.money)} more`);
        }
      },
    });
    refreshers.push(() => {
      const offer = jumpOffer(player);
      jumpEffect.textContent = `${EQUIPMENT.jump.blurb}  ·  ${touch ? 'tap JUMP' : `press ${jumpKey()}`}`;
      clear(jumpLevel);
      jumpLevel.append(pips(player.jumps, MAX_JUMPS));
      jumpPrice.textContent = offer.kind === 'full' ? 'FULL' : `BUY 1 · ${money(offer.cost)}`;
      jumpPrice.className = offer.kind === 'full' ? 'price max' : player.money < offer.cost ? 'price cant' : 'price';
    });
  }

  list.append(h('h3', { class: 'section' }, loadout ? 'CHOOSE YOUR WEAPONS' : 'WEAPONS'));
  for (const id of WEAPON_ORDER) {
    const def = WEAPONS[id];
    const stats = h('div', { class: 'row-effect' });
    const levelEl = h('div', { class: 'row-level' });
    const priceEl = h('div', { class: 'price' });
    const badges = h('div', { class: 'badges' });
    const badgeFor = (slot: SlotId): HTMLElement | null =>
      !def.mounts.includes(slot)
        ? null
        : h(
            'button',
            {
              class: 'badge',
              type: 'button',
              tabindex: -1,
              onclick: (e: Event) => {
                e.stopPropagation();
                mount(slot, id);
                (e.currentTarget as HTMLElement).blur();
              },
            },
            slotBadge(slot),
          );
    const slotBadges = SLOT_ORDER.map((slot) => ({ slot, badge: badgeFor(slot) }));
    for (const { badge } of slotBadges) if (badge) badges.append(badge);
    const el = h(
      'div',
      { class: 'shop-row weapon' },
      h('img', { class: 'row-icon', src: weaponIconUrl(id, 56), alt: '' }),
      h('div', { class: 'row-title' }, def.name, levelEl),
      stats,
      badges,
      loadout ? null : priceEl,
    );
    list.append(el);
    const item = menu.add({
      el,
      onActivate: () => {
        if (loadout) {
          autoMount(id);
          return;
        }
        const offer = weaponOffer(player, id);
        if (offer.kind === 'max') {
          app.sfx('error');
          toast(`${def.name} is already at the maximum level`);
          return;
        }
        const wasOwned = player.weapons[id] > 0;
        if (!buyOrUpgradeWeapon(player, id)) {
          app.sfx('error');
          toast(`You need ${money(offer.cost - player.money)} more`);
          return;
        }
        app.sfx('buy');
        let message = wasOwned ? `${def.name} upgraded to level ${player.weapons[id]}` : `${def.name} purchased`;
        if (!wasOwned && id === 'shield') {
          // A shield doesn't replace a gun on its own: where it goes is for the player to say.
          message += touch ? ': mount it with the FRONT, REAR or DROP badge' : `: mount it with ${keyOf('front')}, ${keyOf('rear')} or ${keyOf('mine')}`;
        } else if (!wasOwned) {
          if (canMount(player, 'front', id) && player.front === 'gun') {
            equipWeapon(player, 'front', id);
            message += ` and mounted on ${slotText('front')}`;
          } else if (canMount(player, 'rear', id) && player.rear === 'gun') {
            equipWeapon(player, 'rear', id);
            message += ` and mounted on ${slotText('rear')}`;
          }
        }
        app.save();
        toast(message);
        refreshAll();
      },
    });
    weaponRows.set(menu.items.indexOf(item), id);
    refreshers.push(() => {
      const lvl = player.weapons[id];
      stats.textContent = lvl === 0 ? def.blurb : weaponLine(id, lvl, loadout);
      clear(levelEl);
      levelEl.append(lvl === 0 ? h('span', { class: 'unowned' }, 'NOT OWNED') : pips(lvl, MAX_WEAPON_LEVEL));
      const offer = weaponOffer(player, id);
      priceEl.textContent = offer.kind === 'max' ? 'MAX' : `${offer.kind === 'buy' ? 'BUY' : 'UPGRADE'} ${money(offer.cost)}`;
      priceEl.className = offer.kind === 'max' ? 'price max' : player.money < offer.cost ? 'price cant' : 'price';
      for (const { slot, badge } of slotBadges) {
        if (!badge) continue;
        badge.textContent = slotBadge(slot);
        badge.classList.toggle('on', player[slot] === id);
        badge.classList.toggle('off', lvl === 0);
      }
    });
  }

  const menuBtn = h('button', { class: 'btn', type: 'button' }, 'MAIN MENU');
  list.append(menuBtn);
  menu.add({
    el: menuBtn,
    onActivate: () => {
      app.sfx('back');
      app.toTitle();
    },
  });

  function mount(slot: SlotId, id: WeaponId): void {
    if (equipWeapon(player, slot, id)) {
      app.sfx('select');
      app.save();
      toast(`${WEAPONS[id].name} mounted on ${slotText(slot)}`);
      refreshAll();
    } else {
      app.sfx('error');
      toast(player.weapons[id] > 0 ? `${WEAPONS[id].name} cannot be mounted there` : `Buy ${WEAPONS[id].name} first`);
    }
  }

  /** Practice has no shop, so ENTER on a weapon mounts it: on the first place it fits and is not on yet (front, rear, then the drop key). */
  function autoMount(id: WeaponId): void {
    const slots = SLOT_ORDER.filter((slot) => canMount(player, slot, id));
    const slot = slots.find((s) => player[s] !== id) ?? slots[0];
    if (slot) mount(slot, id);
  }

  refreshAll();

  const title = loadout ? 'LOADOUT' : 'GARAGE';
  const el = h(
    'div',
    { class: 'screen garage' },
    h(
      'div',
      { class: 'panel full' },
      h(
        'div',
        { class: 'garage-head' },
        h(
          'h2',
          null,
          title,
          many ? h('span', { class: 'garage-player' }, h('span', { class: 'swatch', style: `background:${player.color}` }), `P${index + 1} · ${player.name}`) : null,
        ),
        loadout ? null : h('div', { class: 'head-right' }, h('span', { class: 'label' }, 'CASH'), moneyEl),
      ),
      h(
        'div',
        { class: 'garage-body' },
        h('aside', { class: 'car-panel' }, preview, carName, statsEl, tipEl, loadoutEl, raceCard),
        h('section', { class: 'shop' }, list),
      ),
      h(
        'div',
        { class: 'footer' },
        toastEl,
        hintEl,
      ),
    ),
  );

  return {
    el,
    // Back from the controls: the keys on the screen (the chips, the badges, the hint) are the ones the player has now.
    onResume: refreshAll,
    onAction: (action: Action) => {
      if (action === 'front' || action === 'rear' || action === 'mine') {
        const id = weaponRows.get(menu.index);
        if (id) mount(action, id);
        else {
          app.sfx('error');
          toast('Select a weapon first');
        }
        return true;
      }
      if (action === 'pause') {
        app.sfx('back');
        // In the middle of a practice session ESC goes straight back to the race, whoever's turn it was.
        if (inRace) app.garageDone(opts.lastPlayer ?? champ.players.length - 1);
        else app.toTitle();
        return true;
      }
      return menu.handle(action);
    },
  };
}
