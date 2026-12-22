import {
  BOLT, BOMB, CONDUCTOR, FLOOR, GLOOP, PATCH, PLAYER, ROUND_TICKS, SPAWN, TPS, sec,
} from './constants';
import { addPatch, collectGroup, findTarget } from './reactions/patches';
import { nextRandom } from './rng';
import type { Element, Enemy, GameEvent, Input, Patch, Shot, State } from './types';

export function createState(seed: number): State {
  return {
    seed,
    rng: seed >>> 0,
    tick: 0,
    nextId: 1,
    player: {
      x: 240, y: 150, hearts: PLAYER.hearts, invuln: 0,
      dashLeft: 0, dashCooldown: 0, dashX: 1, dashY: 0, faceX: 1, faceY: 0,
      cooldownA: 0, cooldownB: 0,
    },
    enemies: [],
    shots: [],
    patches: [],
    chains: [],
    vents: [],
    spawnBudget: 0,
    groupSize: 2,
    score: { kills: 0, chains: 0, hearts: 0 },
    kills: 0,
    bestChain: 0,
    chainsTriggered: 0,
    outcome: null,
  };
}

export const totalScore = (s: State) => s.score.kills + s.score.chains + s.score.hearts;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function clampFloor(o: { x: number; y: number }, r: number) {
  o.x = clamp(o.x, FLOOR.x1 + r, FLOOR.x2 - r);
  o.y = clamp(o.y, FLOOR.y1 + r, FLOOR.y2 - r);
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

function damageEnemy(s: State, e: Enemy, amount: number, events: GameEvent[]) {
  if (e.hp <= 0) return;
  e.hp -= amount;
  if (e.hp > 0) return;
  s.kills++;
  s.score.kills += 10;
  events.push({ type: 'kill', x: e.x, y: e.y });
}

/** One landed potion: direct hits first, then either a new patch or a trigger. */
export function impact(
  s: State, element: Element, x: number, y: number, events: GameEvent[] = [],
): GameEvent[] {
  const spec = element === 'slime' ? BOMB : BOLT;
  // A bolt damages on its 9 px burst radius, not its larger 12 px patch radius.
  const hitRadius = element === 'slime' ? spec.radius : BOLT.hit;
  events.push({ type: 'impact', element, x, y, r: spec.radius });
  for (const e of s.enemies) {
    if (Math.hypot(e.x - x, e.y - y) <= hitRadius + GLOOP.radius) damageEnemy(s, e, spec.damage, events);
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);

  s.patches = s.patches.filter((p) => p.expires > s.tick);
  const incoming: Patch = {
    id: s.nextId++, element, x, y, r: spec.radius, born: s.tick, expires: s.tick + PATCH.life,
  };
  const target = findTarget(s.patches, incoming);
  if (!target) {
    addPatch(s.patches, incoming);
    events.push({ type: 'patch', element, x, y });
    return events;
  }

  const group = collectGroup(s.patches, target, CONDUCTOR.maxPatches);
  const reserved = new Set(group.map((p) => p.id));
  s.patches = s.patches.filter((p) => !reserved.has(p.id));
  s.chains.push({
    id: s.nextId++,
    pops: group.map((p) => ({ x: p.x, y: p.y })),
    next: 0,
    nextTick: s.tick,
    hits: {},
  });
  s.chainsTriggered++;
  s.bestChain = Math.max(s.bestChain, group.length);
  s.score.chains += 5 * group.length ** 2;
  events.push({ type: 'chain', size: group.length });
  popChains(s, events);
  return events;
}

/** Full damage on the first pop to reach a creature, a quarter on the next two, then nothing. */
function popChains(s: State, events: GameEvent[]) {
  for (const chain of s.chains) {
    if (chain.nextTick > s.tick || chain.next >= chain.pops.length) continue;
    const pop = chain.pops[chain.next];
    events.push({ type: 'pop', x: pop.x, y: pop.y, index: chain.next, size: chain.pops.length });
    for (const e of s.enemies) {
      if (Math.hypot(e.x - pop.x, e.y - pop.y) > CONDUCTOR.radius + GLOOP.radius) continue;
      const hits = chain.hits[e.id] ?? 0;
      chain.hits[e.id] = hits + 1;
      if (hits < 3) damageEnemy(s, e, Math.floor(CONDUCTOR.damage * (hits === 0 ? 1 : 0.25)), events);
    }
    chain.next++;
    chain.nextTick = s.tick + CONDUCTOR.popEvery;
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);
  s.chains = s.chains.filter((c) => c.next < c.pops.length);
}

function movePlayer(s: State, input: Input, events: GameEvent[]) {
  const p = s.player;
  const len = Math.hypot(input.moveX, input.moveY);
  const mx = len ? input.moveX / len : 0;
  const my = len ? input.moveY / len : 0;
  if (len) { p.faceX = mx; p.faceY = my; }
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
    p.x += (mx * PLAYER.speed) / TPS;
    p.y += (my * PLAYER.speed) / TPS;
  }
  clampFloor(p, PLAYER.radius);
}

