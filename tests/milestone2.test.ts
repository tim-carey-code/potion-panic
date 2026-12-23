import { describe, expect, it } from 'vitest';
import { DELIVERIES, ELEMENT_IDS, MODIFIER_IDS, recipeId, type Delivery, type Element, type Modifier } from '../src/content/potions';
import { BOMB_FLIGHT, PATCH, sec } from '../src/sim/constants';
import { addEnemy, createState, step } from '../src/sim/sim';
import type { GameEvent, Input, Shot, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 300, aimY: 150, fireA: false, fireB: false, dash: false };

function room(seed = 1): State {
  const s = createState(seed);
  s.tick = 100;
  // Close enough to (120,100) that the aim is not clamped by PLAYER.reach.
  s.player.x = 120;
  s.player.y = 180;
  return s;
}

/** Hold a throw until everything lands, keeping creatures pinned where they are. */
function fire(s: State, x: number, y: number, ticks = sec(1)): GameEvent[] {
  const events = step(s, { ...idle, fireA: true, aimX: x, aimY: y });
  for (let i = 0; i < ticks; i++) {
    const at = s.enemies.map((e) => ({ e, x: e.x, y: e.y }));
    const tick = step(s, idle);
    for (const a of at) { a.e.x = a.x; a.e.y = a.y; }
    events.push(...tick);
  }
  return events;
}

/** Step forward without throwing. */
function hold(s: State, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    const at = s.enemies.map((e) => ({ e, x: e.x, y: e.y }));
    const tick = step(s, idle);
    for (const a of at) { a.e.x = a.x; a.e.y = a.y; }
    void tick;
  }
}

const combo = (s: State, element: Element, delivery: Delivery, modifier: Modifier | null) => {
  s.flasks[0] = { element, delivery, modifier };
};

describe('the modifier socket', () => {
  it('covers all 12 plain and 36 modified recipes through a real throw', () => {
    const combos: [Element, Delivery, Modifier | null][] = [];
    for (const element of ELEMENT_IDS) {
      for (const delivery of Object.keys(DELIVERIES) as Delivery[]) {
        combos.push([element, delivery, null]);
        for (const modifier of MODIFIER_IDS) combos.push([element, delivery, modifier]);
      }
    }
    expect(combos).toHaveLength(48);
    for (const [element, delivery, modifier] of combos) {
      const s = room();
      combo(s, element, delivery, modifier);
      const id = recipeId({ element, delivery, modifier });
      const events = fire(s, 300, 150, delivery === 'trap' ? sec(0.4) : sec(1));
      // A throw lands somewhere even on a miss; traps arm instead of splashing.
      const landed = delivery === 'trap'
        ? events.some((e) => e.type === 'trapArm')
        : events.some((e) => e.type === 'impact');
      expect(landed, id).toBe(true);
      if (delivery !== 'trap') expect(s.patches.length, id).toBeGreaterThan(0);
    }
  });

  it('records a recipe on its first actual throw, even on a miss', () => {
    const s = room();
    const events = step(s, { ...idle, fireA: true, aimX: 300, aimY: 150 });
    const id = recipeId({ ...s.flasks[0], modifier: null });
    expect(events).toContainEqual({ type: 'discover', id });
    expect(s.discovered).toContain(id);
    // And only once.
    s.player.cooldownA = 0;
    const again = step(s, { ...idle, fireA: true, aimX: 300, aimY: 150 });
    expect(again.filter((e) => e.type === 'discover')).toHaveLength(0);
  });

  it('Lingering doubles patch lifetime', () => {
    const s = room();
    combo(s, 'slime', 'bomb', 'lingering');
    fire(s, 120, 100, sec(1));
    expect(s.patches).toHaveLength(1);
    expect(s.patches[0].expires - s.patches[0].born).toBe(PATCH.life * 2);
  });
});

describe('traps', () => {
  const throwTrap = (s: State, x: number, y: number) => {
    step(s, { ...idle, fireA: true, aimX: x, aimY: y });
    for (let i = 0; i < BOMB_FLIGHT; i++) step(s, idle);
    s.player.cooldownA = 0;
  };

  it('lands, arms after 0.25 s and triggers on a nearby monster for 1.5× damage', () => {
    const s = room();
    combo(s, 'slime', 'trap', null);
    throwTrap(s, 120, 100);
    const landTick = s.tick;
    expect(s.traps).toHaveLength(1);
    expect(s.traps[0].x).toBe(120);
    expect(s.traps[0].y).toBe(100);
    expect(s.traps[0].armedAt - landTick).toBeLessThanOrEqual(sec(0.25));
    expect(s.patches).toHaveLength(0); // traps wait outside the patch system until they go off

    const e = addEnemy(s, 140, 100, 1000); // 20 px away: inside the 18 px trigger + body
    s.traps[0].armedAt = s.tick;
    const events = step(s, idle);
    expect(s.traps).toHaveLength(0);
    expect(events.filter((ev) => ev.type === 'impact')).toHaveLength(1);
    expect(s.patches).toHaveLength(1);
    expect(s.patches[0].r).toBe(26);
    expect(1000 - e.hp).toBe(15); // floor(Slime's 10 × 1.5)
  });

  it('times out after 3 s without a monster', () => {
    const s = room();
    combo(s, 'slime', 'trap', null);
    throwTrap(s, 120, 100);
    hold(s, sec(3.5));
    expect(s.traps).toHaveLength(0);
    expect(s.patches).toHaveLength(1);
    expect(s.patches[0].x).toBe(120);
  });

  it('a fifth trap per flask activates the oldest', () => {
    const s = room();
    combo(s, 'slime', 'trap', null);
    for (let n = 0; n < 5; n++) throwTrap(s, 120 + n * 4, 100);
    expect(s.traps).toHaveLength(4);
    expect(s.traps[0].x).toBe(124); // the first one is gone
    expect(s.patches).toHaveLength(1); // the oldest went off
  });

  it('Bounce replants 32 px toward the nearest monster, arms once more, then stops', () => {
    const s = room();
    combo(s, 'slime', 'trap', 'bounce');
    throwTrap(s, 120, 100);
    const e = addEnemy(s, 170, 100, 1000); // 50 px away: outside the trigger, on the replant's path
    hold(s, sec(3.5));
    expect(s.traps).toHaveLength(0);
    // First blast at the landing, then the replant 32 px toward the creature, which goes off too.
    expect(s.patches.map((p) => p.x)).toEqual([120, 152]);
    expect(1000 - e.hp).toBe(9); // the replanted trap: 60% of Slime's 10, then 1.5×
  });

  it('Split splashes left and right when the trap goes off', () => {
    const s = room();
    combo(s, 'slime', 'trap', 'split');
    throwTrap(s, 120, 100);
    addEnemy(s, 140, 100, 1000);
    s.traps[0].armedAt = s.tick;
    step(s, idle);
    expect(s.traps).toHaveLength(0);
    expect(s.patches.map((p) => [p.x, p.y, p.r])).toEqual([
      [120, 100, 26], [96, 100, 15.6], [144, 100, 15.6],
    ]);
  });
});

