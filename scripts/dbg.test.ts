import { it } from 'vitest';
import { createState, step } from '../src/sim/sim';
import { BOSS_AT } from '../src/sim/constants';
import { chooseCard, parseCard, skipDraft } from '../src/sim/draft';
import { BUILDS, need, pickForBuild } from './build-probe.test';
import type { State } from '../src/sim/types';

it.runIf(process.env.DBG)('dbg', () => {
  const build = BUILDS.cord as any;
  const s = createState(1);
  while (!s.outcome && s.tick < BOSS_AT) {
    if (s.draft) {
      const cards = s.draft!.cards;
      const st = `A=${s.flasks[0].element}.${s.flasks[0].delivery}.${s.flasks[0].modifier} B=${s.flasks[1].element}.${s.flasks[1].delivery}.${s.flasks[1].modifier} syrup=${s.passives.syrup} mix=${s.passives.mix}`;
      const before = st;
      pickForBuild(s, build, true);
      console.log(`t=${Math.round(s.tick / 60)}s offers=[${cards.join(' | ')}] ${before} -> ${JSON.stringify(s.flasks.map((f) => [f.element, f.delivery, f.modifier]))}`);
    }
    s.player.invuln = 1e9;
    const far = (e: { x: number; y: number }) => Math.hypot(e.x - s.player.x, e.y - s.player.y);
    const near = [...s.enemies].sort((a, b) => far(a) - far(b))[0] ?? { x: 300, y: 150 };
    step(s, { moveX: (240 - s.player.x) / 80, moveY: (150 - s.player.y) / 80, aimX: near.x, aimY: near.y, fireA: true, fireB: false, dash: false });
  }
  console.log(`end: drafts=${s.draftsTaken} xp=${s.xp} kills=${s.kills} flasks=${JSON.stringify(s.flasks.map((f) => [f.element, f.delivery, f.modifier]))} passives=${JSON.stringify(s.passives)}`);
}, 600_000);
