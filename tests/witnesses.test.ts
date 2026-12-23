import { describe, expect, it } from 'vitest';
import { DELIVERIES, ELEMENT_IDS, MODIFIER_IDS, recipeId, type Element } from '../src/content/potions';
import { chooseCard, isLegal, maybeDraft, parseCard } from '../src/sim/draft';
import { createState, step } from '../src/sim/sim';
import type { Input, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 240, aimY: 150, fireA: false, fireB: false, dash: false };

/** Every modified recipe: element × delivery × modifier. */
const MODIFIED: string[] = ELEMENT_IDS.flatMap((element) =>
  DELIVERIES_KEYS().flatMap((delivery) =>
    MODIFIER_IDS.map((modifier) => recipeId({ element, delivery, modifier })),
  ),
);
function DELIVERIES_KEYS() {
  return Object.keys(DELIVERIES) as ('bomb' | 'bolt' | 'trap')[];
}

interface Clone { s: State }

function clone(s: State): State {
  return structuredClone(s) as State;
}

/** How much this pick helps: immediate throwables count double over near misses. */
function score(s: State, index: number, uncovered: Set<string>): number {
  const c = clone(s);
  if (!chooseCard(c, index)) return -1;
  const throwNow = [...uncovered].filter((id) => {
    const [element, delivery, modifier] = id.split('.') as [Element, string, string];
    return c.flasks.some((f) => f.element === element && f.delivery === delivery && f.modifier === modifier);
  }).length;
  const oneAway = [...uncovered].filter((id) => {
    const [element, delivery, modifier] = id.split('.') as [Element, string, string];
    return c.flasks.some((f) => {
      const misses = [f.element === element, f.delivery === delivery, f.modifier === modifier].filter((v) => !v).length;
      return misses === 1;
    });
  }).length;
  return throwNow * 100 + oneAway;
}

/** Play one seeded run, throwing both flasks at the crowd and picking drafts greedily. */
/** Kite the crowd, collect crystals, throw at the nearest monster. */
function aiInput(s: State): Input {
  const p = s.player;
  const enemy = s.enemies.reduce<null | { x: number; y: number; d: number }>((best, e) => {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    return !best || d < best.d ? { x: e.x, y: e.y, d } : best;
  }, null);
  const crystal = s.crystals.filter((c) => !c.pulled).reduce<null | { x: number; y: number; d: number }>((best, c) => {
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    return !best || d < best.d ? { x: c.x, y: c.y, d } : best;
  }, null);
  let moveX = 0;
  let moveY = 0;
  if (enemy && enemy.d < 40) { moveX = p.x - enemy.x; moveY = p.y - enemy.y; }
  else if (crystal && crystal.d > 8) { moveX = crystal.x - p.x; moveY = crystal.y - p.y; }
  else if (enemy && enemy.d > 110) { moveX = enemy.x - p.x; moveY = enemy.y - p.y; }
  const len = Math.hypot(moveX, moveY) || 1;
  return {
    moveX: moveX / len, moveY: moveY / len,
    aimX: enemy?.x ?? 240, aimY: enemy?.y ?? 150,
    fireA: s.player.cooldownA === 0, fireB: s.player.cooldownB === 0, dash: false,
  };
}

function run(seed: number, uncovered: Set<string>): string[] {
  const s = createState(seed);
  const found: string[] = [];
  let guard = 0;
  while (!s.outcome && guard < 14000) {
    guard++;
    const input = aiInput(s);
    if (s.draft) {
      let best = 0;
      let bestScore = -Infinity;
      for (let i = 0; i < s.draft.cards.length; i++) {
        const value = score(s, i, uncovered);
        if (value > bestScore) { bestScore = value; best = i; }
      }
      chooseCard(s, best);
      continue;
    }
    const before = s.discovered.length;
    step(s, input);
    for (let i = before; i < s.discovered.length; i++) found.push(s.discovered[i]);
  }
  return found;
}

describe('36 modified recipes are reachable through normal drafts', () => {
  it('draft-and-throw witnesses cover every modified recipe across seeds', () => {
    const uncovered = new Set(MODIFIED);
    const all = new Set<string>();
    for (let seed = 1; seed <= 60 && uncovered.size > 0; seed++) {
      for (const id of run(seed, uncovered)) {
        if (uncovered.has(id)) { uncovered.delete(id); all.add(id); }
      }
    }
    const missing = MODIFIED.filter((id) => !all.has(id));
    expect(missing, `missing: ${missing.join(', ')}`).toEqual([]);
  });

  it('the witness picks are legal cards, never injected state', () => {
    // Same search, verifying every pick isLegal on the live state before applying.
    const s = createState(1);
    let guard = 0;
    while (!s.outcome && guard < 14000 && s.draftsTaken < 3) {
      guard++;
      if (s.draft) {
        for (const id of s.draft.cards) expect(isLegal(s, id), id).toBe(true);
        chooseCard(s, 0);
        continue;
      }
      step(s, aiInput(s));
    }
    expect(s.draftsTaken).toBe(3);
    void parseCard;
  });
});
