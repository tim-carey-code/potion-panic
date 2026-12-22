// How hard is the game? Bots play 60 seeds each, seeing the room late. They compare builds;
// they say nothing about people.   PROBE=1 npx vitest run scripts/probe.test.ts
import { it } from 'vitest';
import { FLEA } from '../src/content/enemies';
import { chooseCard, skipDraft } from '../src/sim/draft';
import { createState, step } from '../src/sim/sim';
import type { Bullet, Enemy } from '../src/sim/types';

function run(seed: number, lag: number, shoot: boolean) {
  const s = createState(seed);
  const past: { enemies: Enemy[]; bullets: Bullet[] }[] = [];
  while (!s.outcome) {
    if (s.draft && !chooseCard(s, seed % 3)) skipDraft(s);
    past.push({ enemies: s.enemies.map((e) => ({ ...e })), bullets: s.bullets.map((b) => ({ ...b })) });
    if (past.length > lag + 1) past.shift();
    const seen = past[0], me = s.player;
    // Try standing still and 16 directions; take the one that ends up furthest from trouble.
    let best = -Infinity, moveX = 0, moveY = 0;
    for (let k = 0; k <= 16; k++) {
      const on = k < 16 ? 1 : 0, mx = Math.cos((k * Math.PI) / 8) * on, my = Math.sin((k * Math.PI) / 8) * on;
      let score = 0;
      for (const t of [0.12, 0.3, 0.5]) {
        const x = Math.max(21, Math.min(459, me.x + mx * 116 * t)), y = Math.max(43, Math.min(257, me.y + my * 116 * t));
        const avoid = (ex: number, ey: number, r: number, weight: number) => {
          const d = Math.hypot(ex - x, ey - y);
          score -= (weight * Math.max(0, r - d)) / r + (d < 14 ? 20 : 0);
        };
        for (const e of seen.enemies) {
          avoid(e.x, e.y, 60, 2);
          if (e.kind === 'flea' && e.act !== 'walk') for (let q = 0; q <= FLEA.distance; q += 12) avoid(e.x + e.dirX * q, e.y + e.dirY * q, 18, 3);
        }
        for (const b of seen.bullets) avoid(b.x + b.vx * (t * 60 + lag), b.y + b.vy * (t * 60 + lag), 22, 4);
        score -= Math.hypot(x - 240, y - 150) / 300;
      }
      if (score > best) { best = score; moveX = mx; moveY = my; }
    }
    const far = (e: Enemy) => Math.hypot(e.x - me.x, e.y - me.y);
    const near = [...seen.enemies].sort((a, b) => far(a) - far(b))[0] ?? { x: 300, y: 150 };
    step(s, { moveX, moveY, aimX: near.x, aimY: near.y, fireA: shoot, fireB: shoot && s.tick % 90 > 60, dash: seen.enemies.some((e) => far(e) < 18) });
  }
  return s.outcome === 'passed';
}

it.runIf(process.env.PROBE)('probe', () => {
  for (const [lag, shoot] of [[12, true], [18, true], [24, true], [12, false]] as const) {
    const passed = Array.from({ length: 60 }, (_, i) => run(i + 1, lag, shoot)).filter(Boolean).length;
    console.log(`reacts after ${lag / 60} s, ${shoot ? 'throws' : 'never throws'}: ${passed} of 60 pass`);
  }
}, 600_000);
