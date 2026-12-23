import { describe, expect, it } from 'vitest';
import { PASSIVE_IDS, passiveById } from '../src/content/passives';
import { DRAFT, sec } from '../src/sim/constants';
import { chooseCard, draftCost, isLegal, maybeDraft, parseCard, rerollDraft, skipDraft } from '../src/sim/draft';
import { nextRandom } from '../src/sim/rng';
import { addEnemy, createState, step, totalScore } from '../src/sim/sim';
import type { Input, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 300, aimY: 150, fireA: false, fireB: false, dash: false };

function open(s: State) {
  s.xp = draftCost(s);
  maybeDraft(s, []);
  return s.draft!.cards;
}

describe('drafts', () => {
  it('opens none once the boss takes the floor, and leaves the XP for the score', () => {
    const s = createState(1);
    s.xp = 999;
    s.tick = DRAFT.lastAt + 1;
    maybeDraft(s, []);
    expect(s.draft).toBeNull();
    expect(s.xp).toBe(999);
    expect(DRAFT.lastAt).toBe(sec(540));
    s.tick = DRAFT.lastAt;
    maybeDraft(s, []);
    expect(s.draft).not.toBeNull();
  });

  it('opens with Wide Mouth, Bounce on B and Running Shoes, then grants one reroll', () => {
    const s = createState(1);
    expect(open(s)).toEqual(['wide', 'modifier:1:bounce', 'shoes']);
    expect(rerollDraft(s)).toBe(false);
    chooseCard(s, 1);
    expect(s.flasks[1].modifier).toBe('bounce');
    open(s);
    expect(rerollDraft(s)).toBe(true);
    expect(rerollDraft(s)).toBe(false);
  });

  it('never offers an invalid, pointless or capped card across 1,000 seeded runs', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const s = createState(seed);
      const pick = { rng: seed };
      for (let n = 0; n < 16; n++) {
        let cards = open(s);
        if (n > 0 && nextRandom(pick) < 0.1 && rerollDraft(s)) cards = s.draft!.cards;
        expect(cards, `seed ${seed} draft ${n}`).toHaveLength(3);
        expect(new Set(cards).size).toBe(3);
        for (const id of cards) expect(isLegal(s, id), `seed ${seed} draft ${n} ${id}`).toBe(true);
        const kinds = cards.map((id) => parseCard(id).kind);
        if (n > 0) expect(kinds.some((k) => k !== 'wide' && k !== 'shoes')).toBe(true);
        if (n > 0 && PASSIVE_IDS.some((p) => s.passives[p] < passiveById(p).ranks)) {
          expect(kinds.some((k) => PASSIVE_IDS.includes(k as never))).toBe(true);
        }
        if (n === 1 && !s.flasks.some((f) => f.modifier)) expect(kinds).toContain('modifier');
        if (n === 2) {
          expect(kinds, `seed ${seed}`).toContain('element');
          if (s.flasks.every((f) => f.element === 'slime' || f.element === 'lightning')) {
            expect(cards.some((id) => /^element:\d:(fire|ice)$/.test(id))).toBe(true);
          }
        }
        const before = JSON.stringify([s.flasks, s.passives]);
        expect(chooseCard(s, Math.floor(nextRandom(pick) * 3))).toBe(true);
        expect(JSON.stringify([s.flasks, s.passives])).not.toBe(before);
        expect(s.flasks[0].element).not.toBe(s.flasks[1].element);
        expect(Math.max(s.passives.wide, s.passives.shoes)).toBeLessThanOrEqual(2);
      }
    }
  });

  it('a killed Gloop drops a crystal that flies in, and 12 XP pauses for cards', () => {
    const s = createState(1);
    s.tick = 100;
    s.xp = 11;
    addEnemy(s, s.player.x + 30, s.player.y, 1);
    step(s, { ...idle, fireA: true, aimX: s.player.x + 30, aimY: s.player.y });
    for (let i = 0; i < 40 && !s.draft; i++) step(s, idle);
    expect(s.draft).not.toBeNull();
    expect(s.xp).toBe(0);
    const tick = s.tick;
    expect(step(s, { ...idle, fireA: true, dash: true })).toEqual([]);
    expect(s.tick).toBe(tick);
  });

  it('opens at 45 s without XP, carries extra XP and raises the cost by 6', () => {
    const s = createState(1);
    s.tick = sec(45) - 1;
    step(s, idle);
    expect(s.draft).not.toBeNull();
    skipDraft(s);
    expect(draftCost(s)).toBe(18);
    s.xp = 25;
    maybeDraft(s, []);
    expect(s.xp).toBe(7);
    skipDraft(s);
    expect(draftCost(s)).toBe(24);
  });

  it('skipping heals a heart, or scores 100 at full health', () => {
    const s = createState(1);
    open(s);
    s.player.hearts = 3;
    skipDraft(s);
    expect(s.player.hearts).toBe(4);
    s.player.hearts = 5;
    open(s);
    skipDraft(s);
    expect(totalScore(s)).toBe(100);
  });

  it('drafting never touches the spawn random stream', () => {
    const s = createState(9);
    const spawnStream = s.rng;
    for (let n = 0; n < 6; n++) {
      open(s);
      chooseCard(s, 0);
    }
    expect(s.rng).toBe(spawnStream);
  });

  it('replays identically from a seed, including a save and load during a draft', () => {
    const input = (i: number): Input => ({
      ...idle, moveX: Math.sin(i / 60), moveY: Math.cos(i / 45), fireA: true, fireB: i % 90 > 70,
      aimX: 240 + 100 * Math.sin(i / 30), aimY: 150 + 60 * Math.cos(i / 30),
    });
    const a = createState(42);
    let b = createState(42);
    let loads = 0;
    for (let i = 0; i < sec(120); i++) {
      a.player.invuln = b.player.invuln = 2;
      if (a.draft) {
        b = JSON.parse(JSON.stringify(b));
        loads++;
        chooseCard(a, loads % 3);
        chooseCard(b, loads % 3);
      }
      step(a, input(i));
      step(b, input(i));
    }
    expect(loads).toBeGreaterThan(1);
    expect(b).toEqual(a);
  });
});
