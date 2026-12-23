import { describe, expect, it } from 'vitest';
import { ELEMENTS, reactionFor, type Element } from '../src/content/potions';
import { PATCH, PLAYER, ROUND_TICKS, sec } from '../src/sim/constants';
import { sparkTarget } from '../src/sim/assist';
import { skipDraft } from '../src/sim/draft';
import { addEnemy, createState, impact, makePotion, step } from '../src/sim/sim';
import { speedFactor } from '../src/sim/status';
import type { Delivery, Input, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 300, aimY: 150, fireA: false, fireB: false, dash: false };

function room(): State {
  const s = createState(1);
  s.tick = 100;
  s.player.x = 40;
  s.player.y = 240;
  return s;
}

const potion = (s: State, element: Element, delivery: Delivery = 'bolt') => makePotion(s, { element, delivery });

/** Step the game while holding every creature where it is. */
function hold(s: State, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    const at = s.enemies.map((e) => ({ e, x: e.x, y: e.y }));
    step(s, idle);
    for (const a of at) { a.e.x = a.x; a.e.y = a.y; }
  }
}

// The plan's reaction table: damage and radius per activated patch.
const TABLE: [Element, Element, string, number, number][] = [
  ['slime', 'lightning', 'conductor', 34, 30],
  ['slime', 'fire', 'hotJam', 20, 26],
  ['slime', 'ice', 'coldSnap', 22, 28],
  ['fire', 'ice', 'steamPop', 28, 32],
  ['fire', 'lightning', 'flashFry', 42, 22],
  ['ice', 'lightning', 'shatter', 30, 26],
];

describe('reactions', () => {
  for (const [a, b, id, damage, radius] of TABLE) {
    for (const [first, second] of [[a, b], [b, a]]) {
      it(`${first} then ${second} is ${id}`, () => {
        const s = room();
        impact(s, potion(s, first), 100, 100);
        // Past the trigger's own hit area, so only the reaction can reach them.
        const edge = addEnemy(s, 100 + radius + 6, 100, 1000);
        const beyond = addEnemy(s, 100 + radius + 7, 100, 1000);
        const events = impact(s, potion(s, second), 80, 100);
        expect(events).toContainEqual({ type: 'chain', size: 1, reaction: id });
        expect(s.patches).toHaveLength(0);
        expect(1000 - edge.hp).toBe(damage);
        expect(beyond.hp).toBe(1000);
      });
    }
  }

  it('the same element only joins', () => {
    for (const element of Object.keys(ELEMENTS) as Element[]) {
      expect(reactionFor(element, element)).toBeUndefined();
      const s = room();
      impact(s, potion(s, element), 100, 100);
      impact(s, potion(s, element), 110, 100);
      expect(s.chainsTriggered).toBe(0);
      expect(s.patches).toHaveLength(2);
    }
  });

  function react(first: Element, second: Element, prepare: (s: State) => ReturnType<typeof addEnemy>) {
    const s = room();
    impact(s, potion(s, first), 100, 100);
    const e = prepare(s);
    impact(s, potion(s, second), 80, 100);
    return { s, e };
  }

  it('Flash Fry hits burning creatures 10 harder', () => {
    const { e } = react('fire', 'lightning', (s) => {
      const e = addEnemy(s, 120, 100, 1000);
      e.burnUntil = s.tick + 60;
      e.burnAt = s.tick + 60;
      return e;
    });
    expect(1000 - e.hp).toBe(52);
  });

  it('Shatter hits frozen creatures 20 harder, then thaws them', () => {
    const { s, e } = react('ice', 'lightning', (s) => {
      const e = addEnemy(s, 120, 100, 1000);
      e.freezeUntil = s.tick + 60;
      return e;
    });
    expect(1000 - e.hp).toBe(50);
    expect(e.freezeUntil).toBe(s.tick);
    expect(e.immuneUntil).toBe(s.tick + sec(1.5));
  });

  it('Cold Snap freezes for 0.8 s, then immunity holds for 1.5 s', () => {
    const { s, e } = react('slime', 'ice', (s) => addEnemy(s, 120, 100, 1000));
    expect(e.freezeUntil - s.tick).toBe(sec(0.8));
    expect(e.immuneUntil - e.freezeUntil).toBe(sec(1.5));
  });

  it('Hot Jam leaves a 2 s hazard that does not stack or fuel anything', () => {
    const s = room();
    impact(s, potion(s, 'slime'), 100, 100);
    impact(s, potion(s, 'slime'), 118, 100);
    const e = addEnemy(s, 109, 100, 1000);
    impact(s, potion(s, 'fire'), 80, 100);
    hold(s, sec(0.1));
    expect(s.hazards).toHaveLength(2);
    hold(s, sec(3));
    // 20 + 5 from the two pops. Then one shared cadence of 6 per 0.5 s: four ticks,
    // and a fifth because the second circle keeps the floor lit 3 ticks longer.
    expect(1000 - e.hp).toBe(25 + 5 * 6);
    expect(e.burnUntil).toBe(0);
    expect(s.hazards).toHaveLength(0);
    expect(s.patches).toHaveLength(0);
  });
});

