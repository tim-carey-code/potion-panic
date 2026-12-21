import { PATCH } from '../constants';
import type { Patch } from '../types';

export function touching(a: { x: number; y: number; r: number }, b: { x: number; y: number; r: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y) <= a.r + b.r;
}

/** The closest touching patch of another element. Ties go to the oldest id. */
export function findTarget(patches: Patch[], incoming: Patch): Patch | undefined {
  let best: Patch | undefined;
  let bestDistance = Infinity;
  for (const p of patches) {
    if (p.element === incoming.element || !touching(p, incoming)) continue;
    const d = Math.hypot(p.x - incoming.x, p.y - incoming.y);
    if (d < bestDistance || (d === bestDistance && p.id < best!.id)) {
      best = p;
      bestDistance = d;
    }
  }
  return best;
}

/** Breadth-first over touching patches of the start element, oldest neighbours first. */
export function collectGroup(patches: Patch[], start: Patch, limit: number): Patch[] {
  const pool = patches.filter((p) => p.element === start.element).sort((a, b) => a.id - b.id);
  const seen = new Set([start.id]);
  const group = [start];
  for (let i = 0; i < group.length && group.length < limit; i++) {
    for (const p of pool) {
      if (group.length >= limit) break;
      if (!seen.has(p.id) && touching(group[i], p)) {
        seen.add(p.id);
        group.push(p);
      }
    }
  }
  return group;
}

export function addPatch(patches: Patch[], patch: Patch) {
  patches.push(patch);
  while (patches.length > PATCH.max) patches.shift();
}
