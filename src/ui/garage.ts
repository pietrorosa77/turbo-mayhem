import type { Action } from '../core/input';
import { clamp } from '../core/math';
import { buildSpec } from '../game/car';
import {
  buyOrUpgradeWeapon,
  buyUpgrade,
  canMount,
  equipWeapon,
  raceLaps,
  upgradeCost,
  weaponOffer,
} from '../game/championship';
import {
  CAR_MODELS,
  MAX_UPGRADE_LEVEL,
  MAX_WEAPON_LEVEL,
  THEMES,
  UPGRADES,
  UPGRADE_EFFECTS,
  UPGRADE_ORDER,
  WEAPONS,
  WEAPON_ORDER,
  weaponStats,
  type SlotId,
  type UpgradeId,
  type WeaponId,
} from '../game/data';
import type { Track } from '../game/track';
import { drawTrackPreview } from '../render/preview';
import { carPreviewUrl, upgradeIconUrl, weaponIconUrl } from '../render/sprites';
import { clear, h, money, pips } from './dom';
import { Menu } from './menu';
import type { AppApi, Screen } from './types';

const pct = (v: number): string => `+${Math.round(v * 100)}%`;
const fmt = (n: number): string => (n < 10 ? n.toFixed(1) : String(Math.round(n)));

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
  const def = WEAPONS[id];
  const st = weaponStats(id, Math.max(1, level));
  const parts = [def.effect ?? `Damage ${fmt(st.damage)}`, infiniteAmmo ? 'Ammo ∞' : `Ammo ${st.maxAmmo}`];
  if (def.rapid) parts.push(`${(1 / st.cooldown).toFixed(0)}/s`);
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
  const many = champ.players.length > 1;
  const last = index >= (opts.lastPlayer ?? champ.players.length - 1);
  const menu = new Menu((k) => app.sfx(k));
  const refreshers: (() => void)[] = [];
  const refreshAll = (): void => refreshers.forEach((fn) => fn());
  const weaponRows = new Map<number, WeaponId>();
  /** What this player's front, rear and mine controls are called. */
  const keyOf = (action: 'front' | 'rear' | 'mine'): string => app.controlLabels(index)[action];

  const toastEl = h('div', { class: 'toast' });
  let toastTimer = 0;
  const toast = (msg: string): void => {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2600);
  };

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
    preview.src = carPreviewUrl(player.modelId, player.color, 1, 360);
    carName.textContent = `${CAR_MODELS[player.modelId].name}`;
    clear(statsEl);
    statsEl.append(
      statRow('TOP SPEED', `${Math.round(spec.topSpeed * 0.45)} km/h`, spec.topSpeed / 800),
      statRow('ACCELERATION', `${Math.round(spec.accel)}`, spec.accel / 900),
      statRow('GRIP', `${Math.round(spec.grip)}`, spec.grip / 1700),
      statRow('CONTROL', control.toFixed(1), control / 10),
      statRow('ARMOR', `${Math.round(spec.maxHp)} HP`, spec.maxHp / 400),
    );
    tipEl.textContent = control < 5.5 ? 'Fast but hard to keep on the road. Tires add grip, which is what keeps a quick car under control.' : '';
    tipEl.style.display = control < 5.5 ? '' : 'none';
    clear(loadoutEl);
    const chip = (key: string, label: string, id: WeaponId): HTMLElement =>
      h('div', { class: 'chip' }, h('kbd', null, key), h('span', null, label), h('img', { src: weaponIconUrl(id, 40), alt: '' }), h('b', null, `${WEAPONS[id].name} L${player.weapons[id]}`));
    loadoutEl.append(chip(keyOf('front'), 'FRONT', player.front), chip(keyOf('rear'), 'REAR', player.rear), chip(keyOf('mine'), 'MINES', 'mine'));
    moneyEl.textContent = money(player.money);
  });

  const mapCanvas = h('canvas', { class: 'track-preview', width: 360, height: 200 });
  drawTrackPreview(mapCanvas, track);
  const heading = rules ? (rules.practice ? 'PRACTICE' : 'SINGLE RACE') : `RACE ${champ.round + 1} OF ${champ.totalRaces}`;
  const raceCard = h(
    'div',
    { class: 'race-card' },
    h('div', { class: 'race-round' }, heading),
    mapCanvas,
    h('div', { class: 'race-name' }, track.name),
    h('div', { class: 'race-info' }, `${theme.name}  ·  ${rules?.practice ? 'endless' : `${laps} laps`}  ·  ${(track.length * 0.09 / 1000).toFixed(1)} km`),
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

  list.append(h('h3', { class: 'section' }, loadout ? 'CHOOSE YOUR WEAPONS' : 'WEAPONS'));
  for (const id of WEAPON_ORDER) {
    const def = WEAPONS[id];
    const stats = h('div', { class: 'row-effect' });
    const levelEl = h('div', { class: 'row-level' });
    const priceEl = h('div', { class: 'price' });
    const badges = h('div', { class: 'badges' });
    const badgeFor = (slot: SlotId, key: string, label: string): HTMLElement =>
      h(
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
        `${key} ${label}`,
      );
    const frontBadge = def.mounts.includes('front') ? badgeFor('front', keyOf('front'), 'FRONT') : null;
    const rearBadge = def.mounts.includes('rear') ? badgeFor('rear', keyOf('rear'), 'REAR') : null;
    const mineBadge = def.mounts.includes('mine') ? h('span', { class: 'badge on static' }, `${keyOf('mine')} MINES`) : null;
    if (frontBadge) badges.append(frontBadge);
    if (rearBadge) badges.append(rearBadge);
    if (mineBadge) badges.append(mineBadge);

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
        if (!wasOwned) {
          if (canMount(player, 'front', id) && player.front === 'gun') {
            equipWeapon(player, 'front', id);
            message += ` and mounted on FRONT (${keyOf('front')})`;
          } else if (canMount(player, 'rear', id) && player.rear === 'gun') {
            equipWeapon(player, 'rear', id);
            message += ` and mounted on REAR (${keyOf('rear')})`;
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
      for (const [badge, slot] of [[frontBadge, 'front'], [rearBadge, 'rear']] as const) {
        if (!badge) continue;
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
      toast(`${WEAPONS[id].name} mounted on ${slot === 'front' ? `FRONT (${keyOf('front')})` : `REAR (${keyOf('rear')})`}`);
      refreshAll();
    } else {
      app.sfx('error');
      toast(player.weapons[id] > 0 ? `${WEAPONS[id].name} cannot be mounted there` : `Buy ${WEAPONS[id].name} first`);
    }
  }

  /** Practice has no shop, so ENTER on a weapon mounts it: front first, then rear if it was already in front. */
  function autoMount(id: WeaponId): void {
    const slots = (['front', 'rear'] as const).filter((slot) => canMount(player, slot, id));
    const slot = slots.find((s) => player[s] !== id) ?? slots[0];
    if (!slot) {
      app.sfx('error');
      toast(`${WEAPONS[id].name} is always on the ${keyOf('mine')} key`);
      return;
    }
    mount(slot, id);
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
        h('p', { class: 'hint' }, `↑ ↓ select  ·  ENTER ${loadout ? 'mount' : 'buy / upgrade'}  ·  ${keyOf('front')} mount front  ·  ${keyOf('rear')} mount rear`),
      ),
    ),
  );

  return {
    el,
    onAction: (action: Action) => {
      if (action === 'front' || action === 'rear') {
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
