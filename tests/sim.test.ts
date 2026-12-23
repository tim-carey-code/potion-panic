import { describe, expect, it } from 'vitest';
import { DELIVERIES, ELEMENTS } from '../src/content/potions';
import { BOMB_FLIGHT, FLOOR, PATCH, PLAYER, ROUND_TICKS, sec } from '../src/sim/constants';
import { skipDraft } from '../src/sim/draft';
import { addEnemy, aimPoint, createState, impact, makePotion, step, totalScore } from '../src/sim/sim';
import type { GameEvent, Input, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 300, aimY: 150, fireA: false, fireB: false, dash: false };

/** A room with the scripted spawns pushed out of the way. */
function room(): State {
  const s = createState(1);
  s.tick = 100;
  s.player.x = 40;
  s.player.y = 240;
  return s;
}

function run(s: State, ticks: number, input: Partial<Input> = {}) {
  const log: { tick: number; event: GameEvent }[] = [];
  for (let i = 0; i < ticks; i++) {
    if (s.draft) skipDraft(s);
    for (const event of step(s, { ...idle, ...input })) log.push({ tick: s.tick, event });
  }
  return log;
}

const goo = (s: State) => makePotion(s, { element: 'slime', delivery: 'bomb' });
const spark = (s: State) => makePotion(s, { element: 'lightning', delivery: 'bolt' });
const row = (s: State, xs: number[], y = 100) => xs.forEach((x) => impact(s, goo(s), x, y));

describe('Conductor', () => {
  it('passes the worked three-puddle test', () => {
    const s = room();
    row(s, [100, 136, 172, 220]);
    const dummy = addEnemy(s, 118, 100, 1000);
    const start = s.tick;
    const events = impact(s, spark(s), 88, 100);
    expect(s.patches.map((p) => p.x)).toEqual([220]);
    const pops = events.filter((e) => e.type === 'pop').map(() => s.tick - start);
    for (let i = 0; i < 6; i++) {
      // Enemies are frozen in place: only the chain is stepped.
      const before = { x: dummy.x, y: dummy.y };
      for (const e of step(s, idle)) if (e.type === 'pop') pops.push(s.tick - start);
      Object.assign(dummy, before);
    }
    expect(pops).toEqual([0, 3, 6]);
    // 34 + 8 from the first two circles; the third is out of range.
    expect(1000 - dummy.hp).toBe(42);
  });

  it('works in both orders', () => {
    const s = room();
    impact(s, spark(s), 100, 100);
    impact(s, spark(s), 120, 100);
    impact(s, goo(s), 95, 100);
    expect(s.bestChain).toBe(2);
    expect(s.patches).toHaveLength(0);
  });

  it('links tangent circles and leaves disconnected ones', () => {
    const s = room();
    row(s, [100, 140, 181]);
    impact(s, spark(s), 90, 100);
    expect(s.bestChain).toBe(2);
    expect(s.patches.map((p) => p.x)).toEqual([181]);
  });

  it('does not join two groups through the trigger', () => {
    const s = room();
    row(s, [100, 150]);
    impact(s, spark(s), 122, 100);
    expect(s.bestChain).toBe(1);
    expect(s.patches.map((p) => p.x)).toEqual([150]); // equidistant would pick the oldest
  });

  it('takes at most 12 patches and leaves the rest', () => {
    const s = room();
    row(s, Array.from({ length: 13 }, (_, i) => 40 + i * 30));
    impact(s, spark(s), 30, 100);
    expect(s.bestChain).toBe(12);
    expect(s.patches).toHaveLength(1);
    expect(s.score.chains).toBe(5 * 12 ** 2);
  });

  it('consumes fuel once', () => {
    const s = room();
    row(s, [100, 130]);
    impact(s, spark(s), 90, 100);
    impact(s, spark(s), 90, 100);
    expect(s.chainsTriggered).toBe(1);
    expect(s.patches.map((p) => p.element)).toEqual(['lightning']);
  });

  it('caps damage per creature at full, quarter, quarter', () => {
    const s = room();
    row(s, [100, 104, 108, 112, 116]);
    const dummy = addEnemy(s, 108, 100, 1000);
    impact(s, spark(s), 80, 100);
    for (let i = 0; i < 20; i++) {
      step(s, idle);
      dummy.x = 108;
      dummy.y = 100;
    }
    expect(1000 - dummy.hp).toBe(34 + 8 + 8);
  });

  it('ignores an expired puddle', () => {
    const s = room();
    impact(s, goo(s), 100, 100);
    s.tick += PATCH.life;
    impact(s, spark(s), 100, 100);
    expect(s.chainsTriggered).toBe(0);
  });

  it('damages on the bolt burst radius, not the patch radius', () => {
    const s = room();
    const edge = addEnemy(s, 100 + DELIVERIES.bolt.hit + 6, 100, 1000); // 15 px: still hit
    const beyond = addEnemy(s, 100 + DELIVERIES.bolt.hit + 7, 100, 1000); // 16 px: misses
    impact(s, spark(s), 100, 100);
    expect(1000 - edge.hp).toBe(ELEMENTS.lightning.damage);
    expect(beyond.hp).toBe(1000);
    // The landed puddle keeps its full patch radius either way.
    expect(s.patches).toHaveLength(1);
    expect(s.patches[0].r).toBe(DELIVERIES.bolt.radius);
  });

  it('keeps the bomb blast radius', () => {
    const s = room();
    const edge = addEnemy(s, 100 + DELIVERIES.bomb.radius + 6, 100, 1000); // 26 px: still hit
    const beyond = addEnemy(s, 100 + DELIVERIES.bomb.radius + 7, 100, 1000); // 27 px: misses
    impact(s, goo(s), 100, 100);
    expect(1000 - edge.hp).toBe(ELEMENTS.slime.damage);
    expect(beyond.hp).toBe(1000);
  });

  it('keeps at most 40 live patches, evicting the oldest', () => {
    const s = room();
    for (let i = 0; i < 45; i++) impact(s, goo(s), 20 + i * 9, 100);
    expect(s.patches).toHaveLength(PATCH.max);
    expect(s.patches[0].x).toBe(20 + 5 * 9);
  });

  it('is set off by a thrown bolt that reaches the first puddle', () => {
    const s = room();
    s.player.x = 60;
    s.player.y = 100;
    row(s, [100, 136, 172]);
    step(s, { ...idle, fireB: true, aimX: 172, aimY: 100 });
    run(s, 30);
    expect(s.bestChain).toBe(3);
  });

  it('is set off by a bolt passing over a puddle short of its target', () => {
    const s = room();
    s.player.x = 60;
    s.player.y = 100;
    row(s, [100, 130]);
    step(s, { ...idle, fireB: true, aimX: 200, aimY: 100 });
    run(s, 30);
    expect(s.bestChain).toBe(2);
  });

  it('stops a bolt on a creature in its path', () => {
    const s = room();
    s.player.x = 60;
    s.player.y = 100;
    const inTheWay = addEnemy(s, 110, 100, 1000);
    step(s, { ...idle, fireB: true, aimX: 200, aimY: 100 });
    run(s, 30);
    expect(inTheWay.hp).toBeLessThan(1000);
  });
});

