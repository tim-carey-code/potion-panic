import { describe, expect, it } from 'vitest';
import { ENEMIES, MOP } from '../src/content/enemies';
import { BOSS_AT, HEART, SWEEP_AT, sec } from '../src/sim/constants';
import { addEnemy, createState, step, totalScore } from '../src/sim/sim';
import { damageEnemy } from '../src/sim/status';
import type { GameEvent, Input, Patch, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 300, aimY: 150, fireA: false, fireB: false, dash: false };

/** Step forward, pinning every creature where it is. */
function hold(s: State, ticks: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const at = s.enemies.map((e) => ({ e, x: e.x, y: e.y }));
    events.push(...step(s, idle));
    for (const a of at) { a.e.x = a.x; a.e.y = a.y; }
  }
  return events;
}

function patch(s: State, x: number, y: number, life = sec(4)): Patch {
  const p: Patch = { id: s.nextId++, element: 'slime', x, y, r: 20, born: s.tick, expires: s.tick + life };
  s.patches.push(p);
  return p;
}

describe('the Mop Mimic', () => {
  it('raises its mop for 0.8 s over the nearest live patch, then eats it', () => {
    const s = createState(1);
    s.tick = 100;
    const mop = addEnemy(s, 100, 100, ENEMIES.mop.hp, 'mop');
    const p = patch(s, 100, 100);
    const events = hold(s, 1);
    expect(events.filter((e) => e.type === 'tell')).toEqual([{ type: 'tell', kind: 'mop' }]);
    expect(mop.patchId).toBe(p.id);
    expect(mop.actUntil - s.tick).toBe(MOP.tell);
    expect(s.patches).toContainEqual(p);
    const rest = hold(s, MOP.tell);
    expect(rest.filter((e) => e.type === 'eat')).toEqual([{ type: 'eat', x: p.x, y: p.y }]);
    expect(s.patches).not.toContainEqual(p);
    expect(mop.act).toBe('walk');
    expect(mop.patchId).toBeUndefined();
  });

  it('loses the patch to expiry mid-tell: no meal, and it looks for the next one', () => {
    const s = createState(1);
    s.tick = 100;
    const mop = addEnemy(s, 100, 100, ENEMIES.mop.hp, 'mop');
    patch(s, 100, 100, 30); // expires well before the tell ends
    hold(s, 1);
    expect(mop.patchId).toBeDefined();
    const events = hold(s, MOP.tell + 1);
    expect(events.filter((e) => e.type === 'eat')).toEqual([]);
    expect(mop.act).toBe('walk');
    // With no other fuel it goes back to chasing the player.
    expect(s.patches).toHaveLength(0);
  });

  it('loses the patch to a chain mid-tell: no meal', () => {
    const s = createState(1);
    s.tick = 100;
    const mop = addEnemy(s, 100, 100, ENEMIES.mop.hp, 'mop');
    const p = patch(s, 100, 100);
    hold(s, 1);
    // A chain reservation removes the patch from the floor.
    s.patches = s.patches.filter((q) => q !== p);
    const events = hold(s, MOP.tell);
    expect(events.filter((e) => e.type === 'eat')).toEqual([]);
  });

  it('stays at most two across live and pending vents', () => {
    const alive = (s: State) => [...s.enemies, ...s.vents].filter((e) => e.kind === 'mop').length;
    for (let seed = 1; seed <= 12; seed++) {
      const s = createState(seed);
      s.player.invuln = 1e9;
      s.tick = sec(300) - 1;
      let worst = 0;
      while (s.tick < BOSS_AT && !s.outcome) {
        if (s.draft) s.xp = 0, s.draft = null; // drafts stay closed during timing checks
        step(s, idle);
        worst = Math.max(worst, alive(s));
      }
      expect(worst, `seed ${seed}`).toBeLessThanOrEqual(2);
    }
  });
});

describe('heart drops', () => {
  it('every 45th regular kill drops one while hurt, capped at two on the floor', () => {
    const s = createState(1);
    s.player.hearts = 3;
    const foe = addEnemy(s, 400, 100, 1);
    s.kills = HEART.every - 1;
    const events: GameEvent[] = [];
    damageEnemy(s, foe, 10, events);
    expect(events.filter((e) => e.type === 'heartDrop')).toEqual([{ type: 'heartDrop', x: foe.x, y: foe.y }]);
    expect(s.hearts).toHaveLength(1);
    // The next 45th would be the second: allowed. A third is not.
    s.kills = HEART.every - 1;
    damageEnemy(s, addEnemy(s, 410, 100, 1), 10, []);
    expect(s.hearts).toHaveLength(2);
    s.kills = HEART.every - 1;
    damageEnemy(s, addEnemy(s, 420, 100, 1), 10, []);
    expect(s.hearts).toHaveLength(2);
  });

  it('never drops at full health, and a fallen heart heals only while hurt', () => {
    const s = createState(1);
    s.player.hearts = 5;
    s.kills = HEART.every - 1;
    damageEnemy(s, addEnemy(s, 400, 100, 1), 10, []);
    expect(s.hearts).toHaveLength(0);
    // Now hurt, with a heart resting on the player it heals on the first tick.
    s.player.hearts = 3;
    s.hearts.push({ id: s.nextId++, x: s.player.x, y: s.player.y, pulled: false });
    const events = hold(s, 2);
    expect(events.filter((e) => e.type === 'heal')).toHaveLength(1);
    expect(s.player.hearts).toBe(4);
    expect(s.hearts).toHaveLength(0);
  });
});

describe('the boss handoff', () => {
  it('stops warnings and entries at 8:55 and sweeps every pickup to the player', () => {
    const s = createState(1);
    s.tick = SWEEP_AT - 1;
    s.vents.push({ id: 1, kind: 'gloop', x: 100, y: 100, ticks: 1 });
    s.crystals.push({ id: 2, x: 450, y: 250, xp: 1, pulled: false });
    s.hearts.push({ id: 3, x: 450, y: 250, pulled: false });
    step(s, idle);
    expect(s.vents).toEqual([]);
    expect(s.crystals[0].pulled).toBe(true);
    expect(s.hearts[0].pulled).toBe(true);
    for (let i = 0; i < sec(4); i++) step(s, idle);
    expect(s.vents).toEqual([]);
  });

  it('clears regular enemies at 9:00 without kill rewards', () => {
    const s = createState(1);
    s.tick = BOSS_AT - 1;
    addEnemy(s, 100, 100, 1);
    addEnemy(s, 150, 100, 1);
    const kills = s.kills, score = totalScore(s);
    step(s, idle);
    expect(s.enemies).toEqual([]);
    expect(s.kills).toBe(kills);
    expect(totalScore(s)).toBe(score);
    expect(s.crystals).toHaveLength(0);
  });
});
