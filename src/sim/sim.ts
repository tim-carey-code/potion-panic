import { ENEMIES } from '../content/enemies';
import { PASSIVE_IDS } from '../content/passives';
import { BOUNCE, DELIVERIES, ELEMENTS, MODIFIERS, TRAP, recipeId, reactionFor } from '../content/potions';
import {
  BOLT_SPEED, BOMB_FLIGHT, BOSS_AT, CHAIN, CROSS_PRESSURE_AT, CRYSTAL, FLOOR, GLOOP, LAST_CALL, OPENING, PATCH, SWEEP_AT, PLAYER, ROUND_TICKS, SCHEDULE,
  SPAWN, TPS, sec,
} from './constants';
import { maybeDraft } from './draft';
import { damageBoss, spawnBoss, tickBoss } from './boss';
import { BOSS } from './constants';
import { hostileDamage, moveBullets, moveEnemies } from './enemies';
import { clampFloor, within } from './floor';
import { maxHearts } from './health';
export { maxHearts };
import { popChains, startChain } from './reactions/chains';
import { addPatch, collectGroup, findTarget } from './reactions/patches';
import { nextRandom } from './rng';
import { applyElement, damageEnemy, tickStatuses } from './status';
import type { Enemy, EnemyKind, Flask, GameEvent, Input, Patch, Potion, Shot, State, Trap } from './types';

export function createState(seed: number): State {
  return {
    seed,
    rng: seed >>> 0,
    draftRng: (seed ^ 0x5eed5eed) >>> 0,
    tick: 0,
    nextId: 1,
    player: {
      x: 240, y: 150, hearts: PLAYER.hearts, invuln: 0, vx: 0, vy: 0,
      dashLeft: 0, dashCooldown: 0, dashX: 1, dashY: 0, faceX: 1, faceY: 0,
      cooldownA: 0, cooldownB: 0, specsReady: true, specsRefreshAt: 0,
    },
    flasks: [
      { element: 'slime', delivery: 'bomb', modifier: null },
      { element: 'lightning', delivery: 'bolt', modifier: null },
    ],
    passives: Object.fromEntries(PASSIVE_IDS.map((id) => [id, 0])) as State['passives'],
    enemies: [],
    shots: [],
    patches: [],
    chains: [],
    hazards: [],
    crystals: [],
    hearts: [],
    traps: [],
    bullets: [],
    vents: [],
    spawnBudget: 0,
    groupSize: 2,
    xp: 0,
    draft: null,
    draftsTaken: 0,
    rerolls: 0,
    bags: { socket: [], passive: [] },
    score: { kills: 0, chains: 0, hearts: 0, skips: 0, xp: 0, boss: 0, time: 0 },
    kills: 0,
    discovered: [],
    bestChain: 0,
    chainsTriggered: 0,
    crewCount: 0,
    hurtBy: null,
    boss: null,
    outcome: null,
  };
}

export const totalScore = (s: State) => Object.values(s.score).reduce((a, b) => a + b, 0);


interface ChildScale { scaleDamage?: number; scaleSize?: number }

/**
 * The recipe a flask would throw right now. Child options bake a smaller, weaker version into the
 * snapshot, so later drafts never change a projectile already in flight or a trap on the floor.
 */
export function makePotion(
  s: State, flask: { element: Potion['element']; delivery: Potion['delivery']; modifier?: Potion['modifier'] },
  child: ChildScale & { isChild?: boolean } = {},
): Potion {
  const delivery = DELIVERIES[flask.delivery];
  const size = child.scaleSize ?? 1;
  const damage = ELEMENTS[flask.element].damage;
  const lingering = flask.modifier === 'lingering';
  return {
    element: flask.element,
    delivery: flask.delivery,
    modifier: flask.modifier ?? null,
    r: delivery.radius * (1 + 0.15 * s.passives.wide) * size,
    hit: delivery.hit * size,
    damage: child.scaleDamage === undefined ? damage : Math.floor(damage * child.scaleDamage),
    // Thick Syrup adds before Lingering doubles.
    life: (PATCH.life + sec(1) * s.passives.syrup) * (lingering ? MODIFIERS.lingering.lifeMultiplier : 1),
    child: child.isChild ?? false,
  };
}