function throwPotions(s: State, input: Input, events: GameEvent[]) {
  const p = s.player;
  const launch = (kind: Shot['kind']) => {
    const to = aimPoint(p, input.aimX, input.aimY);
    s.shots.push({ id: s.nextId++, kind, x: p.x, y: p.y, fromX: p.x, fromY: p.y, toX: to.x, toY: to.y, age: 0 });
    events.push({ type: 'throw', kind });
  };
  if (input.fireA && p.cooldownA === 0) { launch('bomb'); p.cooldownA = BOMB.cooldown; }
  if (input.fireB && p.cooldownB === 0) { launch('bolt'); p.cooldownB = BOLT.cooldown; }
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

function moveShots(s: State, events: GameEvent[]) {
  const landed: { shot: Shot; x: number; y: number }[] = [];
  for (const shot of s.shots) {
    shot.age++;
    if (shot.kind === 'bomb') {
      const t = Math.min(1, shot.age / BOMB.flight);
      shot.x = shot.fromX + (shot.toX - shot.fromX) * t;
      shot.y = shot.fromY + (shot.toY - shot.fromY) * t;
      if (t === 1) landed.push({ shot, x: shot.toX, y: shot.toY });
      continue;
    }
    const left = Math.hypot(shot.toX - shot.x, shot.toY - shot.y);
    const k = Math.min(1, BOLT.speed / TPS / (left || 1));
    const nx = shot.x + (shot.toX - shot.x) * k;
    const ny = shot.y + (shot.toY - shot.y) * k;
    let first: number | undefined;
    const consider = (cx: number, cy: number, r: number) => {
      const t = sweep(shot.x, shot.y, nx, ny, cx, cy, r);
      if (t !== undefined && (first === undefined || t < first)) first = t;
    };
    for (const e of s.enemies) consider(e.x, e.y, BOLT.hit);
    for (const p of s.patches) if (p.element !== 'lightning' && p.expires > s.tick) consider(p.x, p.y, p.r);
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
  landed.sort((a, b) => Number(a.shot.kind === 'bolt') - Number(b.shot.kind === 'bolt') || a.shot.id - b.shot.id);
  for (const l of landed) impact(s, l.shot.kind === 'bomb' ? 'slime' : 'lightning', l.x, l.y, events);
}

function moveEnemies(s: State) {
  const p = s.player;
  for (const e of s.enemies) {
    const dx = p.x - e.x, dy = p.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const slowed = s.patches.some((q) => q.element === 'slime' && Math.hypot(q.x - e.x, q.y - e.y) <= q.r);
    const step = Math.min(d, (GLOOP.speed * (slowed ? PATCH.slow : 1)) / TPS);
    e.x += (dx / d) * step;
    e.y += (dy / d) * step;
  }
  for (let i = 0; i < s.enemies.length; i++) {
    for (let j = i + 1; j < s.enemies.length; j++) {
      const a = s.enemies[i], b = s.enemies[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= GLOOP.separation) continue;
      const push = (GLOOP.separation - d) / 4;
      const ux = d ? dx / d : 1, uy = d ? dy / d : 0;
      a.x -= ux * push; a.y -= uy * push;
      b.x += ux * push; b.y += uy * push;
    }
  }
  for (const e of s.enemies) clampFloor(e, GLOOP.radius);
}

function contactDamage(s: State, events: GameEvent[]) {
  const p = s.player;
  if (p.invuln > 0 || p.dashLeft > 0) return;
  if (!s.enemies.some((e) => Math.hypot(e.x - p.x, e.y - p.y) <= PLAYER.radius + GLOOP.radius)) return;
  p.hearts--;
  p.invuln = PLAYER.invuln;
  events.push({ type: 'hurt' });
  if (p.hearts <= 0) s.outcome = 'hearts';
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

function warnSpawn(s: State, x: number, y: number) {
  s.vents.push({ id: s.nextId++, x, y, ticks: SPAWN.warning });
}

export function addEnemy(s: State, x: number, y: number, hp = GLOOP.hp): Enemy {
  const enemy = { id: s.nextId++, x, y, hp };
  s.enemies.push(enemy);
  return enemy;
}

/** A line of `count` Gloops at one vent, curving toward the middle of the room. */
function warnGroup(s: State, count: number) {
  const vent = pickVent(s);
  if (!vent) return;
  const alongX = vent.y < 80 || vent.y > 220;
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * 14;
    const bend = Math.abs(offset) * 0.3 * (vent.x < 240 || vent.y < 150 ? 1 : -1);
    const spot = alongX ? { x: vent.x + offset, y: vent.y + bend } : { x: vent.x + bend, y: vent.y + offset };
    clampFloor(spot, GLOOP.radius);
    warnSpawn(s, spot.x, spot.y);
  }
}

function spawn(s: State, events: GameEvent[]) {
  // Vents that are already flashing go first. Too close on entry means move or skip.
  for (const vent of s.vents) {
    if (--vent.ticks > 0) continue;
    const spot = farEnough(s, vent) ? vent : pickVent(s);
    if (spot !== vent) {
      if (spot) warnSpawn(s, spot.x, spot.y);
      continue;
    }
    const minutes = Math.floor(s.tick / sec(60));
    addEnemy(s, vent.x, vent.y, Math.round(GLOOP.hp * (1 + 0.08 * minutes)));
  }
  s.vents = s.vents.filter((v) => v.ticks > 0);

  // Guaranteed opening sequence from the plan's "first minute".
  if (s.tick === 1) warnGroup(s, 1);
  if (s.tick === sec(8)) warnGroup(s, 1);
  if (s.tick === sec(25)) {
    warnGroup(s, 3);
    if (s.bestChain < 2) leakyPipe(s, events);
  }
  if (s.tick < sec(30)) return;

  const late = s.tick >= sec(60);
  const rate = late ? 0.8 : 0.55;
  const cap = late ? 18 : 12;
  s.spawnBudget += rate / TPS;
  if (s.spawnBudget < s.groupSize) return;
  s.spawnBudget -= s.groupSize;
  // Excess spawns are skipped, never queued.
  const room = cap - s.enemies.length - s.vents.length;
  if (room > 0) warnGroup(s, Math.min(s.groupSize, room));
  s.groupSize = 2 + Math.floor(nextRandom(s) * 4);
}

/** Level fixture: two connected puddles by the player's feet if they have not chained yet. */
function leakyPipe(s: State, events: GameEvent[]) {
  const side = s.player.x < 240 ? 1 : -1;
  for (const gap of [26, 58]) {
    const spot = { x: s.player.x + side * gap, y: s.player.y };
    clampFloor(spot, 0);
    addPatch(s.patches, {
      id: s.nextId++, element: 'slime', x: spot.x, y: spot.y, r: BOMB.radius,
      born: s.tick, expires: s.tick + PATCH.life,
    });
    events.push({ type: 'patch', element: 'slime', x: spot.x, y: spot.y });
  }
}

export function step(s: State, input: Input): GameEvent[] {
  const events: GameEvent[] = [];
  if (s.outcome) return events;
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
  moveEnemies(s);
  contactDamage(s, events);
  if (s.outcome) return events;
  spawn(s, events);
  if (s.tick >= ROUND_TICKS) {
    s.outcome = 'passed';
    s.score.hearts = 100 * p.hearts;
  }
  return events;
}
