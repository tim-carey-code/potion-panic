import { describe, expect, it } from 'vitest';
import { FLEA, SPITTER } from '../src/content/enemies';
import { PLAYER, ROUND_TICKS, sec } from '../src/sim/constants';
import { nearestEnemy } from '../src/sim/assist';
import { skipDraft } from '../src/sim/draft';
import { freeze } from '../src/sim/status';
import { addEnemy, createState, impact, makePotion, step } from '../src/sim/sim';
import type { Element, Input, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 300, aimY: 150, fireA: false, fireB: false, dash: false };

/** The player at 240,150 with the scripted spawns out of the way. */
function room(): State {
  const s = createState(1);
  s.tick = 100;
  return s;
}
const until = (s: State, done: () => boolean, limit = 600) => {
  let n = 0;
  while (!done() && n++ < limit) step(s, idle);
  expect(done()).toBe(true);
  return n;
};
const drop = (s: State, element: Element, x: number, y: number) =>
  impact(s, makePotion(s, { element, delivery: 'bomb' }), x, y);

describe('Cork Flea', () => {
  it('crouches half a second, then dashes 65 px along the line it marked', () => {
    const s = room();
    s.player.invuln = 1e9;
    const e = addEnemy(s, 170, 150, 1000, 'flea');
    until(s, () => e.act === 'tell');
    const start = { x: e.x, y: e.y };
    s.player.y = 60; // moving away afterwards does not bend the dash
    expect(until(s, () => e.act === 'dash')).toBe(FLEA.crouch);
    until(s, () => e.act === 'walk');
    expect(e.x - start.x).toBeCloseTo(FLEA.distance, 0);
    expect(Math.abs(e.y - start.y)).toBeLessThan(2);
  });

  it('takes a heart from someone who stays on the line, and rests before the next dash', () => {
    const s = room();
    const e = addEnemy(s, 180, 150, 1000, 'flea');
    e.readyAt = 0; // dash now, before it can simply walk into the player
    until(s, () => s.player.hearts < PLAYER.hearts);
    expect(s.hurtBy).toBe('flea');
    until(s, () => e.act === 'walk');
    expect(until(s, () => e.act === 'tell')).toBeGreaterThanOrEqual(FLEA.rest);
  });

  it('is interrupted by freezing', () => {
    const s = room();
    s.player.invuln = 1e9;
    const e = addEnemy(s, 180, 150, 1000, 'flea');
    until(s, () => e.act === 'tell');
    freeze(s, e, sec(0.6));
    const x = e.x;
    for (let i = 0; i < sec(0.6) - 1; i++) step(s, idle);
    expect(e.x).toBe(x);
    expect(e.act).toBe('walk');
  });
});

describe('Spitter', () => {
  it('holds about 105 px away from either side', () => {
    for (const x of [40, 200]) {
      const s = room();
      s.player.invuln = 1e9;
      const e = addEnemy(s, x, 150, 1000, 'spitter');
      for (let i = 0; i < sec(12); i++) step(s, idle);
      expect(Math.abs(240 - e.x)).toBeGreaterThan(SPITTER.hold - SPITTER.slack - 2);
      expect(Math.abs(240 - e.x)).toBeLessThan(SPITTER.hold + SPITTER.slack + 2);
    }
  });

  it('warns 0.7 s, shoots every 3 s at 78 px/s, and the shot takes one heart', () => {
    const s = room();
    const e = addEnemy(s, 135, 150, 1000, 'spitter');
    until(s, () => e.act === 'tell');
    expect(until(s, () => s.bullets.length === 1)).toBe(SPITTER.tell);
    const x = s.bullets[0].x;
    for (let i = 0; i < 60; i++) step(s, idle);
    expect(s.bullets[0].x - x).toBeCloseTo(78);
    until(s, () => s.player.hearts < PLAYER.hearts);
    expect(s.hurtBy).toBe('shot');
    expect(s.player.hearts).toBe(PLAYER.hearts - 1);
    expect(s.bullets).toHaveLength(0);
    until(s, () => e.act === 'tell');
    expect(until(s, () => e.act === 'walk') + until(s, () => e.act === 'tell')).toBe(SPITTER.every);
  });

  it('shots pass through a dash, outlive their Spitter and vanish at the wall', () => {
    const s = room();
    s.bullets.push({ id: 1, x: 245, y: 150, vx: 0, vy: 0 });
    step(s, { ...idle, dash: true, moveY: 1 });
    expect(s.player.hearts).toBe(PLAYER.hearts);
    s.bullets = [{ id: 2, x: 400, y: 60, vx: 1.3, vy: 0 }];
    for (let i = 0; i < 40; i++) step(s, idle);
    expect(s.bullets).toHaveLength(1);
    for (let i = 0; i < 20; i++) step(s, idle);
    expect(s.bullets).toHaveLength(0);
  });

  it('drops 2 XP', () => {
    const s = room();
    addEnemy(s, 100, 100, 1, 'spitter');
    drop(s, 'slime', 100, 100);
    expect(s.crystals.map((c) => c.xp)).toEqual([2]);
  });

  it('Steam Pop erases the shots inside its circle only', () => {
    const s = room();
    const shot = (id: number, x: number) => ({ id, x, y: 100, vx: 0, vy: 0 });
    s.bullets = [shot(1, 131), shot(2, 133)];
    drop(s, 'fire', 100, 100);
    expect(s.bullets).toHaveLength(2);
    drop(s, 'ice', 100, 100);
    expect(s.bullets.map((b) => b.id)).toEqual([2]);
  });
});

describe('the round', () => {
  it('brings Fleas after 40 s and Spitters after 75 s, never too many at once', () => {
    const first: Record<string, number> = {};
    let most = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = createState(seed);
      while (!s.outcome) {
        if (s.draft) skipDraft(s);
        s.player.invuln = 2;
        step(s, idle);
        for (const e of s.enemies) first[e.kind] = Math.min(first[e.kind] ?? Infinity, s.tick);
        most = Math.max(most, s.enemies.filter((e) => e.kind === 'spitter').length);
      }
    }
    expect(first.flea).toBeGreaterThanOrEqual(sec(40));
    expect(first.flea).toBeLessThan(sec(60));
    expect(first.spitter).toBeGreaterThanOrEqual(sec(75));
    expect(first.spitter).toBeLessThan(sec(95));
    expect(most).toBe(4);
  });

  // The first playtest's complaint: holding one button in one spot won every run.
  it('cannot be won by standing still and holding both buttons', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = createState(seed);
      while (!s.outcome) {
        if (s.draft) skipDraft(s);
        const e = nearestEnemy(s) ?? { x: 300, y: 150 };
        step(s, { ...idle, aimX: e.x, aimY: e.y, fireA: true, fireB: s.tick % 90 > 60 });
      }
      expect(s.outcome, `seed ${seed}`).toBe('hearts');
      expect(s.tick).toBeLessThan(ROUND_TICKS);
    }
  });
});