/** Where a throw at (aimX, aimY) actually lands. */
export function aimPoint(from: { x: number; y: number }, aimX: number, aimY: number) {
  const dx = aimX - from.x;
  const dy = aimY - from.y;
  const k = Math.min(1, PLAYER.reach / (Math.hypot(dx, dy) || 1));
  const point = { x: from.x + dx * k, y: from.y + dy * k };
  clampFloor(point, 0);
  return point;
}

/** One landed potion: direct hits first, then either a new patch or a reaction. */
export function impact(s: State, potion: Potion, x: number, y: number, events: GameEvent[] = []): GameEvent[] {
  const { element } = potion;
  events.push({ type: 'impact', element, x, y, r: potion.r });
  // Heavy Glass boosts the initial direct hit only; children keep their small snapshot.
  const glass = potion.child ? 1 : 1 + 0.2 * s.passives.glass;
  for (const e of s.enemies) {
    if (!within(e, x, y, potion.hit + GLOOP.radius)) continue;
    damageEnemy(s, e, e.shell ? Math.floor((potion.damage * glass) / 2) : Math.floor(potion.damage * glass), events);
    applyElement(s, e, element);
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);
  // The machine's broad base takes direct hits like any monster, but keeps no statuses.
  if (s.boss && within(s.boss, x, y, potion.hit + BOSS.radius)) {
    damageBoss(s, potion.damage * glass, events);
  }

  s.patches = s.patches.filter((p) => p.expires > s.tick);
  const incoming: Patch = {
    id: s.nextId++, element, x, y, r: potion.r, born: s.tick, expires: s.tick + potion.life,
  };
  const target = findTarget(s.patches, incoming);
  if (!target) {
    addPatch(s.patches, incoming);
    events.push({ type: 'patch', element, x, y });
    return events;
  }

  const group = collectGroup(s.patches, target, CHAIN.maxPatches);
  const reserved = new Set(group.map((p) => p.id));
  s.patches = s.patches.filter((p) => !reserved.has(p.id));
  startChain(s, reactionFor(target.element, element)!.id, group.map((p) => ({ x: p.x, y: p.y })), events);
  return events;
}

function movePlayer(s: State, input: Input, events: GameEvent[]) {
  const p = s.player;
  const len = Math.hypot(input.moveX, input.moveY);
  const mx = len ? input.moveX / len : 0;
  const my = len ? input.moveY / len : 0;
  if (len) { p.faceX = mx; p.faceY = my; }
  const speed = PLAYER.speed * (1 + 0.1 * s.passives.shoes);
  p.vx = mx * speed;
  p.vy = my * speed;
  if (input.dash && p.dashCooldown === 0 && p.dashLeft === 0) {
    p.dashLeft = PLAYER.dashTicks;
    p.dashCooldown = Math.max(1, PLAYER.dashCooldown - sec(0.4) * s.passives.soles);
    p.dashX = p.faceX;
    p.dashY = p.faceY;
    events.push({ type: 'dash' });
  }
  if (p.dashLeft > 0) {
    const step = PLAYER.dashDistance / PLAYER.dashTicks;
    p.x += p.dashX * step;
    p.y += p.dashY * step;
  } else {
    p.x += p.vx / TPS;
    p.y += p.vy / TPS;
  }
  clampFloor(p, PLAYER.radius);
}

function launch(
  s: State, flask: 0 | 1, potion: Potion, from: { x: number; y: number }, to: { x: number; y: number },
  split: boolean, skip: number[] = [],
) {
  s.shots.push({
    id: s.nextId++, flask, potion, x: from.x, y: from.y, fromX: from.x, fromY: from.y,
    toX: to.x, toY: to.y, age: 0, split, skip,
  });
}

