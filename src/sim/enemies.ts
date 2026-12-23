import { ENEMIES, FLEA, LEAD, MOP, SPITTER } from '../content/enemies';
import { FLOOR, GLOOP, PLAYER, TPS, sec } from './constants';
import { clampFloor, within } from './floor';
import { speedFactor } from './status';
import type { Enemy, GameEvent, Patch, State } from './types';

/**
 * Where the player will be in this many seconds if they keep walking, kept inside the room.
 * Never past the monster itself, or it would turn its back on someone walking straight at it.
 */
function ahead(s: State, e: Enemy, seconds: number) {
  const { x, y, vx, vy } = s.player;
  const spot = { x: x + vx * seconds, y: y + vy * seconds };
  clampFloor(spot, PLAYER.radius);
  const d = Math.hypot(e.x - x, e.y - y) || 1;
  const along = ((spot.x - x) * (e.x - x) + (spot.y - y) * (e.y - y)) / d;
  const keep = along > d / 2 ? d / 2 / along : 1;
  spot.x = x + (spot.x - x) * keep;
  spot.y = y + (spot.y - y) * keep;
  return spot;
}
const leads = (e: Enemy) => e.id % 2 === 1;

/** Lock the line toward the player and start a warning. */
function tell(s: State, e: Enemy, at: { x: number; y: number }, ticks: number, events: GameEvent[]) {
  const dx = at.x - e.x, dy = at.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  e.act = 'tell';
  e.actUntil = s.tick + ticks;
  e.dirX = dx / d;
  e.dirY = dy / d;
  events.push({ type: 'tell', kind: e.kind });
}

function mopTarget(s: State, e: Enemy, events: GameEvent[]): Patch | PlayerTarget | null {
  if (e.act === 'tell') {
    const locked = s.patches.find((q) => q.id === e.patchId && q.expires > s.tick);
    if (locked && s.tick < e.actUntil) return null;
    e.act = 'walk';
    delete e.patchId;
    if (locked) {
      s.patches = s.patches.filter((q) => q !== locked);
      events.push({ type: 'eat', x: locked.x, y: locked.y });
      return null;
    }
  }
  let nearest: Patch | undefined;
  let distance = Infinity;
  for (const patch of s.patches) {
    if (patch.expires <= s.tick) continue;
    const d = Math.hypot(patch.x - e.x, patch.y - e.y);
    if (d < distance || (d === distance && nearest && patch.id < nearest.id)) {
      nearest = patch;
      distance = d;
    }
  }
  if (nearest && distance <= nearest.r + MOP.reach) {
    e.patchId = nearest.id;
    tell(s, e, nearest, MOP.tell, events);
    return null;
  }
  return nearest ?? s.player;
}

type PlayerTarget = Pick<State['player'], 'x' | 'y'>;

/** Returns the signed share of a normal step to take toward the player. */
function decide(s: State, e: Enemy, events: GameEvent[]): number {
  const dx = s.player.x - e.x, dy = s.player.y - e.y;
  const d = Math.hypot(dx, dy);
  if (e.kind === 'flea') {
    if (e.act === 'tell' && s.tick >= e.actUntil) {
      e.act = 'dash';
      e.actUntil = s.tick + FLEA.dash;
    } else if (e.act === 'dash' && s.tick >= e.actUntil) {
      e.act = 'walk';
      e.readyAt = s.tick + FLEA.rest;
    } else if (e.act === 'walk' && s.tick >= e.readyAt && d <= FLEA.range) {
      tell(s, e, ahead(s, e, LEAD.flea), FLEA.crouch, events);
    }
    return e.act === 'walk' ? 1 : 0;
  }
  if (e.kind === 'spitter') {
    if (e.act === 'tell' && s.tick >= e.actUntil) {
      e.act = 'walk';
      s.bullets.push({
        id: s.nextId++, x: e.x, y: e.y,
        vx: (e.dirX * SPITTER.shotSpeed) / TPS, vy: (e.dirY * SPITTER.shotSpeed) / TPS,
      });
    } else if (e.act === 'walk' && s.tick >= e.readyAt) {
      tell(s, e, ahead(s, e, leads(e) ? LEAD.spitter : 0), SPITTER.tell, events);
      e.readyAt = s.tick + SPITTER.every;
    }
    if (e.act === 'tell') return 0;
    if (d > SPITTER.hold + SPITTER.slack) return 1;
    return d < SPITTER.hold - SPITTER.slack ? -1 : 0;
  }
  return 1;
}