describe('statuses', () => {
  it('Fire burns 4 a second for three seconds and reapplying restarts it', () => {
    const s = room();
    const e = addEnemy(s, 100, 100, 1000);
    impact(s, potion(s, 'fire'), 100, 100);
    hold(s, sec(5));
    expect(1000 - e.hp).toBe(12 + 3 * 4);

    const again = addEnemy(s, 200, 100, 1000);
    impact(s, potion(s, 'fire'), 200, 100);
    hold(s, sec(2.5));
    impact(s, potion(s, 'fire'), 200, 100);
    hold(s, sec(5));
    // Two hits, two ticks before the refresh, then the tick due at 3 s and two more.
    expect(1000 - again.hp).toBe(2 * 12 + 5 * 4);
  });

  it('a second Ice hit during the slow freezes, and thawing gives immunity', () => {
    const s = room();
    const e = addEnemy(s, 100, 100, 1000);
    impact(s, potion(s, 'ice'), 100, 100);
    expect(speedFactor(s, e)).toBe(0.6);
    impact(s, potion(s, 'ice'), 100, 100);
    expect(speedFactor(s, e)).toBe(0);
    s.tick = e.freezeUntil;
    impact(s, potion(s, 'ice'), 100, 100);
    expect(speedFactor(s, e)).toBe(0.6);
  });

  it('the strongest slow wins', () => {
    const s = room();
    const e = addEnemy(s, 100, 100, 1000);
    impact(s, potion(s, 'slime'), 100, 100);
    expect(speedFactor(s, e)).toBe(0.7);
    e.chillUntil = s.tick + 60;
    expect(speedFactor(s, e)).toBe(0.6);
  });
});

describe('timings and order', () => {
  it('uses the plan\'s chill and freeze durations', () => {
    const s = room();
    const e = addEnemy(s, 100, 100, 1000);
    impact(s, potion(s, 'ice'), 100, 100);
    expect(e.chillUntil - s.tick).toBe(sec(1.5));
    impact(s, potion(s, 'ice'), 100, 100);
    expect(e.freezeUntil - s.tick).toBe(sec(0.6));
  });

  it('refreshing Fire on the tick a burn is due does not lose it', () => {
    const s = room();
    const e = addEnemy(s, 100, 100, 1000);
    impact(s, potion(s, 'fire'), 100, 100);
    hold(s, sec(3) - 1);
    // The next step is the third burn tick. Land the second hit inside it.
    s.tick++;
    impact(s, potion(s, 'fire'), 100, 100);
    s.tick--;
    hold(s, sec(5));
    expect(1000 - e.hp).toBe(2 * 12 + 6 * 4);
  });

  it('resolves flask A before flask B when both land together', () => {
    const s = room();
    const shot = (id: number, flask: 0 | 1, element: Element, x: number) => ({
      id, flask, potion: potion(s, element, 'bomb'), x, y: 100, fromX: x, fromY: 100, toX: x, toY: 100,
      age: sec(1), split: false, skip: [],
    });
    s.shots.push(shot(1, 1, 'lightning', 110), shot(2, 0, 'slime', 100));
    const events = step(s, idle);
    // A's goo lands first and becomes the fuel, so the pop is at A's spot.
    expect(events.find((ev) => ev.type === 'pop')).toMatchObject({ x: 100 });
  });

  it('patches leave the floor after their lifetime', () => {
    const s = room();
    impact(s, potion(s, 'slime'), 100, 100);
    hold(s, PATCH.life);
    expect(s.patches).toHaveLength(0);
  });
});