function throwPotions(s: State, input: Input, events: GameEvent[]) {
  const p = s.player;
  const throwFlask = (slot: 0 | 1) => {
    const flask = s.flasks[slot];
    const aim = slot === 1 && input.sparkAim ? input.sparkAim : { x: input.aimX, y: input.aimY };
    const potion = makePotion(s, flask);
    launch(s, slot, potion, p, aimPoint(p, aim.x, aim.y), flask.modifier === 'split');
    events.push({ type: 'throw', flask: slot });
    // Journal: a recipe counts on its first actual throw this run, even on a miss.
    const id = recipeId(potion);
    if (!s.discovered.includes(id)) {
      s.discovered.push(id);
      events.push({ type: 'discover', id });
    }
    // Quick Cork: −10% per rank.
    return Math.max(1, Math.round(DELIVERIES[flask.delivery].cooldown * (1 - 0.1 * s.passives.cork)));
  };
  if (input.fireA && p.cooldownA === 0) p.cooldownA = throwFlask(0);
  if (input.fireB && p.cooldownB === 0) p.cooldownB = throwFlask(1);
}

/** Fraction along a→b where the segment first comes within r of c, or undefined. */
function sweep(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number) {
  const dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (a === 0 || disc < 0) return undefined;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : undefined;
}

/** The throw's own direction: where it came from toward where it landed. */
function throwDir(s: State, shot: Shot) {
  const dx = shot.toX - shot.fromX, dy = shot.toY - shot.fromY;
  const d = Math.hypot(dx, dy);
  return d
    ? { dirX: dx / d, dirY: dy / d }
    : { dirX: s.player.faceX, dirY: s.player.faceY };
}

function childPotion(parent: Potion, scaleDamage: number, scaleSize: number): Potion {
  return {
    ...parent,
    r: parent.r * scaleSize,
    hit: parent.hit * scaleSize,
    damage: Math.floor(parent.damage * scaleDamage),
    child: true,
  };
}

/** A landed throw's modifier children. Children never make further children. */
function onLanding(s: State, shot: Shot, x: number, y: number, hit: number[], events: GameEvent[]) {
  const { potion } = shot;
  if (potion.delivery === 'trap') {
    placeTrap(s, shot, x, y, events);
    return;
  }
  if (potion.child) return;

  if (potion.modifier === 'bounce') {
    const child = childPotion(potion, BOUNCE.damage, BOUNCE.radius);
    if (potion.delivery === 'bolt') {
      let next: Enemy | undefined;
      for (const e of s.enemies) {
        if (hit.includes(e.id) || !within(e, x, y, BOUNCE.jump)) continue;
        if (!next || Math.hypot(e.x - x, e.y - y) < Math.hypot(next.x - x, next.y - y)) next = e;
      }
      if (next) launch(s, shot.flask, child, { x, y }, { x: next.x, y: next.y }, false, hit);
      return;
    }
    const dir = throwDir(s, shot);
    const to = { x: x + dir.dirX * BOUNCE.hop, y: y + dir.dirY * BOUNCE.hop };
    clampFloor(to, 0);
    launch(s, shot.flask, child, { x, y }, to, false);
    return;
  }

  if (potion.modifier === 'split') {
    const { offset, fan } = MODIFIERS.split;
    const dir = throwDir(s, shot);
    if (potion.delivery === 'bolt') {
      // Two extra bolts on a ±15° fan, past whatever the parent already hit.
      for (const side of [-1, 1]) {
        const a = Math.atan2(dir.dirY, dir.dirX) + side * (fan * Math.PI) / 180;
        launch(s, shot.flask, childPotion(potion, MODIFIERS.split.childDamage, MODIFIERS.split.childRadius),
          { x, y }, { x: x + Math.cos(a) * PLAYER.reach, y: y + Math.sin(a) * PLAYER.reach }, false, hit);
      }
      return;
    }
    // Two small splashes to the left and right of the landing, across the throw.
    for (const side of [-1, 1]) {
      const spot = { x: x - dir.dirY * offset * side, y: y + dir.dirX * offset * side };
      clampFloor(spot, 0);
      impact(s, childPotion(potion, MODIFIERS.split.childDamage, MODIFIERS.split.childRadius), spot.x, spot.y, events);
    }
  }
}

