import { REACTIONS, STATUS } from '../../content/potions';
import { CHAIN, GLOOP } from '../constants';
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
  popChains(s, events);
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
    const pop = chain.pops[chain.next];
    events.push({
      type: 'pop', reaction: reaction.id, x: pop.x, y: pop.y, r: reaction.radius,
      index: chain.next, size: chain.pops.length,
    });
    for (const e of s.enemies) {
      if (e.hp > 0 && Math.hypot(e.x - pop.x, e.y - pop.y) <= reaction.radius + GLOOP.radius) hit(s, chain, e, events);
    }
    if (reaction.id === 'steamPop') {
      s.bullets = s.bullets.filter((b) => Math.hypot(b.x - pop.x, b.y - pop.y) > reaction.radius);
    }
    if (reaction.id === 'hotJam') {
      s.hazards.push({ id: s.nextId++, x: pop.x, y: pop.y, r: reaction.radius, expires: s.tick + STATUS.hazard.duration });
    }
    chain.next++;
    chain.nextTick = s.tick + CHAIN.popEvery;
  }
  s.enemies = s.enemies.filter((e) => e.hp > 0);
  s.chains = s.chains.filter((c) => c.next < c.pops.length);
}
