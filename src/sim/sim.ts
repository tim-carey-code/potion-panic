import { ENEMIES } from '../content/enemies';
import { BOUNCE, DELIVERIES, ELEMENTS, reactionFor } from '../content/potions';
import {
  BOLT_SPEED, BOMB_FLIGHT, CHAIN, CRYSTAL, FLOOR, GLOOP, LAST_CALL, OPENING, PATCH, PLAYER, ROUND_TICKS, SCHEDULE,
  SPAWN, TPS, sec,
} from './constants';
import { maybeDraft } from './draft';
import { hostileDamage, moveBullets, moveEnemies } from './enemies';
import { clampFloor, within } from './floor';
import { popChains, startChain } from './reactions/chains';
import { addPatch, collectGroup, findTarget } from './reactions/patches';
import { nextRandom } from './rng';
import { applyElement, damageEnemy, tickStatuses } from './status';
import type { Enemy, EnemyKind, Flask, GameEvent, Input, Patch, Potion, Shot, State } from './types';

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
      cooldownA: 0, cooldownB: 0,
    },
    flasks: [
      { element: 'slime', delivery: 'bomb', bounce: false },
      { element: 'lightning', delivery: 'bolt', bounce: false },
    ],
    passives: { wide: 0, shoes: 0 },
    enemies: [],
    shots: [],
    patches: [],
    chains: [],
    hazards: [],
    bullets: [],
    crystals: [],
    vents: [],
    spawnBudget: 0,
    groupSize: 2,
    xp: 0,
    draft: null,
    draftsTaken: 0,
    rerolls: 0,
    bags: { socket: [], passive: [] },
    score: { kills: 0, chains: 0, hearts: 0, skips: 0, xp: 0 },
    kills: 0,
    bestChain: 0,
    chainsTriggered: 0,
    hurtBy: null,
    outcome: null,
  };
}

export const totalScore = (s: State) => Object.values(s.score).reduce((a, b) => a + b, 0);

/** The recipe a flask would throw right now. Bounce children are smaller and weaker. */
export function makePotion(s: State, flask: Pick<Flask, 'element' | 'delivery'>, child = false): Potion {
  const delivery = DELIVERIES[flask.delivery];
  const size = child ? BOUNCE.radius : 1;
  const damage = ELEMENTS[flask.element].damage;
  return {
    element: flask.element,
    delivery: flask.delivery,
    r: delivery.radius * (1 + 0.15 * s.passives.wide) * size,
    hit: delivery.hit * size,
    damage: child ? Math.floor(damage * BOUNCE.damage) : damage,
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
  for (const e of s.enemies) {
    if (!within(e, x, y, potion.hit + GLOOP.radius)) continue;
    damageEnemy(s, e, e.shell ? Math.floor(potion.damage / 2) : potion.damage, events);
    applyElement(s, e, element);
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);

  s.patches = s.patches.filter((p) => p.expires > s.tick);
  const incoming: Patch = {
    id: s.nextId++, element, x, y, r: potion.r, born: s.tick, expires: s.tick + PATCH.life,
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
    p.dashCooldown = PLAYER.dashCooldown;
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
  bounce: boolean, skip: number[] = [],
) {
  s.shots.push({
    id: s.nextId++, flask, potion, x: from.x, y: from.y, fromX: from.x, fromY: from.y,
    toX: to.x, toY: to.y, age: 0, bounce, skip,
  });
}

function throwPotions(s: State, input: Input, events: GameEvent[]) {
  const p = s.player;
  const throwFlask = (slot: 0 | 1) => {
    const flask = s.flasks[slot];
    const aim = slot === 1 && input.sparkAim ? input.sparkAim : { x: input.aimX, y: input.aimY };
    launch(s, slot, makePotion(s, flask), p, aimPoint(p, aim.x, aim.y), flask.bounce);
    events.push({ type: 'throw', flask: slot });
    return DELIVERIES[flask.delivery].cooldown;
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

/** A landed throw with Bounce sends one smaller child onward. */
function bounce(s: State, shot: Shot, x: number, y: number, hit: number[]) {
  const child = makePotion(s, shot.potion, true);
  // A child keeps its parent's Wide Mouth size even if a draft has changed the flask since.
  child.r = shot.potion.r * BOUNCE.radius;
  if (shot.potion.delivery === 'bolt') {
    let next: Enemy | undefined;
    for (const e of s.enemies) {
      if (hit.includes(e.id) || !within(e, x, y, BOUNCE.jump)) continue;
      if (!next || Math.hypot(e.x - x, e.y - y) < Math.hypot(next.x - x, next.y - y)) next = e;
    }
    if (next) launch(s, shot.flask, child, { x, y }, { x: next.x, y: next.y }, false, hit);
    return;
  }
  const dx = shot.toX - shot.fromX, dy = shot.toY - shot.fromY;
  const d = Math.hypot(dx, dy);
  const ux = d ? dx / d : s.player.faceX, uy = d ? dy / d : s.player.faceY;
  const to = { x: x + ux * BOUNCE.hop, y: y + uy * BOUNCE.hop };
  clampFloor(to, 0);
  launch(s, shot.flask, child, { x, y }, to, false);
}

function moveShots(s: State, events: GameEvent[]) {
  const landed: { shot: Shot; x: number; y: number }[] = [];
  for (const shot of s.shots) {
    shot.age++;
    if (shot.potion.delivery === 'bomb') {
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
    impact(s, shot.potion, x, y, events);
    if (shot.bounce) bounce(s, shot, x, y, hit);
  }
}

/** Crystals in reach fly to the player. */
function moveCrystals(s: State, events: GameEvent[]) {
  const p = s.player;
  s.crystals = s.crystals.filter((c) => {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d <= CRYSTAL.reach) c.pulled = true;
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
    warnSpawn(s, spot.x, spot.y, kind);
  });
}

function spawn(s: State, events: GameEvent[]) {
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
    const vent = pickVent(s);
    // The opposite vent, if the player is not standing next to it.
    const across = s.tick >= LAST_CALL && vent ? VENTS[(VENTS.indexOf(vent) + 4) % VENTS.length] : undefined;
    if (across && farEnough(s, across)) {
      warnGroup(s, kinds.filter((_, i) => i % 2 === 0), vent);
      warnGroup(s, kinds.filter((_, i) => i % 2 === 1), across);
    } else warnGroup(s, kinds, vent);
  }
  s.groupSize = (2 + Math.floor(nextRandom(s) * 4)) * (s.tick >= LAST_CALL ? 2 : 1);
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
  const p = s.player;
  if (p.invuln > 0) p.invuln--;
  if (p.dashLeft > 0) p.dashLeft--;
  if (p.dashCooldown > 0) p.dashCooldown--;
  if (p.cooldownA > 0) p.cooldownA--;
  if (p.cooldownB > 0) p.cooldownB--;
  s.patches = s.patches.filter((q) => q.expires > s.tick);

  movePlayer(s, input, events);
  throwPotions(s, input, events);
  popChains(s, events);
  moveShots(s, events); // all player damage lands before hostile contact
  tickStatuses(s, events);
  moveEnemies(s, events);
  moveBullets(s);
  hostileDamage(s, events);
  if (s.outcome) return events;
  moveCrystals(s, events);
  spawn(s, events);
  if (s.tick >= ROUND_TICKS) {
    s.outcome = 'passed';
    s.score.hearts = 100 * p.hearts;
    s.score.xp = s.crystals.reduce((sum, c) => sum + c.xp, s.xp);
  } else {
    maybeDraft(s, events);
  }
  return events;
}