const committed = (e: Enemy) => (e.kind === 'flea' || e.kind === 'mop') && e.act !== 'walk';

export function moveEnemies(s: State, events: GameEvent[]) {
  const p = s.player;
  for (const e of s.enemies) {
    const factor = speedFactor(s, e);
    if (factor === 0) {
      // Freezing interrupts whatever it was about to do.
      if (e.act !== 'walk') {
        e.act = 'walk';
        delete e.patchId;
        e.readyAt = Math.max(e.readyAt, e.freezeUntil + FLEA.rest);
      }
      continue;
    }
    const toward = e.kind === 'mop' ? 1 : decide(s, e, events);
    if (e.act === 'dash') {
      const step = (FLEA.distance / FLEA.dash) * factor;
      e.x += e.dirX * step;
      e.y += e.dirY * step;
      continue;
    }
    const far = Math.min(1, Math.hypot(p.x - e.x, p.y - e.y) / 120);
    const goal = e.kind === 'mop' ? mopTarget(s, e, events)
      : e.kind !== 'spitter' && leads(e) ? ahead(s, e, LEAD.walk * far) : p;
    if (!goal) continue;
    const dx = goal.x - e.x, dy = goal.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const step = toward * Math.min(d, (ENEMIES[e.kind].speed * factor) / TPS);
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
      // A Flea keeps to the line it marked, whatever the crowd around it does.
      if (!committed(a)) { a.x -= ux * push; a.y -= uy * push; }
      if (!committed(b)) { b.x += ux * push; b.y += uy * push; }
    }
  }
  for (const e of s.enemies) clampFloor(e, GLOOP.radius);
}

/** Hostile shots fly straight and vanish at the wall. They outlive their Spitter. */
export function moveBullets(s: State) {
  s.bullets = s.bullets.filter((b) => {
    b.x += b.vx;
    b.y += b.vy;
    return b.x > FLOOR.x1 && b.x < FLOOR.x2 && b.y > FLOOR.y1 && b.y < FLOOR.y2;
  });
}

/** One heart per hit, from a body, a shot, a cork, a burst or the sweep. */
export function playerHit(s: State, events: GameEvent[], cause: State['hurtBy']) {
  const p = s.player;
  if (p.invuln > 0 || p.dashLeft > 0 || s.outcome) return;
  // Safety Specs spend their charge instead of a heart; a fresh one in 60 s.
  if (s.passives.specs && p.specsReady) {
    p.specsReady = false;
    p.specsRefreshAt = s.tick + sec(60);
    events.push({ type: 'block', x: p.x, y: p.y });
    return;
  }
  p.hearts--;
  p.invuln = PLAYER.invuln;
  s.hurtBy = cause;
  events.push({ type: 'hurt' });
  if (p.hearts <= 0) s.outcome = 'hearts';
}

export function hostileDamage(s: State, events: GameEvent[]) {
  const shot = s.bullets.find((b) => within(b, s.player.x, s.player.y, PLAYER.radius + SPITTER.shotRadius));
  const body = s.enemies.find((e) => within(e, s.player.x, s.player.y, PLAYER.radius + GLOOP.radius));
  if (!shot && !body) return;
  if (!body) s.bullets = s.bullets.filter((b) => b !== shot);
  playerHit(s, events, body ? body.kind : 'shot');
}