describe('player', () => {
  it('respects both flask cooldowns while held', () => {
    const s = room();
    const throws = run(s, 58, { fireA: true, fireB: true, aimX: 40, aimY: 200 })
      .filter((l) => l.event.type === 'throw');
    const ticks = (flask: number) =>
      throws.filter((l) => l.event.type === 'throw' && l.event.flask === flask).map((l) => l.tick - 101);
    expect(ticks(0)).toEqual([0, DELIVERIES.bomb.cooldown, DELIVERIES.bomb.cooldown * 2]);
    expect(ticks(1)).toEqual([0, 19, 38, 57]);
  });

  it('clamps aim to reach and floor', () => {
    expect(aimPoint({ x: 100, y: 150 }, 400, 150)).toEqual({ x: 100 + PLAYER.reach, y: 150 });
    expect(aimPoint({ x: 30, y: 50 }, 0, 0).y).toBe(FLOOR.y1);
  });

  it('dashes 48 px and is untouchable meanwhile', () => {
    const s = room();
    s.player.x = 100;
    s.player.y = 150;
    addEnemy(s, 120, 150, 1000);
    run(s, 1, { moveX: 1, dash: true });
    run(s, PLAYER.dashTicks - 1);
    expect(s.player.x).toBeCloseTo(100 + PLAYER.dashDistance, 0);
    expect(s.player.hearts).toBe(PLAYER.hearts);
  });

  it('loses one heart per hit with a grace period, and dies at zero', () => {
    const s = room();
    const e = addEnemy(s, s.player.x, s.player.y, 1e9);
    const hurtAt: number[] = [];
    while (!s.outcome) {
      e.x = s.player.x;
      e.y = s.player.y;
      for (const ev of step(s, idle)) if (ev.type === 'hurt') hurtAt.push(s.tick);
    }
    expect(s.outcome).toBe('hearts');
    expect(hurtAt).toHaveLength(PLAYER.hearts);
    expect(hurtAt[1] - hurtAt[0]).toBe(PLAYER.invuln);
    const tick = s.tick;
    run(s, 10);
    expect(s.tick).toBe(tick);
  });

  it('a killed enemy cannot hit on the same tick', () => {
    const s = room();
    addEnemy(s, s.player.x, s.player.y, 1);
    s.shots.push({
      id: 999, flask: 0, potion: goo(s), x: 40, y: 240, fromX: 40, fromY: 240, toX: 40, toY: 240,
      age: BOMB_FLIGHT, split: false, skip: [],
    });
    step(s, idle);
    expect(s.player.hearts).toBe(PLAYER.hearts);
  });
});

