const KEY = 'potion-panic.best';

export interface Best { score: number; chain: number }

export function loadBest(): Best {
  try {
    const { score, chain } = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { score: Number(score) || 0, chain: Number(chain) || 0 };
  } catch {
    return { score: 0, chain: 0 };
  }
}

/** Keeps the higher of each. Returns what stood before this run. */
export function saveBest(run: Best): Best {
  const old = loadBest();
  const best = { score: Math.max(old.score, run.score), chain: Math.max(old.chain, run.chain) };
  try { localStorage.setItem(KEY, JSON.stringify(best)); } catch { /* storage may be blocked */ }
  return old;
}
