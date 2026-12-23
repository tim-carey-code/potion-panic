import { ENEMIES } from '../content/enemies';
import { STATUS } from '../content/potions';
import { GLOOP, HEART, PATCH } from './constants';
import { maxHearts } from './health';
import type { Element, Enemy, GameEvent, State } from './types';

export function damageEnemy(s: State, e: Enemy, amount: number, events: GameEvent[]) {
  if (e.hp <= 0) return;
  e.hp -= amount;
  if (e.hp > 0) return;
  s.kills++;
  s.score.kills += ENEMIES[e.kind].points;
  s.crystals.push({ id: s.nextId++, x: e.x, y: e.y, xp: ENEMIES[e.kind].xp, pulled: false });
  // Every 45th regular kill drops a heart while hurt; at most two wait on the floor.
  if (s.kills % HEART.every === 0 && s.player.hearts < maxHearts(s) && s.hearts.length < HEART.maxFloor) {
    s.hearts.push({ id: s.nextId++, x: e.x, y: e.y, pulled: false });
    events.push({ type: 'heartDrop', x: e.x, y: e.y });
  }
  events.push({ type: 'kill', kind: e.kind, x: e.x, y: e.y });
}

/** Freeze unless the creature only just thawed. */
export function freeze(s: State, e: Enemy, ticks: number) {
  if (s.tick < e.immuneUntil) return;
  e.freezeUntil = s.tick + ticks;
  e.immuneUntil = e.freezeUntil + STATUS.freezeImmunity;
}

export function thaw(s: State, e: Enemy) {
  e.freezeUntil = s.tick;
  e.immuneUntil = s.tick + STATUS.freezeImmunity;
}

/** The lingering part of a direct hit. */
export function applyElement(s: State, e: Enemy, element: Element) {
  if (element === 'fire') {
    // Reapplying restarts the duration but must not push back a tick already due.
    if (e.burnUntil < s.tick || e.burnAt > e.burnUntil) e.burnAt = s.tick + STATUS.burn.every;
    e.burnUntil = s.tick + STATUS.burn.duration;
  }
  if (element === 'ice') {
    if (e.chillUntil > s.tick && e.freezeUntil <= s.tick) freeze(s, e, STATUS.chill.freeze);
    e.chillUntil = s.tick + STATUS.chill.duration;
  }
}

/** The strongest slow wins; frozen creatures do not move at all. */
export function speedFactor(s: State, e: Enemy) {
  if (e.freezeUntil > s.tick) return 0;
  let factor = 1;
  if (s.patches.some((p) => p.element === 'slime' && Math.hypot(p.x - e.x, p.y - e.y) <= p.r)) factor = PATCH.slow;
  if (e.chillUntil > s.tick) factor = Math.min(factor, STATUS.chill.factor);
  return factor;
}

/** Burn ticks and floor hazards. Neither makes patches, and hazards never stack. */
export function tickStatuses(s: State, events: GameEvent[]) {
  s.hazards = s.hazards.filter((h) => h.expires > s.tick);
  for (const e of s.enemies) {
    if (e.burnAt <= e.burnUntil && s.tick >= e.burnAt && e.burnUntil > 0) {
      e.burnAt += STATUS.burn.every;
      damageEnemy(s, e, STATUS.burn.damage, events);
    }
    if (s.tick < e.scorchAt) continue;
    if (!s.hazards.some((h) => Math.hypot(e.x - h.x, e.y - h.y) <= h.r + GLOOP.radius)) continue;
    e.scorchAt = s.tick + STATUS.hazard.every;
    damageEnemy(s, e, STATUS.hazard.damage, events);
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);
}