describe('round', () => {
  it('reset gives a clean state that shares nothing with the last run', () => {
    const used = createState(7);
    run(used, sec(40), { fireA: true, fireB: true });
    const fresh = createState(7);
    expect(fresh).toMatchObject({ tick: 0, enemies: [], patches: [], chains: [], shots: [], vents: [], outcome: null });
    expect(fresh.player.hearts).toBe(PLAYER.hearts);
    expect(fresh.score).toEqual({ kills: 0, chains: 0, hearts: 0, skips: 0, xp: 0, boss: 0, time: 0 });
  });

  it('supplies two linked puddles at 25 s if there has been no chain', () => {
    const s = createState(3);
    s.player.invuln = 1e9;
    run(s, sec(25));
    expect(s.patches).toHaveLength(2);
    impact(s, spark(s), s.patches[0].x, s.patches[0].y);
    expect(s.bestChain).toBe(2);
  });

  it('still supplies the fixture after only one-puddle pops', () => {
    const s = createState(3);
    s.player.invuln = 1e9;
    run(s, sec(10));
    impact(s, goo(s), s.player.x + 26, s.player.y);
    impact(s, spark(s), s.player.x + 26, s.player.y);
    expect(s.bestChain).toBe(1); // a pop, but not a chain: hints and the pipe stay
    run(s, sec(25) - sec(10));
    expect(s.patches).toHaveLength(2);
  });

  it('skips the fixture once a real chain has happened', () => {
    const s = createState(3);
    s.player.invuln = 1e9;
    run(s, sec(10));
    row(s, [s.player.x + 26, s.player.x + 62], s.player.y);
    impact(s, spark(s), s.player.x + 26, s.player.y);
    expect(s.bestChain).toBe(2);
    run(s, sec(25) - sec(10));
    expect(s.patches).toHaveLength(0);
  });

  it("calls Time's up at 180 s with a heart bonus", () => {
    const s = createState(3);
    s.player.invuln = 1e9;
    run(s, ROUND_TICKS);
    expect(s.outcome).toBe('retest');
    expect(s.score.hearts).toBe(500);
    expect(totalScore(s)).toBeGreaterThanOrEqual(500);
  });

  it('never spawns within 80 px of the player', () => {
    const s = createState(11);
    s.player.invuln = 1e9;
    for (let i = 0; i < ROUND_TICKS; i++) {
      const before = new Set(s.enemies.map((e) => e.id));
      if (s.draft) skipDraft(s);
      step(s, { ...idle, moveX: Math.sin(i / 90), moveY: Math.cos(i / 130) });
      for (const e of s.enemies) {
        if (!before.has(e.id)) expect(Math.hypot(e.x - s.player.x, e.y - s.player.y)).toBeGreaterThanOrEqual(80);
      }
      expect(s.enemies.length).toBeLessThanOrEqual(52);
    }
  });

  it('replays identically from a seed, including a save and load mid-run', () => {
    const input = (i: number): Input => ({
      ...idle, moveX: Math.sin(i / 60), moveY: Math.cos(i / 45), fireA: true, fireB: i % 90 > 70,
      aimX: 240 + 100 * Math.sin(i / 30), aimY: 150 + 60 * Math.cos(i / 30),
    });
    const a = createState(42);
    let b = createState(42);
    for (let i = 0; i < sec(60); i++) {
      if (a.draft) skipDraft(a);
      if (b.draft) skipDraft(b);
      step(a, input(i));
      step(b, input(i));
      if (i % 617 === 0 || b.chains.length) b = JSON.parse(JSON.stringify(b));
    }
    expect(a.chainsTriggered).toBeGreaterThan(0);
    expect(b).toEqual(a);
  });

  it('replays identically through a trap waiting to arm and a boss phase change', () => {
    const input = (i: number): Input => ({
      ...idle, moveX: Math.sin(i / 60), moveY: Math.cos(i / 45), fireA: true, fireB: true,
      aimX: 240 + 60 * Math.sin(i / 30), aimY: 132 + 20 * Math.cos(i / 30),
    });
    const a = createState(7);
    a.player.invuln = 1e9;
    a.flasks[0] = { element: 'slime', delivery: 'trap', modifier: null };
    let b = JSON.parse(JSON.stringify(a));
    let snapTaken = false, sawPhase = false;
    for (let i = 0; i < sec(650) && !(snapTaken && sawPhase); i++) {
      for (const st of [a, b]) {
        if (st.draft) skipDraft(st);
        step(st, input(i));
      }
      // Snapshot a trap that has landed but not armed yet, like a save mid-arming.
      if (!snapTaken && a.traps.some((t) => t.armedAt > a.tick)) { b = JSON.parse(JSON.stringify(a)); snapTaken = true; }
      if (a.boss && a.boss.phase >= 2) sawPhase = true;
      if (i % 400 === 0) b = JSON.parse(JSON.stringify(b));
    }
    expect(snapTaken).toBe(true); // a trap really did sit waiting to arm mid-run
    expect(sawPhase).toBe(true); // the fight crossed a phase threshold
    expect(b).toEqual(a);
  });
});