describe('split and bounce children', () => {
  it('a Split Bomb makes two small splashes either side of the landing', () => {
    const s = room();
    combo(s, 'slime', 'bomb', 'split');
    const events = fire(s, 120, 100, sec(1));
    expect(events.filter((ev) => ev.type === 'impact')).toHaveLength(3);
    expect(s.patches.map((p) => [p.x, p.y, p.r])).toEqual([
      [120, 100, 20], [96, 100, 12], [144, 100, 12],
    ]);
  });

  it('Split near a wall clamps both splashes onto the floor', () => {
    const s = room();
    combo(s, 'slime', 'bomb', 'split');
    fire(s, 45, 60, sec(1)); // corner landing: perpendicular splashes would leave the room
    for (const p of s.patches) {
      expect(p.x).toBeGreaterThanOrEqual(16);
      expect(p.x).toBeLessThanOrEqual(464);
      expect(p.y).toBeGreaterThanOrEqual(38);
      expect(p.y).toBeLessThanOrEqual(262);
    }
    expect(s.patches).toHaveLength(3);
  });

  it('a Split Bolt adds two fan bolts, and children never split again', () => {
    const s = room();
    combo(s, 'lightning', 'bolt', 'split');
    const events = fire(s, 200, 100, sec(1.5));
    // Parent burst plus exactly two fan children.
    expect(events.filter((ev) => ev.type === 'impact')).toHaveLength(3);
    expect(s.patches).toHaveLength(3);
  });

  it('a Bounce Bolt child does not bounce again', () => {
    const s = room();
    combo(s, 'lightning', 'bolt', 'bounce');
    s.player.x = 80;
    s.player.y = 100;
    addEnemy(s, 120, 100, 1000);
    addEnemy(s, 120, 150, 1000);
    const events = fire(s, 200, 100, sec(1.5));
    // Parent hit, one jump, and nothing more.
    expect(events.filter((ev) => ev.type === 'impact')).toHaveLength(2);
  });

  it('split children keep the snapshot recipe, not later drafts', () => {
    const s = room();
    combo(s, 'slime', 'bomb', 'split');
    step(s, { ...idle, fireA: true, aimX: 120, aimY: 100 });
    s.flasks[0] = { element: 'fire', delivery: 'bolt', modifier: null };
    fire(s, 120, 100, sec(1));
    expect(s.patches.every((p) => p.element === 'slime')).toBe(true);
  });
});

describe('simultaneous landings stay deterministic', () => {
  const shot = (s: State, id: number, flask: 0 | 1, x: number): Shot => ({
    id, flask, potion: { element: 'slime', delivery: 'bomb', modifier: null, r: 20, hit: 20, damage: 10, life: PATCH.life, child: false },
    x, y: 100, fromX: x, fromY: 100, toX: x, toY: 100, age: BOMB_FLIGHT, split: false, skip: [],
  });

  it('flask A resolves before flask B, then by projectile id', () => {
    const s = room();
    s.shots.push(shot(s, 3, 1, 130), shot(s, 2, 0, 110), shot(s, 1, 0, 90));
    const events = step(s, idle);
    const impacts = events.filter((ev) => ev.type === 'impact').map((ev) => ev.x);
    expect(impacts).toEqual([90, 110, 130]);
  });

  it('trap detonations resolve in id order', () => {
    const s = room();
    combo(s, 'slime', 'trap', null);
    const throwTrap = (x: number, y: number) => {
      step(s, { ...idle, fireA: true, aimX: x, aimY: y });
      for (let i = 0; i < BOMB_FLIGHT; i++) step(s, idle);
      s.player.cooldownA = 0;
    };
    throwTrap(120, 100);
    throwTrap(180, 100);
    s.traps.forEach((t) => { t.armedAt = s.tick; t.expiresAt = s.tick; });
    const events = step(s, idle);
    expect(events.filter((ev) => ev.type === 'impact').map((ev) => ev.x)).toEqual([120, 180]);
  });
});
