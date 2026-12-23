import { describe, expect, it } from 'vitest';
import { BOSS, BOSS_AT, ROUND_TICKS, TPS, sec } from '../src/sim/constants';
import { skipDraft } from '../src/sim/draft';
import { REACTIONS } from '../src/content/potions';
import { TRAP } from '../src/content/potions';
import { createState, impact, step } from '../src/sim/sim';
import type { Input, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, dash: false, fireA: false, fireB: false };

/** Step to the tick right after 9:00, with the machine on the floor. */
function bossState(seed = 5): State {
  const s = createState(seed);
  s.player.invuln = 1e9;
  while (s.tick < BOSS_AT) {
    if (s.draft) skipDraft(s);
    step(s, idle);
  }
  expect(s.boss).toBeTruthy();
  expect(s.enemies).toHaveLength(0);
  return s;
}

function run(s: State, ticks: number, input: Input = idle) {
  for (let i = 0; i < ticks; i++) {
    if (s.draft) skipDraft(s);
    step(s, input);
  }
}

const trapPotion = (damage = 10) => ({
  element: 'slime', delivery: 'trap', modifier: null, child: false, damage, hit: 10, r: 10, life: sec(4),
});

function placeKillTrap(s: State) {
  const b = s.boss!;
  s.traps.push({
    id: 9999, flask: 0, potion: trapPotion() as never,
    x: b.x, y: b.y, armedAt: s.tick, expiresAt: s.tick + sec(1), dirX: 0, dirY: 1, replanted: false,
  });
}