function moveShots(s: State, events: GameEvent[]) {
  const landed: { shot: Shot; x: number; y: number }[] = [];
  for (const shot of s.shots) {
    shot.age++;
    if (shot.potion.delivery !== 'bolt') {
      const t = Math.min(1, shot.age / BOMB_FLIGHT);
      shot.x = shot.fromX + (shot.toX - shot.fromX) * t;
      shot.y = shot.fromY + (shot.toY - shot.fromY) * t;
      if (t === 1) landed.push({ shot, x: shot.toX, y: shot.toY });
      continue;
    }
    const left = Math.hypot(shot.toX - shot.x, shot.toY - shot.y);
    const k = Math.min(1, BOLT_SPEED / TPS / (left || 1));
    const nx = shot.x + (shot.toX - shot.x) * k;
    const ny = shot.y + (shot.toY - shot.y) * k;
    let first: number | undefined;
    const consider = (cx: number, cy: number, r: number) => {
      const t = sweep(shot.x, shot.y, nx, ny, cx, cy, r);
      if (t !== undefined && (first === undefined || t < first)) first = t;
    };
    for (const e of s.enemies) if (!shot.skip.includes(e.id)) consider(e.x, e.y, shot.potion.hit);
    for (const p of s.patches) if (p.element !== shot.potion.element && p.expires > s.tick) consider(p.x, p.y, p.r);
    if (first !== undefined) {
      landed.push({ shot, x: shot.x + (nx - shot.x) * first, y: shot.y + (ny - shot.y) * first });
    } else if (k === 1) {
      landed.push({ shot, x: nx, y: ny });
    }
    shot.x = nx;
    shot.y = ny;
  }
  if (!landed.length) return;
  const done = new Set(landed.map((l) => l.shot.id));
  s.shots = s.shots.filter((shot) => !done.has(shot.id));
  // Flask A resolves before flask B, then by projectile id.
  landed.sort((a, b) => a.shot.flask - b.shot.flask || a.shot.id - b.shot.id);
  for (const { shot, x, y } of landed) {
    const hit = s.enemies.filter((e) => within(e, x, y, shot.potion.hit + GLOOP.radius)).map((e) => e.id);
    if (shot.potion.delivery !== 'trap') impact(s, shot.potion, x, y, events);
    onLanding(s, shot, x, y, hit, events);
  }
}

/** Arming and armed traps wait outside the patch system until they go off. */
function placeTrap(s: State, shot: Shot, x: number, y: number, events: GameEvent[]) {
  const trap: Trap = {
    id: s.nextId++, flask: shot.flask, potion: shot.potion, x, y,
    armedAt: s.tick + TRAP.arm, expiresAt: s.tick + TRAP.arm + TRAP.timeout,
    ...throwDir(s, shot), replanted: false,
  };
  events.push({ type: 'trapArm', x, y });
  // Four per flask; a fifth activates the oldest, wherever it is in its own arming.
  const mine = s.traps.filter((t) => t.flask === trap.flask);
  if (mine.length >= TRAP.cap) detonate(s, mine[0], events);
  s.traps.push(trap);
}

/** The recipe a trap detonates with: 1.5× the thrown damage. */
const trapBlast = (trap: Trap): Potion => ({ ...trap.potion, damage: Math.floor(trap.potion.damage * TRAP.bonus) });

