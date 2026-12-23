import { describe, expect, it } from 'vitest';
import { FLEA, SPITTER } from '../src/content/enemies';
import { ENEMIES } from '../src/content/enemies';
import { FLOOR, GLOOP, LAST_CALL, PLAYER, ROUND_TICKS, sec } from '../src/sim/constants';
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
  it('crouches half a second, then dashes 100 px along the line it marked', () => {
    const s = room();
    s.player.invuln = 1e9;
    const e = addEnemy(s, 150, 150, 1000, 'flea');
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
    // Thawed, it rests before it may crouch again.
    expect(until(s, () => e.act === 'tell')).toBeGreaterThanOrEqual(FLEA.rest);
  });

  it.each([['first', 0], ['last', 6]])('is not pushed off its line by a crowd, listed %s', (_, place) => {
    const s = room();
    s.player.invuln = 1e9;
    const e = addEnemy(s, 160, 150, 1000, 'flea');
    until(s, () => e.act === 'tell');
    const y = e.y;
    for (let i = 0; i < 6; i++) addEnemy(s, e.x + (i % 3) * 5 - 5, e.y - 3 - Math.floor(i / 3) * 5, 1000);
    s.enemies.splice(place, 0, ...s.enemies.splice(s.enemies.indexOf(e), 1));
    const slope = e.dirY / e.dirX, x = e.x;
    let off = 0;
    until(s, () => {
      if (e.act !== 'walk') off = Math.max(off, Math.abs(e.y - (y + slope * (e.x - x))));
      return e.act === 'walk';
    });
    expect(off).toBeLessThan(0.01);
    expect(e.x - x).toBeGreaterThan(FLEA.distance - 5);
  });

  it('dashes a shorter way when chilled, and walks faster than a Gloop', () => {
    const run = (chilled: boolean) => {
      const s = room();
      s.player.invuln = 1e9;
      const e = addEnemy(s, 150, 150, 1000, 'flea');
      until(s, () => e.act === 'tell');
      if (chilled) e.chillUntil = 1e9;
      const x = e.x;
      until(s, () => e.act === 'walk');
      return e.x - x;
    };
    expect(run(true)).toBeLessThan(run(false) * 0.9);
    const s = room();
    const e = addEnemy(s, 40, 150, 1000, 'flea');
    for (let i = 0; i < 60; i++) step(s, idle);
    expect(e.x - 40).toBeCloseTo(ENEMIES.flea.speed, 0);
  });

  it('stops at the wall', () => {
    const s = room();
    s.player.invuln = 1e9;
    s.player.x = 445;
    const e = addEnemy(s, 400, 150, 1000, 'flea');
    e.readyAt = 0;
    until(s, () => e.act === 'tell');
    s.player.y = 60;
    until(s, () => e.act === 'dash');
    let far = 0;
    until(s, () => { far = Math.max(far, e.x); return e.act === 'walk'; });
    expect(far).toBe(FLOOR.x2 - GLOOP.radius);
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

  it('shoots along the line it locked when the warning began', () => {
    const s = room();
    const e = addEnemy(s, 135, 150, 1000, 'spitter');
    until(s, () => e.act === 'tell');
    s.player.y = 250;
    until(s, () => s.bullets.length === 1);
    expect(s.bullets[0].vy).toBeCloseTo(0);
  });

  it('does not shoot if frozen during the warning', () => {
    const s = room();
    const e = addEnemy(s, 135, 150, 1000, 'spitter');
    until(s, () => e.act === 'tell');
    freeze(s, e, sec(0.6));
    for (let i = 0; i < sec(1.5); i++) step(s, idle);
    expect(s.bullets).toHaveLength(0);
  });

  it('one hit uses up one shot, and a body that lands with it takes the blame', () => {
    const s = room();
    const shot = (id: number) => ({ id, x: 240, y: 150, vx: 0, vy: 0 });
    s.bullets = [shot(1), shot(2)];
    step(s, idle);
    expect(s.bullets).toHaveLength(1);
    s.player.invuln = 0;
    addEnemy(s, 240, 150, 1000);
    step(s, idle);
    expect(s.hurtBy).toBe('gloop');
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
    s.bullets = [shot(3, 300)];
    drop(s, 'slime', 300, 100);
    drop(s, 'lightning', 300, 100);
    expect(s.bullets).toHaveLength(1); // only steam does that
  });
});