describe('the grand bottler', () => {
  it('drops in over the top wall at 9:00, clearing the floor and the drafts', () => {
    const s = bossState();
    expect(s.draft).toBeNull();
    expect(s.boss!.x).toBe(240);
    expect(s.boss!.y).toBeLessThan(130);
    expect(s.tick).toBe(BOSS_AT);
  });

  it('moves through the three phases at the plan thresholds', () => {
    const s = bossState();
    const b = s.boss!;
    b.hp = 900; // just under 60%
    run(s, 1);
    expect(b.phase).toBe(2);
    b.hp = 399; // just under 25%
    run(s, 1);
    expect(b.phase).toBe(3);
    expect(s.enemies).toHaveLength(0); // phase 2 does not bring the crowd back
  });

  it('alternates a telegraphed five-cork fan with warning circles, recovering between', () => {
    const s = bossState();
    const b = s.boss!;
    b.nextPatternAt = s.tick + 1;
    run(s, 2);
    expect(b.pattern?.kind).toBe('fan'); // the first pattern is the fan
    const before = s.bullets.length;
    run(s, sec(0.7)); // telegraph resolves
    expect(s.bullets.length - before).toBe(BOSS.fanCorks);
    expect(b.pattern).toBeNull();
    run(s, BOSS.recovery[0]); // exactly the recovery, and the next telegraph opens
    expect(b.pattern?.kind).toBe('circles');
    const spots = b.pattern?.kind === 'circles' ? b.pattern.spots : [];
    expect(spots).toHaveLength(3);
    const spread = Math.hypot(spots[2].x - spots[0].x, spots[2].y - spots[0].y);
    expect(spread).toBeGreaterThan(BOSS.circles.spacing * 1.5);
  });

  it('bursts the circles and opens the valve, lifting the next reaction blow by half', () => {
    const s = bossState();
    const b = s.boss!;
    b.hp = b.maxHp - 1000; // phase 2, out of threshold territory
    b.pattern = { kind: 'circles', at: s.tick + 1, spots: [{ x: s.player.x, y: s.player.y }] };
    run(s, 2);
    expect(b.pattern).toBeNull();
    expect(s.tick < b.valveUntil).toBe(true);
    const before = b.hp;
    s.patches.push({ id: 1, element: 'slime', x: s.player.x, y: s.player.y, r: 20, born: s.tick, expires: s.tick + sec(4) });
    impact(s, { element: 'fire', delivery: 'bomb', modifier: null, child: false, damage: 1, hit: 10, r: 12, life: sec(4) } as never, s.player.x, s.player.y);
    run(s, 1);
    expect(before - b.hp).toBe(Math.floor(REACTIONS[1].damage * 1.5)); // Hot Jam, valve-boosted
  });

  it('takes one damage record per chain from a reaction, no matter the size', () => {
    const s = bossState();
    const b = s.boss!;
    const before = b.hp;
    s.patches.push({ id: 1, element: 'slime', x: b.x, y: b.y + 60, r: 20, born: s.tick, expires: s.tick + sec(4) });
    s.patches.push({ id: 2, element: 'slime', x: b.x, y: b.y + 20, r: 20, born: s.tick, expires: s.tick + sec(4) });
    impact(s, { element: 'fire', delivery: 'bomb', modifier: null, child: false, damage: 1, hit: 10, r: 12, life: sec(4) } as never, b.x, b.y + 60);
    run(s, 1);
    expect(before - b.hp).toBe(REACTIONS[1].damage); // Hot Jam, once
  });

  it('keeps the slime service coming every eight seconds on the player\'s side', () => {
    const s = bossState();
    s.player.x = 100;
    const b = s.boss!;
    b.nextSpillAt = s.tick + 1;
    run(s, 2);
    expect(s.patches).toHaveLength(3);
    expect(s.patches.every((p) => p.element === 'slime')).toBe(true);
    expect(s.patches.every((p) => p.x < 240)).toBe(true); // the player's half
    expect(Math.abs(s.patches[0].x - s.patches[1].x)).toBeLessThanOrEqual(BOSS.spill.radius * 2);
    expect(Math.abs(s.patches[1].x - s.patches[2].x)).toBeLessThanOrEqual(BOSS.spill.radius * 2);
  });

  it('warns two far Gloops every six seconds in phase 2', () => {
    const s = bossState();
    const b = s.boss!;
    b.hp = b.maxHp - 1000;
    b.nextGloopsAt = s.tick + 1;
    run(s, 2);
    expect(s.vents.filter((v) => v.kind === 'gloop')).toHaveLength(2);
  });

  it('marks a slow sweep and hurts anyone standing in the band', () => {
    const s = bossState();
    const b = s.boss!;
    b.hp = b.maxHp - 1000; // phase 2
    b.nextSweepAt = s.tick + 1;
    s.player.invuln = 0;
    run(s, 2);
    expect(b.sweep).toBeTruthy();
    const start = b.sweep!.x;
    run(s, BOSS.sweep.warn);
    expect(Math.abs(b.sweep!.x - start)).toBeLessThanOrEqual(BOSS.sweep.speed * 2); // at most two steps of motion
    s.player.x = b.sweep!.x; // stand in the band
    const hearts = s.player.hearts;
    run(s, 1);
    expect(s.player.hearts).toBe(hearts - 1);
  });

  it('alternates fans and slime spills faster in phase 3', () => {
    const s = bossState();
    const b = s.boss!;
    b.hp = 100; // phase 3
    b.lastKind = 'fan';
    b.nextPatternAt = s.tick + 1;
    run(s, 2);
    expect(b.pattern).toBeNull();
    expect(s.patches).toHaveLength(3); // the spill was the pattern
    expect(b.nextPatternAt).toBeGreaterThan(s.tick); // one second of recovery
    run(s, BOSS.recovery[2] + 1);
    expect(b.pattern?.kind).toBe('fan');
  });

  it('wins on the killing hit even if it lands on the bell tick', () => {
    const s = bossState();
    const b = s.boss!;
    while (s.tick < ROUND_TICKS - 1) {
      if (s.draft) skipDraft(s);
      step(s, idle);
    }
    b.hp = 1;
    placeKillTrap(s);
    const events = step(s, idle);
    expect(s.outcome).toBe('passed');
    expect(events.some((e) => e.type === 'win')).toBe(true);
  });

  it('scores the stamp, the whole seconds left, the hearts and the crystals', () => {
    const s = bossState();
    s.boss!.hp = 1;
    placeKillTrap(s);
    run(s, 1);
    const whole = Math.floor((ROUND_TICKS - s.tick) / TPS);
    expect(s.score.boss).toBe(BOSS.score.win);
    expect(s.score.time).toBe(BOSS.score.perSecond * whole);
    expect(s.score.hearts).toBe(100 * s.player.hearts);
  });

  it('takes trap direct hits and bounces on toward the machine', () => {
    const s = bossState();
    const b = s.boss!;
    const before = b.hp;
    s.traps.push({
      id: 9998, flask: 0, potion: { ...trapPotion(), modifier: 'bounce' } as never,
      x: b.x + 30, y: b.y, armedAt: s.tick, expiresAt: s.tick + sec(1), dirX: 0, dirY: 1, replanted: false,
    });
    run(s, 1);
    expect(before - b.hp).toBe(Math.floor(10 * TRAP.bonus)); // detonations hit 1.5x harder
    expect(s.traps.some((t) => t.id === 9998)).toBe(true); // bounced on toward the boss
  });
});