function detonate(s: State, trap: Trap, events: GameEvent[]) {
  s.traps = s.traps.filter((t) => t !== trap);
  impact(s, trapBlast(trap), trap.x, trap.y, events);
  const { potion } = trap;
  if (potion.modifier === 'split' && !potion.child) {
    const { offset, childDamage, childRadius } = MODIFIERS.split;
    // Left and right of the approach.
    for (const side of [-1, 1]) {
      const spot = { x: trap.x - trap.dirY * offset * side, y: trap.y + trap.dirX * offset * side };
      clampFloor(spot, 0);
      impact(s, childPotion(potion, childDamage, childRadius), spot.x, spot.y, events);
    }
  }
  if (potion.modifier === 'bounce' && !trap.replanted) {
    let next: { x: number; y: number } | undefined;
    for (const e of [...s.enemies, ...(s.boss ? [s.boss] : [])]) {
      if (!next || Math.hypot(e.x - trap.x, e.y - trap.y) < Math.hypot(next.x - trap.x, next.y - trap.y)) next = e;
    }
    if (next) {
      // Replant once toward the nearest creature, at the usual smaller, weaker repeat.
      const dx = next.x - trap.x, dy = next.y - trap.y;
      const d = Math.hypot(dx, dy) || 1;
      const spot = { x: trap.x + (dx / d) * BOUNCE.hop, y: trap.y + (dy / d) * BOUNCE.hop };
      clampFloor(spot, 0);
      s.traps.push({
        id: trap.id, flask: trap.flask, potion: childPotion(potion, BOUNCE.damage, BOUNCE.radius),
        x: spot.x, y: spot.y, armedAt: s.tick + TRAP.arm, expiresAt: s.tick + TRAP.arm + TRAP.timeout,
        dirX: dx / d, dirY: dy / d, replanted: true,
      });
    }
  }
}

function tickTraps(s: State, events: GameEvent[]) {
  for (const trap of [...s.traps].sort((a, b) => a.id - b.id)) {
    if (!s.traps.includes(trap)) continue; // a capped trap may have gone off already
    if (s.tick < trap.armedAt) continue;
    const trigger = s.enemies.some((e) => within(e, trap.x, trap.y, TRAP.trigger + GLOOP.radius))
      || (!!s.boss && within(s.boss, trap.x, trap.y, TRAP.trigger + BOSS.radius));
    if (trigger || s.tick >= trap.expiresAt) detonate(s, trap, events);
  }
}

/** Crystals (and dropped hearts, while hurt) in reach fly to the player. */
function moveCrystals(s: State, events: GameEvent[]) {
  const p = s.player;
  const reach = CRYSTAL.reach + 24 * s.passives.mitts;
  const chase = (c: { x: number; y: number; pulled: boolean }) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d <= reach || (s.tick >= SWEEP_AT && s.tick <= BOSS_AT)) c.pulled = true;
    if (!c.pulled) return true;
    const step = CRYSTAL.speed / TPS;
    if (d > step + PLAYER.radius) {
      c.x += ((p.x - c.x) / d) * step;
      c.y += ((p.y - c.y) / d) * step;
      return true;
    }
    return false;
  };
  // A heart heals only when hurt; at full health it waits on the floor — or, once
  // swept (8:55), parks on the player and heals the moment they are hurt.
  s.hearts = s.hearts.filter((h) => {
    const flying = chase(h);
    if (p.hearts >= maxHearts(s)) return true;
    if (flying) return true;
    p.hearts++;
    events.push({ type: 'heal' });
    return false;
  });
  s.crystals = s.crystals.filter((c) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d <= reach || (s.tick >= SWEEP_AT && s.tick <= BOSS_AT)) c.pulled = true;
    if (!c.pulled) return true;
    const step = CRYSTAL.speed / TPS;
    if (d > step + PLAYER.radius) {
      c.x += ((p.x - c.x) / d) * step;
      c.y += ((p.y - c.y) / d) * step;
      return true;
    }
    s.xp += c.xp;
    events.push({ type: 'pickup' });
    return false;
  });
}

