import { REACTIONS, STATUS } from '../../content/potions';
import { BOSS, CHAIN, GLOOP, PLAYER, sec } from '../constants';
import { damageBoss } from '../boss';
import { damageEnemy, freeze, thaw } from '../status';
import type { Chain, Enemy, GameEvent, State } from '../types';

export function startChain(
  s: State, reaction: Chain['reaction'], pops: Chain['pops'], events: GameEvent[],
) {
  s.chains.push({ id: s.nextId++, reaction, pops, next: 0, nextTick: s.tick, hits: {}, controlled: {} });
  s.chainsTriggered++;
  s.bestChain = Math.max(s.bestChain, pops.length);
  s.score.chains += 5 * pops.length ** 2;
  events.push({ type: 'chain', size: pops.length, reaction });
  // Cleanup Crew: five big chains buy one heart.
  if (pops.length >= 6 && s.passives.crew && ++s.crewCount >= 5) {
    s.crewCount = 0;
    heal(s, events);
  }
  popChains(s, events);
}

/** Cleanup Crew's heal, capped at the maximum. */
export function heal(s: State, events: GameEvent[]) {
  const max = PLAYER.hearts + s.passives.flask;
  if (s.player.hearts < max) {
    s.player.hearts++;
    events.push({ type: 'heal' });
  }
}

/** One pop's effect on one creature. */
function hit(s: State, chain: Chain, e: Enemy, events: GameEvent[]) {
  const reaction = REACTIONS.find((r) => r.id === chain.reaction)!;
  const hits = chain.hits[e.id] ?? 0;
  chain.hits[e.id] = hits + 1;

  if (e.shell) {
    e.shell = false;
    events.push({ type: 'crack', x: e.x, y: e.y });
  }
  let damage = reaction.damage;
  if (reaction.id === 'flashFry' && e.burnUntil > s.tick) damage += STATUS.flashFryBurnBonus;
  const frozen = e.freezeUntil > s.tick;
  if (reaction.id === 'shatter' && frozen) damage += STATUS.shatterFrozenBonus;
  // Perfect Mix pays off on patient chains.
  if (chain.pops.length >= 4) damage *= 1 + 0.15 * s.passives.mix;
  // Full damage the first time, a quarter on the next two, then nothing.
  if (hits < 3) damageEnemy(s, e, Math.floor(damage * (hits === 0 ? 1 : 0.25)), events);

  if (reaction.id === 'shatter' && frozen) thaw(s, e);
  if (reaction.id === 'coldSnap' && !chain.controlled[e.id]) {
    chain.controlled[e.id] = true;
    freeze(s, e, STATUS.coldSnapFreeze);
  }
}

/** Run every pop that is due. */
export function popChains(s: State, events: GameEvent[]) {
  for (const chain of s.chains) {
    if (chain.nextTick > s.tick || chain.next >= chain.pops.length) continue;
    const reaction = REACTIONS.find((r) => r.id === chain.reaction)!;
    // Big Bang widens every pop of the chain.
    const radius = reaction.radius * (1 + 0.15 * s.passives.bang);
    const pop = chain.pops[chain.next];
    events.push({
      type: 'pop', reaction: reaction.id, x: pop.x, y: pop.y, r: radius,
      index: chain.next, size: chain.pops.length,
    });
    for (const e of s.enemies) {
      if (e.hp > 0 && Math.hypot(e.x - pop.x, e.y - pop.y) <= radius + GLOOP.radius) hit(s, chain, e, events);
    }
    // The boss keeps one damage record per chain (key 0), whatever its sprite size.
    const b = s.boss;
    if (b && b.hp > 0 && Math.hypot(b.x - pop.x, b.y - pop.y) <= radius + BOSS.radius
      && !chain.hits[0]) {
      chain.hits[0] = 1;
      // Perfect Mix pays off on patient chains; the valve boost applies inside damageBoss.
      const mix = chain.pops.length >= 4 ? 1 + 0.15 * s.passives.mix : 1;
      damageBoss(s, reaction.damage, events, true, mix);
    }
    if (reaction.id === 'steamPop') {
      s.bullets = s.bullets.filter((b) => Math.hypot(b.x - pop.x, b.y - pop.y) > radius);
    }
    if (reaction.id === 'hotJam') {
      s.hazards.push({ id: s.nextId++, x: pop.x, y: pop.y, r: radius, expires: s.tick + STATUS.hazard.duration });
    }
    chain.next++;
    chain.nextTick = s.tick + CHAIN.popEvery;
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);
  s.chains = s.chains.filter((c) => c.next < c.pops.length);
}
