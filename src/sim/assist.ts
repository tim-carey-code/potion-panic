// Target picking for touch controls. Pure, so it can be tested without a screen.
import { CHAIN, PLAYER } from './constants';
import { collectGroup } from './reactions/patches';
import type { State } from './types';

type Point = { x: number; y: number };

export function nearestEnemy(s: State): Point | undefined {
  let best: Point | undefined;
  let bestDistance = Infinity;
  for (const e of s.enemies) {
    const d = Math.hypot(e.x - s.player.x, e.y - s.player.y);
    if (d < bestDistance) { best = { x: e.x, y: e.y }; bestDistance = d; }
  }
  return best;
}

/** The reachable patch whose group holds the most enemies, else the nearest enemy. */
export function sparkTarget(s: State): Point | undefined {
  let best: Point | undefined;
  let bestEnemies = -1;
  let bestDistance = Infinity;
  for (const patch of s.patches) {
    const d = Math.hypot(patch.x - s.player.x, patch.y - s.player.y);
    if (patch.element === s.flasks[1].element || patch.expires <= s.tick || d > PLAYER.reach) continue;
    const group = collectGroup(s.patches, patch, CHAIN.maxPatches);
    const enemies = s.enemies.filter((e) => group.some((p) => Math.hypot(e.x - p.x, e.y - p.y) <= p.r)).length;
    if (enemies > bestEnemies || (enemies === bestEnemies && d < bestDistance)) {
      best = { x: patch.x, y: patch.y };
      bestEnemies = enemies;
      bestDistance = d;
    }
  }
  return best ?? nearestEnemy(s);
}