export const VENTS = [
  { x: 40, y: 62 }, { x: 240, y: 52 }, { x: 440, y: 62 }, { x: 450, y: 150 },
  { x: 440, y: 238 }, { x: 240, y: 248 }, { x: 40, y: 238 }, { x: 30, y: 150 },
];

const farEnough = (s: State, v: { x: number; y: number }) =>
  Math.hypot(v.x - s.player.x, v.y - s.player.y) >= SPAWN.minDistance;

function pickVent(s: State) {
  const open = VENTS.filter((v) => farEnough(s, v));
  return open[Math.floor(nextRandom(s) * open.length)];
}

function warnSpawn(s: State, x: number, y: number, kind: EnemyKind) {
  s.vents.push({ id: s.nextId++, kind, x, y, ticks: SPAWN.warning });
}

export function addEnemy(s: State, x: number, y: number, hp?: number, kind: EnemyKind = 'gloop'): Enemy {
  const enemy: Enemy = {
    id: s.nextId++, kind, x, y, hp: hp ?? ENEMIES[kind].hp,
    act: 'walk', actUntil: 0, dirX: 1, dirY: 0, readyAt: s.tick + TPS,
    burnUntil: 0, burnAt: 0, chillUntil: 0, freezeUntil: 0, immuneUntil: 0, scorchAt: 0,
    shell: kind === 'crab',
  };
  s.enemies.push(enemy);
  return enemy;
}

/** A line of enemies at one vent, curving toward the middle of the room. */
function warnGroup(s: State, kinds: EnemyKind[], vent = pickVent(s)) {
  if (!vent) return;
  const alongX = vent.y < 80 || vent.y > 220;
  kinds.forEach((kind, i) => {
    const offset = (i - (kinds.length - 1) / 2) * 14;
    const bend = Math.abs(offset) * 0.3 * (vent.x < 240 || vent.y < 150 ? 1 : -1);
    const spot = alongX ? { x: vent.x + offset, y: vent.y + bend } : { x: vent.x + bend, y: vent.y + offset };
    clampFloor(spot, GLOOP.radius);
    if (farEnough(s, spot)) warnSpawn(s, spot.x, spot.y, kind);
  });
}

function spawn(s: State, events: GameEvent[]) {
  // The 8:55 sweep closes the spawn floor. Once the boss is up, its own Gloop
  // warnings are outside this flow and keep their vents.
  if (s.tick >= SWEEP_AT) {
    if (!s.boss) {
      s.vents = [];
      s.spawnBudget = 0;
    }
    return;
  }
  // Vents that are already flashing go first. Too close on entry means move or skip.
  for (const vent of s.vents) {
    if (--vent.ticks > 0) continue;
    const spot = farEnough(s, vent) ? vent : pickVent(s);
    if (spot !== vent) {
      if (spot) warnSpawn(s, spot.x, spot.y, vent.kind);
      continue;
    }
    const minutes = Math.floor(s.tick / sec(60));
    addEnemy(s, vent.x, vent.y, Math.round(ENEMIES[vent.kind].hp * (1 + 0.08 * minutes)), vent.kind);
  }
  s.vents = s.vents.filter((v) => v.ticks > 0);

  // Guaranteed opening sequence from the plan's "first minute".
  if (s.tick === 1) warnGroup(s, ['gloop']);
  if (s.tick === sec(7)) warnGroup(s, ['gloop', 'gloop']);
  if (s.tick === sec(16)) warnGroup(s, ['gloop', 'gloop', 'gloop']);
  if (s.tick === OPENING && s.bestChain < 2) leakyPipe(s, events);
  if (s.tick < OPENING) return;

  const band = SCHEDULE.filter((b) => s.tick >= b.from).pop()!;
  s.spawnBudget += band.rate / TPS;
  if (s.spawnBudget < s.groupSize) return;
  s.spawnBudget -= s.groupSize;
  // Excess spawns are skipped, never queued.
  const count = Math.min(s.groupSize, band.cap - s.enemies.length - s.vents.length);
  const main: EnemyKind = nextRandom(s) < band.fleas ? 'flea' : 'gloop';
  if (count > 0) {
    const kinds: EnemyKind[] = Array.from({ length: count }, () => main);
    const alive = (kind: EnemyKind) => [...s.enemies, ...s.vents].filter((e) => e.kind === kind).length;
    if (alive('spitter') < band.spitters) kinds[0] = 'spitter';
    if (count > 1 && alive('crab') < band.crabs) kinds[count - 1] = 'crab';
    if (alive('mop') < band.mops) kinds[count > 2 ? 1 : 0] = 'mop';
    const vent = pickVent(s);
    // The opposite vent, if the player is not standing next to it.
    const cross = s.tick >= LAST_CALL || (s.tick >= CROSS_PRESSURE_AT && nextRandom(s) < 0.5);
    const across = cross && vent ? VENTS[(VENTS.indexOf(vent) + 4) % VENTS.length] : undefined;
    if (across && farEnough(s, across)) {
      warnGroup(s, kinds.filter((_, i) => i % 2 === 0), vent);
      warnGroup(s, kinds.filter((_, i) => i % 2 === 1), across);
    } else warnGroup(s, kinds, vent);
  }
  s.groupSize = 2 + Math.floor(nextRandom(s) * 4);
}