describe('Kiln Crab', () => {
  it('halves direct hits until a reaction cracks its shell, then for good', () => {
    const s = room();
    s.player.invuln = 1e9;
    const e = addEnemy(s, 100, 100, 1000, 'crab');
    drop(s, 'lightning', 100, 100);
    expect(1000 - e.hp).toBe(9);
    drop(s, 'slime', 100, 100); // 5 direct, then the pop at full strength
    expect(1000 - e.hp).toBe(9 + 5 + 34);
    expect(e.shell).toBe(false);
    drop(s, 'lightning', 100, 100);
    expect(1000 - e.hp).toBe(48 + 18);
  });

  it('is worth 25 points and 3 XP', () => {
    const s = room();
    addEnemy(s, 100, 100, 1, 'crab');
    drop(s, 'slime', 100, 100);
    expect(s.score.kills).toBe(25);
    expect(s.crystals.map((c) => c.xp)).toEqual([3]);
  });
});

describe('the round', () => {
  it('keeps the kind of a spawn that has to move to another vent', () => {
    const s = room();
    s.vents = [{ id: 1, kind: 'spitter', x: 240, y: 150, ticks: 1 }]; // the player stands on it
    step(s, idle);
    expect(s.enemies).toHaveLength(0);
    expect(s.vents.map((v) => v.kind)).toEqual(['spitter']);
  });

  it('gives nobody an attack in their first second, and more health by the minute', () => {
    const s = createState(3);
    const seen = new Set<number>();
    while (!s.outcome) {
      if (s.draft) skipDraft(s);
      s.player.invuln = 2;
      step(s, idle);
      for (const e of s.enemies) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        const minutes = Math.floor(s.tick / sec(60));
        expect(e.hp).toBe(Math.round(ENEMIES[e.kind].hp * (1 + 0.08 * minutes)));
        expect(e.readyAt).toBeGreaterThanOrEqual(s.tick + 59);
      }
      // Leave room under the cap, so every group arrives.
      if (s.enemies.length > 8) s.enemies.shift();
    }
  });

  it('brings Fleas from the second minute, one Spitter from the third, and keeps coming faster', () => {
    const first: Record<string, number> = {};
    // The rush band ends at the 8:55 sweep: spawning, then the boss clear at 9:00.
    const bands = [sec(60), sec(120), sec(210), sec(300), sec(390), sec(535), ROUND_TICKS];
    const spawned = [0, 0, 0, 0, 0, 0, 0], fleas = [0, 0, 0, 0, 0, 0, 0], spitters = [0, 0, 0, 0, 0, 0, 0], crabs = [0, 0, 0, 0, 0, 0, 0];
    for (let seed = 1; seed <= 20; seed++) {
      const s = createState(seed);
      const seen = new Set<number>();
      while (!s.outcome) {
        if (s.draft) skipDraft(s);
        s.player.invuln = 2;
        step(s, idle);
        const band = bands.findIndex((end) => s.tick <= end - Number(end < ROUND_TICKS));
        for (const e of s.enemies) {
          if (seen.has(e.id)) continue;
          seen.add(e.id);
          spawned[band]++;
          if (e.kind === 'flea') fleas[band]++;
        }
        for (const e of s.enemies) first[e.kind] = Math.min(first[e.kind] ?? Infinity, s.tick);
        const alive = (kind: string) => [...s.enemies, ...s.vents].filter((e) => e.kind === kind).length;
        spitters[band] = Math.max(spitters[band], alive('spitter'));
        crabs[band] = Math.max(crabs[band], alive('crab'));
        // Leave room under the cap, so every group arrives.
        const spare = s.enemies.findIndex((e) => e.kind === 'gloop' || e.kind === 'flea');
        if (s.enemies.length > 8 && spare >= 0) s.enemies.splice(spare, 1);
      }
    }
    expect(first.flea).toBeGreaterThanOrEqual(sec(60));
    expect(first.flea).toBeLessThan(sec(120));
    expect(first.spitter).toBeGreaterThanOrEqual(sec(120));
    expect(first.spitter).toBeLessThan(sec(210));
    expect(spitters.slice(0, 5)).toEqual([0, 0, 1, 2, 2]);
    expect(crabs.slice(0, 5)).toEqual([0, 0, 0, 1, 1]);
    // From the cross-pressure band on, a group split across two vents checks its
    // species caps twice, so the peak may briefly reach twice the band's cap.
    for (const i of [5, 6]) {
      expect(spitters[i]).toBeLessThanOrEqual(8);
      expect(crabs[i]).toBeLessThanOrEqual(4);
    }
    const perSecond = spawned.map((n, i) => n / 20 / ((bands[i] - (bands[i - 1] ?? 0)) / 60));
    // Bands 1–5 keep the plan's rates; after the sweep and into the boss, nothing spawns.
    for (const [i, rate] of [0.8, 1.0, 1.15, 1.3, 1.5].entries()) {
      expect(Math.abs(perSecond[i + 1] / rate - 1), `band ${i + 1}: ${perSecond[i + 1]}`).toBeLessThan(0.15);
    }
    expect(perSecond[6]).toBe(0);
    for (const i of [1, 2, 3, 4, 5]) expect(fleas[i] / spawned[i]).toBeGreaterThan(0.15);
  });

  it('sends each last call group from two opposite vents', () => {
    const s = room();
    s.tick = LAST_CALL;
    s.spawnBudget = s.groupSize = 6;
    step(s, idle);
    expect(s.vents).toHaveLength(6);
    const middle = (from: number) => {
      const half = s.vents.slice(from, from + 3);
      return { x: half.reduce((n, v) => n + v.x, 0) / 3, y: half.reduce((n, v) => n + v.y, 0) / 3 };
    };
    const a = middle(0), b = middle(3);
    expect(Math.abs(a.x + b.x - 480)).toBeLessThan(12);
    expect(Math.abs(a.y + b.y - 300)).toBeLessThan(12);
  });

  it('marks where a walking player is heading: every Flea, and every other Spitter', () => {
    for (const [kind, id, leads] of [['flea', 100, true], ['flea', 101, true], ['spitter', 100, false], ['spitter', 101, true]] as const) {
      const s = room();
      s.player.invuln = 1e9;
      const e = addEnemy(s, 150, 150, 1000, kind);
      Object.assign(e, { id, readyAt: 0 });
      step(s, { ...idle, moveY: -1 });
      expect(e.act).toBe('tell');
      if (leads) expect(e.dirY).toBeLessThan(-0.4);
      else expect(e.dirY).toBeGreaterThan(-0.05);
    }
  });

  it.each([['flea', 100], ['spitter', 101], ['gloop', 101]] as const)('a %s is not fooled into turning its back on someone walking at it', (kind, id) => {
    for (const gap of [25, 45, 65, 90, 115]) {
      const s = room();
      s.player.invuln = 1e9;
      s.passives.shoes = 2;
      const e = addEnemy(s, 240 - gap, 150, 1000, kind);
      Object.assign(e, { id, readyAt: 0 });
      step(s, { ...idle, moveX: -1 });
      if (kind === 'gloop') expect(e.x, `${gap} px`).toBeGreaterThan(240 - gap);
      else if (e.act === 'tell') expect(e.dirX, `${gap} px`).toBeGreaterThan(0.9);
      else expect(kind === 'flea' && gap > FLEA.range).toBe(true);
    }
  });

  it('never marks a line away from the player, even one sliding along a wall', () => {
    for (let x = 30; x <= 450; x += 30) for (const y of [45, 60, 80, 220, 240, 255]) for (let k = 0; k < 8; k++) for (let a = 0; a < 8; a++) {
      const s = room();
      Object.assign(s.player, { x, y, invuln: 1e9 });
      const ex = x + Math.cos(a * Math.PI / 4) * 50, ey = y + Math.sin(a * Math.PI / 4) * 50;
      if (ex < 30 || ex > 450 || ey < 52 || ey > 248) continue;
      const e = addEnemy(s, ex, ey, 1000, 'flea');
      e.readyAt = 0;
      step(s, { ...idle, moveX: Math.cos(k * Math.PI / 4), moveY: Math.sin(k * Math.PI / 4) });
      expect(e.act).toBe('tell');
      expect(e.dirX * (s.player.x - e.x) + e.dirY * (s.player.y - e.y), `${x},${y} walk ${k} flea ${a}`).toBeGreaterThan(0);
    }
  });

  it('every other walker cuts the corner, and everything stays direct against someone standing', () => {
    const climb = (id: number, moveY: number) => {
      const s = room();
      const e = addEnemy(s, 80, 150, 1000);
      e.id = id;
      for (let i = 0; i < 30; i++) step(s, { ...idle, moveY });
      return 150 - e.y;
    };
    expect(climb(101, -1)).toBeGreaterThan(climb(100, -1) + 2);
    expect(climb(101, 0)).toBe(0);
  });

  it('aims at the wall, not through it', () => {
    const s = room();
    Object.assign(s.player, { y: 50, invuln: 1e9 });
    const e = addEnemy(s, 170, 50, 1000, 'flea');
    e.readyAt = 0;
    step(s, { ...idle, moveY: -1 });
    expect(e.act).toBe('tell');
    expect(e.dirY).toBeGreaterThan(-0.12);
  });

  it('last call splits each group between two opposite vents', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = createState(seed);
      Object.assign(s, { tick: LAST_CALL, spawnBudget: 6, groupSize: 6 });
      Object.assign(s.player, { x: 30, y: 150 });
      step(s, idle);
      expect(s.vents).toHaveLength(6);
      for (const v of s.vents) expect(Math.hypot(v.x - s.player.x, v.y - s.player.y)).toBeGreaterThan(60);
      expect(s.groupSize).toBeGreaterThanOrEqual(2);
      expect(s.groupSize).toBeLessThanOrEqual(5);
    }
  });

  it('reports each warning and each cracked shell once, for the sounds', () => {
    const s = room();
    s.player.invuln = 1e9;
    addEnemy(s, 150, 150, 1000, 'flea').readyAt = 0;
    expect(step(s, idle).filter((e) => e.type === 'tell')).toEqual([{ type: 'tell', kind: 'flea' }]);
    expect(step(s, idle).filter((e) => e.type === 'tell')).toEqual([]);
    addEnemy(s, 100, 100, 1000, 'crab');
    drop(s, 'slime', 100, 100);
    expect(drop(s, 'lightning', 100, 100).filter((e) => e.type === 'crack')).toHaveLength(1);
    drop(s, 'slime', 100, 100);
    expect(drop(s, 'lightning', 100, 100).filter((e) => e.type === 'crack')).toHaveLength(0);
  });

  it('opens with one, two, then three Gloops', () => {
    const s = createState(1);
    const seen = new Set<number>();
    const at: number[] = [];
    while (s.tick < sec(24)) {
      s.player.invuln = 2;
      step(s, idle);
      for (const e of s.enemies) if (!seen.has(e.id)) { seen.add(e.id); at.push(Math.floor(s.tick / 60)); }
    }
    expect(at).toEqual([0, 7, 7, 16, 16, 16]);
  });

  it('cannot be won by running from everything and never throwing', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = createState(seed);
      while (!s.outcome) {
        if (s.draft) skipDraft(s);
        // Away from every body and shot nearby, and gently back to the middle.
        let moveX = (240 - s.player.x) / 80, moveY = (150 - s.player.y) / 80;
        for (const o of [...s.enemies, ...s.bullets]) {
          const dx = s.player.x - o.x, dy = s.player.y - o.y, d = Math.hypot(dx, dy) || 1;
          if (d < 90) { moveX += (dx / d) * (50 / d); moveY += (dy / d) * (50 / d); }
        }
        step(s, { ...idle, moveX, moveY, dash: s.enemies.some((e) => Math.hypot(e.x - s.player.x, e.y - s.player.y) < 18) });
      }
      expect(s.outcome, `seed ${seed}`).toBe('hearts');
    }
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