describe('deliveries, Bounce and Wide Mouth', () => {
  const fire = (s: State, x: number, y: number, ticks = 60) => {
    s.player.x = 60;
    s.player.y = 100;
    step(s, { ...idle, fireA: true, aimX: x, aimY: y });
    hold(s, ticks);
  };

  it('a Bomb Bounce hops 32 px forward once, smaller and weaker', () => {
    const s = room();
    s.flasks[0].modifier = 'bounce';
    fire(s, 120, 100);
    expect(s.patches.map((p) => [p.x, p.y, p.r])).toEqual([[120, 100, 20], [152, 100, 15]]);
    const e = addEnemy(s, 152, 100, 1000);
    s.patches = [];
    fire(s, 120, 100);
    expect(1000 - e.hp).toBe(6); // 60% of Slime's 10; the first blast does not reach
  });

  it('a Bolt Bounce jumps to a different creature within 56 px', () => {
    const s = room();
    s.flasks[0] = { element: 'lightning', delivery: 'bolt', modifier: 'bounce' };
    const first = addEnemy(s, 120, 100, 1000);
    const near = addEnemy(s, 120, 150, 1000);
    fire(s, 200, 100);
    expect(1000 - first.hp).toBe(18);
    expect(1000 - near.hp).toBe(10);
    expect(s.patches).toHaveLength(2);
  });

  it('a Bolt Bounce with nothing in range just ends', () => {
    const s = room();
    s.flasks[0] = { element: 'lightning', delivery: 'bolt', modifier: 'bounce' };
    addEnemy(s, 120, 100, 1000);
    const far = addEnemy(s, 120, 170, 1000);
    fire(s, 200, 100);
    expect(far.hp).toBe(1000);
    expect(s.patches).toHaveLength(1);
  });

  it('Wide Mouth widens patches and leaves the hit area alone', () => {
    const s = room();
    s.passives.wide = 2;
    const p = potion(s, 'slime', 'bomb');
    expect(p.r).toBe(26);
    expect(p.hit).toBe(20);
  });

  it('a throw keeps the recipe it was thrown with', () => {
    const s = room();
    step(s, { ...idle, fireA: true });
    s.flasks[0] = { element: 'fire', delivery: 'bolt', modifier: null };
    s.passives.wide = 2;
    hold(s, 30);
    expect(s.patches.map((p) => [p.element, p.r])).toEqual([['slime', 20]]);
  });

  it('Running Shoes add 10% move speed per rank', () => {
    const at = (rank: number) => {
      const s = room();
      s.passives.shoes = rank;
      step(s, { ...idle, moveX: 1 });
      return s.player.x - 40;
    };
    expect(at(2) / at(0)).toBeCloseTo(1.2);
  });
});

describe('touch assist', () => {
  it('picks the reachable patch whose group holds the most creatures', () => {
    const s = room();
    s.player.x = 100;
    s.player.y = 100;
    impact(s, potion(s, 'slime'), 130, 100);
    impact(s, potion(s, 'slime'), 100, 160);
    impact(s, potion(s, 'slime'), 100, 182);
    addEnemy(s, 100, 182, 1000);
    addEnemy(s, 105, 182, 1000);
    expect(sparkTarget(s)).toEqual({ x: 100, y: 160 });
  });

  it('ignores own-element and out-of-reach patches, then takes the nearest creature', () => {
    const s = room();
    s.player.x = 100;
    s.player.y = 100;
    impact(s, potion(s, 'lightning'), 130, 100);
    impact(s, potion(s, 'slime'), 100 + PLAYER.reach + 20, 100);
    expect(sparkTarget(s)).toBeUndefined();
    addEnemy(s, 100, 140, 1000);
    expect(sparkTarget(s)).toEqual({ x: 100, y: 140 });
    s.tick += PATCH.life;
    expect(sparkTarget(s)).toEqual({ x: 100, y: 140 });
  });
});

describe('three-minute round', () => {
  it("can reach the bell, with live caps rising to 52", () => {
    const s = createState(5);
    let most = 0;
    for (let i = 0; i < ROUND_TICKS * 2 && !s.outcome; i++) {
      if (s.draft) skipDraft(s);
      s.player.invuln = 2;
      step(s, idle);
      most = Math.max(most, s.enemies.length);
    }
    expect(s.outcome).toBe('retest');
    expect(s.tick).toBe(ROUND_TICKS);
    expect(most).toBe(52);
  });
});
