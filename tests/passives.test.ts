import { describe, expect, it } from 'vitest';
import { ELEMENTS, REACTIONS } from '../src/content/potions';
import { CHAIN, CRYSTAL, PLAYER, sec } from '../src/sim/constants';
import { startChain } from '../src/sim/reactions/chains';
import { chooseCard, maybeDraft, skipDraft } from '../src/sim/draft';
import { addEnemy, createState, makePotion, step } from '../src/sim/sim';
import type { GameEvent, Input, State } from '../src/sim/types';

const idle: Input = { moveX: 0, moveY: 0, aimX: 300, aimY: 150, fireA: false, fireB: false, dash: false };

function room(seed = 1): State {
  const s = createState(seed);
  s.tick = 100;
  return s;
}

/** Step forward without throwing. */
function hold(s: State, ticks: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const at = s.enemies.map((e) => ({ e, x: e.x, y: e.y }));
    events.push(...step(s, idle));
    for (const a of at) { a.e.x = a.x; a.e.y = a.y; }
  }
  return events;
}

const steam = REACTIONS.find((r) => r.id === 'steamPop')!;

describe('the ten new passives', () => {
  it('Quick Cork shortens throw cooldowns by 10% per rank', () => {
    const at = (rank: number) => {
      const s = room();
      s.passives.cork = rank;
      step(s, { ...idle, fireA: true, aimX: 200, aimY: 100 });
      return s.player.cooldownA;
    };
    expect(at(0)).toBe(sec(0.45));
    expect(at(1)).toBe(Math.round(sec(0.45) * 0.9));
    expect(at(2)).toBe(Math.round(sec(0.45) * 0.8));
  });

  it('Thick Syrup adds a second before Lingering doubles', () => {
    const life = (rank: number, lingering: boolean) => {
      const s = room();
      s.passives.syrup = rank;
      return makePotion(s, { element: 'slime', delivery: 'bomb', modifier: lingering ? 'lingering' : null }).life;
    };
    expect(life(0, false)).toBe(sec(4));
    expect(life(1, false)).toBe(sec(5));
    expect(life(2, true)).toBe((sec(4) + sec(2)) * 2);
  });

  it('Spring Soles shorten the dash cooldown by 0.4 s per rank', () => {
    const s = room();
    step(s, { ...idle, dash: true });
    expect(s.player.dashCooldown).toBe(PLAYER.dashCooldown);
    s.player.dashCooldown = 0;
    s.player.dashLeft = 0;
    s.passives.soles = 1;
    step(s, { ...idle, dash: true });
    expect(s.player.dashCooldown).toBe(PLAYER.dashCooldown - sec(0.4));
    s.player.dashCooldown = 0;
    s.player.dashLeft = 0;
    s.passives.soles = 2;
    step(s, { ...idle, dash: true });
    expect(s.player.dashCooldown).toBe(PLAYER.dashCooldown - sec(0.8));
  });

  it('Magnet Mitts extend the crystal pickup reach by 24 px per rank', () => {
    const pulls = (rank: number) => {
      const s = room();
      s.passives.mitts = rank;
      s.player.x = 100;
      s.player.y = 100;
      s.crystals.push({ id: 1, x: 100 + CRYSTAL.reach + 10, y: 100, pulled: false, xp: 1 });
      step(s, idle);
      return s.crystals[0].pulled;
    };
    expect(pulls(0)).toBe(false);
    expect(pulls(1)).toBe(true);
  });

  it('Safety Specs block one hit and recover after 60 s', () => {
    const s = room();
    s.passives.specs = 1;
    const foe = addEnemy(s, s.player.x + 2, s.player.y, 1000);
    const events = hold(s, 1);
    expect(events).toContainEqual({ type: 'block', x: s.player.x, y: s.player.y });
    expect(s.player.hearts).toBe(PLAYER.hearts);
    expect(s.player.specsReady).toBe(false);
    expect(s.player.specsRefreshAt).toBe(s.tick + sec(60));
    // A second contact while spent hurts normally.
    foe.x = s.player.x + 2;
    foe.y = s.player.y;
    hold(s, 1);
    expect(s.player.hearts).toBe(PLAYER.hearts - 1);
    // And the charge comes back exactly on the refresh tick.
    s.tick = s.player.specsRefreshAt;
    s.player.invuln = 0;
    foe.x = s.player.x + 2;
    foe.y = s.player.y;
    const third = hold(s, 1);
    // The returned charge is spent immediately on the next contact.
    expect(third).toContainEqual({ type: 'block', x: s.player.x, y: s.player.y });
    expect(s.player.hearts).toBe(PLAYER.hearts - 1);
    expect(s.player.specsReady).toBe(false);
  });

  it('Spare Flask raises the cap, filled; skips use the new maximum', () => {
    const s = room();
    s.player.hearts = 2;
    s.passives.flask = 2;
    s.passives.crew = 1;
    const events: GameEvent[] = [];
    // heal() fires on the fifth chain of six or more pops, capped at PLAYER.hearts + flask.
    s.crewCount = 4;
    startChain(s, 'steamPop', [1, 2, 3, 4, 5, 6].map((i) => ({ x: 100 + i, y: 100 })), events);
    expect(s.player.hearts).toBe(3);
    expect(events).toContainEqual({ type: 'heal' });
    // Skipping at less than full heals toward the raised maximum.
    s.player.hearts = 1;
    s.draft = { cards: [] };
    skipDraft(s);
    expect(s.player.hearts).toBe(2);
  });

  it('Heavy Glass boosts only the initial direct hit', () => {
    const s = room();
    s.player.x = 170;
    s.player.y = 100;
    s.passives.glass = 2;
    const potion = makePotion(s, { element: 'slime', delivery: 'bolt', modifier: null });
    expect(potion.damage).toBe(ELEMENTS.slime.damage);
    const foe = addEnemy(s, 200, 100, 1000);
    step(s, { ...idle, fireA: true, aimX: 200, aimY: 100 });
    hold(s, 30);
    expect(foe.hp).toBe(1000 - Math.floor(ELEMENTS.slime.damage * 1.4));
    expect(potion.child).toBe(false);
  });

  it('Big Bang widens every reaction pop', () => {
    const at = (rank: number) => {
      const s = room();
      s.passives.bang = rank;
      const events: GameEvent[] = [];
      startChain(s, 'steamPop', [{ x: 120, y: 100 }], events);
      return events.find((e) => e.type === 'pop')!.r;
    };
    expect(at(0)).toBe(steam.radius);
    expect(at(2)).toBeCloseTo(steam.radius * 1.3, 5);
  });

  it('Perfect Mix boosts reaction damage on chains of four or more', () => {
    const pips = [101, 102, 103, 104].map((x) => ({ x, y: 100 }));
    const damage = (rank: number, big: boolean) => {
      const s = room();
      s.passives.mix = rank;
      const foe = addEnemy(s, 101, 100, 1000);
      startChain(s, 'steamPop', big ? pips : [pips[0]], []);
      hold(s, CHAIN.popEvery * 2);
      return 1000 - foe.hp;
    };
    // Three pops land on the pinned foe: full, then two quarter hits.
    expect(damage(0, true)).toBe(42);
    expect(damage(2, true)).toBe(54);
    // A short chain gains nothing.
    expect(damage(2, false)).toBe(steam.damage);
  });

  it('Cleanup Crew heals after five chains of six or more', () => {
    const s = room();
    s.player.hearts = 3;
    s.passives.crew = 1;
    const pips = Array.from({ length: 6 }, (_, i) => ({ x: 100 + i, y: 100 }));
    for (let i = 0; i < 4; i++) startChain(s, 'steamPop', pips, []);
    expect(s.player.hearts).toBe(3);
    expect(s.crewCount).toBe(4);
    startChain(s, 'steamPop', pips, []);
    expect(s.player.hearts).toBe(4);
    expect(s.crewCount).toBe(0);
  });

  it('rank caps hold through drafted picks', () => {
    const s = room();
    for (const id of ['wide', 'shoes', 'flask'] as const) s.passives[id] = 2;
    s.xp = 9999;
    maybeDraft(s, []);
    const picks = s.draft!.cards;
    for (let i = 0; i < picks.length; i++) expect(chooseCard(s, i)).toBe(true);
    expect(s.passives.wide).toBe(2);
    expect(s.passives.flask).toBe(2);
  });
});
