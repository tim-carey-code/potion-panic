// Finds seeds where a sample build is complete before the boss. Selection only: the recorded
// win still has to come from a real browser run. PROBE_BUILDS=1 npx vitest run scripts/build-probe.test.ts
import { it } from 'vitest';
import { BOSS_AT } from '../src/sim/constants';
import { PASSIVE_IDS, passiveById } from '../src/content/passives';
import { chooseCard, parseCard, rerollDraft, skipDraft } from '../src/sim/draft';
import { createState, step } from '../src/sim/sim';
import type { State } from '../src/sim/types';

export const BUILDS = {
  cord: { name: 'Extension Cord', t: [{ element: 'slime', delivery: 'bomb', modifier: 'lingering' }, { element: 'lightning', delivery: 'bolt', modifier: 'bounce' }], passives: ['syrup', 'mix'] },
  freezer: { name: 'Freezer Aisle', t: [{ element: 'ice', delivery: 'trap', modifier: 'split' }, { element: 'lightning', delivery: 'bomb', modifier: 'lingering' }], passives: [] },
  marshal: { name: 'Fire Marshal', t: [{ element: 'fire', delivery: 'bomb', modifier: 'split' }, { element: 'ice', delivery: 'bolt', modifier: 'bounce' }], passives: [] },
} as const;

const RANKS: Record<string, number> = { specs: 1, crew: 1 };
const SURVIVAL = ['flask', 'specs', 'soles', 'shoes', 'mitts', 'glass', 'bang', 'cork', 'wide', 'crew'];

type Build = (typeof BUILDS)[keyof typeof BUILDS];

export const need = (s: State, slot: number, f: 0 | 1, build: Build) => {
  const flask = s.flasks[f];
  const want = build.t[f] as Record<string, string | null>;
  const key = slot === 0 ? 'element' : slot === 1 ? 'delivery' : 'modifier';
  return flask[key] !== want[key];
};

/** Pick the card that advances the build; reroll once when nothing does and pieces are missing. */
export function pickForBuild(s: State, build: Build, allowReroll: boolean): void {
  const cards = s.draft!.cards;
  const needPieces = [0, 1].some((f) => [0, 1, 2].some((slot) => need(s, slot, f as 0 | 1, build)))
    || build.passives.some((p) => s.passives[p] < 1);
  let best = 0, bi = -1;
  cards.forEach((id, i) => {
    const card = parseCard(id);
    let sc = 0;
    if (card.kind === 'modifier' || card.kind === 'element' || card.kind === 'delivery') {
      const slot = card.kind === 'modifier' ? 2 : card.kind === 'element' ? 0 : 1;
      const want = (build.t[card.flask] as Record<string, string | null>)[slot === 0 ? 'element' : slot === 1 ? 'delivery' : 'modifier'];
      const got = slot === 0 ? card.element : slot === 1 ? card.delivery : card.modifier;
      if (need(s, slot, card.flask, build) && got === want) sc = 2;
    } else if (PASSIVE_IDS.includes(card.kind)) {
      if (build.passives.includes(card.kind)) sc = s.passives[card.kind] < 1 ? 1.5 : 0.5;
      else if (!needPieces && SURVIVAL.includes(card.kind) && s.passives[card.kind] < (RANKS[card.kind] ?? 2)) sc = 0.5;
    }
    if (sc > best) { best = sc; bi = i; }
  });
  if (bi >= 0) { chooseCard(s, bi); return; }
  if (allowReroll && needPieces && s.rerolls > 0 && rerollDraft(s)) { pickForBuild(s, build, false); return; }
  skipDraft(s);
}

const loadoutDone = (s: State, build: Build) =>
  ([0, 1] as const).every((f) => need(s, 0, f, build) === false && need(s, 1, f, build) === false && need(s, 2, f, build) === false)
  && build.passives.every((p) => s.passives[p] >= 1);

function run(seed: number, build: Build) {
  const s = createState(seed);
  while (!s.outcome) {
    if (s.draft) pickForBuild(s, build, true);
    if (s.boss) {
      // Hold under the machine so chains reach it; dodge marked spots with a dash.
      const spots = s.boss.pattern?.spots ?? [];
      const near = spots.some((sp) => Math.hypot(sp.x - s.player.x, sp.y - s.player.y) < 44);
      step(s, {
        moveX: (240 - s.player.x) / 60, moveY: (205 - s.player.y) / 60,
        aimX: 240, aimY: 134, fireA: true,
        fireB: s.patches.some((p) => Math.hypot(p.x - 240, p.y - 134) < 60),
        dash: near,
      });
      if (s.tick >= BOSS_AT && !loadoutDone(s, build)) return { seed, aborted: true as const };
    } else {
      // Before the boss: seed selection only, so the picker cannot die — hearts never fall here.
      s.player.invuln = 1e9;
      // A cautious wanderer that aims at the nearest monster, so kills and XP stay plausible.
      const far = (e: { x: number; y: number }) => Math.hypot(e.x - s.player.x, e.y - s.player.y);
      const near = [...s.enemies].sort((a, b) => far(a) - far(b))[0] ?? { x: 300, y: 150 };
      step(s, {
        moveX: (240 - s.player.x) / 80, moveY: (150 - s.player.y) / 80,
        aimX: near.x, aimY: near.y, fireA: true, fireB: false, dash: false,
      });
    }
  }
  return { seed, aborted: false as const, outcome: s.outcome, t: Math.round(s.tick / 60), bossHp: s.boss?.hp, hearts: s.player.hearts };
}

it.runIf(process.env.PROBE_BUILDS)(`builds`, () => {
  for (const [key, build] of Object.entries(BUILDS)) {
    const results = [];
    for (let seed = 1; seed <= 40; seed++) results.push(run(seed, build));
    const done = results.filter((r) => !r.aborted);
    const wins = done.filter((r) => r.outcome === 'passed');
    console.log(`${build.name}: loadout complete on ${done.filter((d) => d.t >= 600).length + wins.length} of 40 seeds;`
      + ` wins: ${wins.map((w) => `${w.seed} at ${w.t}s`).join(', ') || 'none'}`
      + ` (timeouts: ${done.filter((d) => d.outcome === 'retest').map((d) => `${d.seed} hp ${d.bossHp}`).join(', ') || 'none'})`);
  }
}, 600_000);