/** Level fixture: two connected puddles by the player's feet if they have not chained yet. */
function leakyPipe(s: State, events: GameEvent[]) {
  const side = s.player.x < 240 ? 1 : -1;
  const { element } = s.flasks[0];
  for (const gap of [26, 58]) {
    const spot = { x: s.player.x + side * gap, y: s.player.y };
    clampFloor(spot, 0);
    addPatch(s.patches, {
      id: s.nextId++, element, x: spot.x, y: spot.y, r: DELIVERIES.bomb.radius,
      born: s.tick, expires: s.tick + PATCH.life,
    });
    events.push({ type: 'patch', element, x: spot.x, y: spot.y });
  }
}

/** Advance one tick. Nothing moves while a draft is open or after the round has ended. */
export function step(s: State, input: Input): GameEvent[] {
  const events: GameEvent[] = [];
  if (s.outcome || s.draft) return events;
  s.tick++;
  if (s.tick === BOSS_AT) {
    s.enemies = [];
    s.bullets = [];
    s.vents = [];
    spawnBoss(s);
  }
  const p = s.player;
  if (p.invuln > 0) p.invuln--;
  if (p.dashLeft > 0) p.dashLeft--;
  if (p.dashCooldown > 0) p.dashCooldown--;
  if (p.cooldownA > 0) p.cooldownA--;
  if (p.cooldownB > 0) p.cooldownB--;
  if (s.passives.specs && !p.specsReady && s.tick >= p.specsRefreshAt) p.specsReady = true;
  s.patches = s.patches.filter((q) => q.expires > s.tick);

  movePlayer(s, input, events);
  throwPotions(s, input, events);
  popChains(s, events);
  moveShots(s, events); // all player damage lands before hostile contact
  tickTraps(s, events);
  tickStatuses(s, events);
  moveEnemies(s, events);
  moveBullets(s);
  tickBoss(s, events); // the machine attacks after every player damage has landed
  hostileDamage(s, events);
  if (s.outcome) return events;
  moveCrystals(s, events);
  spawn(s, events);
  if (s.tick >= ROUND_TICKS) {
    // The bell: Time's up, unless the killing hit already stamped PASSED this tick.
    s.outcome = 'retest';
    s.score.hearts = 100 * p.hearts;
    s.score.xp = s.crystals.reduce((sum, c) => sum + c.xp, s.xp);
  } else {
    maybeDraft(s, events);
  }
  return events;
}
