import { BOSS, FLOOR, PATCH, PLAYER, ROUND_TICKS, SPAWN, TPS, sec } from './constants';
import { within } from './floor';
import { playerHit } from './enemies';
import type { Boss, GameEvent, State } from './types';

/** Upper center: the machine drops in over the floor's top wall. */
export const BOSS_SPOT = { x: 240, y: FLOOR.y1 + 58 };

/** Where the machine lands at 9:00. */
export function spawnBoss(s: State) {
  s.boss = {
    hp: BOSS.hp, maxHp: BOSS.hp,    x: BOSS_SPOT.x, y: BOSS_SPOT.y,
    phase: 1,
    pattern: null, lastKind: 'circles', // so the first pattern is the fan
    nextPatternAt: s.tick + BOSS.fanTell,
    nextSpillAt: s.tick + BOSS.spill.every,
    nextGloopsAt: s.tick + BOSS.gloopEvery,
    valveUntil: 0, sweep: null, nextSweepAt: s.tick + BOSS.sweep.every,
  };
}

/**
 * Reaction damage against the open valve is boosted; a chain may reach the boss only once per
 * chain (one damage record per boss regardless of sprite size). The key 0 in `chain.hits`
 * belongs to the boss: enemy IDs start at 1.
 */
export function damageBoss(
  s: State, amount: number, events: GameEvent[], reaction = false, mixBoost = 1,
) {
  const b = s.boss;
  if (!b || b.hp <= 0 || amount <= 0) return;
  let damage = Math.floor(amount * mixBoost);
  if (reaction && s.tick < b.valveUntil) damage = Math.floor(damage * 1.5);
  b.hp = Math.max(0, b.hp - damage);
  if (b.hp === 0) win(s, events);
}

/** The stamp lands and the machine collapses; the bell can no longer steal the win. */
function win(s: State, events: GameEvent[]) {
  if (s.outcome) return;
  s.outcome = 'passed';
  const remaining = Math.max(0, ROUND_TICKS - s.tick);
  s.score.boss = BOSS.score.win;
  s.score.time = BOSS.score.perSecond * Math.floor(remaining / TPS);
  s.score.hearts = 100 * s.player.hearts;
  s.score.xp = s.crystals.reduce((sum, c) => sum + c.xp, s.xp);
  events.push({ type: 'win' });
}

/** One heart, from a cork, a burst or the sweep. */
function bossHit(s: State, events: GameEvent[], cause: 'cork' | 'burst' | 'sweep') {
  playerHit(s, events, cause);
}

/** Resolve the telegraphed pattern, then recover — phases 2+ open the valve through recovery. */
function resolvePattern(s: State, b: Boss, events: GameEvent[]) {
  const p = s.player;
  if (b.pattern!.kind === 'fan') {
    const dx = p.x - b.x, dy = p.y - b.y;
    const angle = Math.atan2(dy, dx);
    for (let i = 0; i < BOSS.fanCorks; i++) {
      const a = angle + (BOSS.fanSpread * (i - (BOSS.fanCorks - 1) / 2)) / ((BOSS.fanCorks - 1) / 2);
      s.bullets.push({ id: s.nextId++, x: b.x, y: b.y, vx: Math.cos(a) * BOSS.fanSpeed, vy: Math.sin(a) * BOSS.fanSpeed });
    }
  } else {
    const { radius } = BOSS.circles;
    for (const spot of b.pattern!.spots) {
      events.push({ type: 'burst', x: spot.x, y: spot.y, r: radius });
      if (within(p, spot.x, spot.y, radius + PLAYER.radius)) bossHit(s, events, 'burst');
    }
  }
  b.pattern = null;
  b.nextPatternAt = s.tick + BOSS.recovery[b.phase - 1];
  if (b.phase >= 2) {
    b.valveUntil = s.tick + BOSS.valve;
    events.push({ type: 'valve' });
  }
}

/** Three connected Slime patches on the player's side, so any non-Slime flask has fuel. */
function spill(s: State, b: Boss, events: GameEvent[]) {
  const side = s.player.x < 240 ? -1 : 1;
  const cx = 240 + side * 120;
  const y = Math.min(Math.max(s.player.y, FLOOR.y1 + 10), FLOOR.y2 - 10);
  for (const offset of [-BOSS.spill.spacing, 0, BOSS.spill.spacing]) {
    const x = Math.min(Math.max(cx + offset, FLOOR.x1 + BOSS.spill.radius), FLOOR.x2 - BOSS.spill.radius);
    s.patches.push({ id: s.nextId++, element: 'slime', x, y, r: BOSS.spill.radius, born: s.tick, expires: s.tick + PATCH.life });
  }
  b.nextSpillAt = s.tick + BOSS.spill.every;
  events.push({ type: 'spill' });
}

/** Advance the machine one tick. Corks fly through the ordinary bullet path. */
export function tickBoss(s: State, events: GameEvent[]) {
  const b = s.boss;
  if (!b || b.hp <= 0) return;

  const phase = b.hp > b.maxHp * BOSS.phases[0] ? 1 : b.hp > b.maxHp * BOSS.phases[1] ? 2 : 3;
  if (phase !== b.phase) {
    b.phase = phase;
    events.push({ type: 'bossPhase', phase });
  }

  // Slime service runs in every phase; in phase 3 it becomes one of the alternating patterns.
  if (b.phase < 3 && s.tick >= b.nextSpillAt) spill(s, b, events);

  if (b.phase >= 2 && s.tick >= b.nextGloopsAt) {
    // Two Gloops from the far vents, warned through the ordinary flashing-vent path.
    b.nextGloopsAt = s.tick + BOSS.gloopEvery;
    for (const x of [FLOOR.x1 + 24, FLOOR.x2 - 24]) {
      if (Math.abs(s.player.x - x) > 80) s.vents.push({ id: s.nextId++, kind: 'gloop', x, y: FLOOR.y2 - 30, ticks: SPAWN.warning });
    }
  }

  if (b.phase >= 2 && !b.sweep && s.tick >= b.nextSweepAt) {
    // A slow, clearly marked band across the player's half of the floor.
    const side = s.player.x < 240 ? 'left' : 'right';
    b.sweep = side === 'left'
      ? { x: FLOOR.x1 + BOSS.sweep.width / 2, dir: 1, at: s.tick + BOSS.sweep.warn }
      : { x: FLOOR.x2 - BOSS.sweep.width / 2, dir: -1, at: s.tick + BOSS.sweep.warn };
    b.nextSweepAt = s.tick + BOSS.sweep.every;
    events.push({ type: 'sweepWarn', side });
  }
  if (b.sweep) {
    const sweep = b.sweep;
    if (s.tick >= sweep.at) {
      sweep.x += sweep.dir * BOSS.sweep.speed;
      const center = 240;
      const done = sweep.dir === 1 ? sweep.x >= center : sweep.x <= center;
      if (done) {
        b.sweep = null;
      } else if (Math.abs(s.player.x - sweep.x) <= BOSS.sweep.width / 2 + PLAYER.radius) {
        bossHit(s, events, 'sweep');
      }
    }
  }

  // A telegraph resolves, then the machine recovers before the next one.
  if (b.pattern) {
    if (s.tick >= b.pattern.at) resolvePattern(s, b, events);
    return;
  }
  if (s.tick >= b.nextPatternAt) {
    const kind = b.phase === 3
      ? (b.lastKind === 'fan' ? 'spill' : 'fan')
      : (b.lastKind === 'fan' ? 'circles' : 'fan');
    b.lastKind = kind;
    if (kind === 'spill') {
      spill(s, b, events);
      b.nextPatternAt = s.tick + BOSS.recovery[b.phase - 1];
      b.valveUntil = s.tick + BOSS.valve;
      events.push({ type: 'valve' });
    } else {
      events.push({ type: 'bossWarn', kind });
      b.pattern = kind === 'fan'
        ? { kind: 'fan', at: s.tick + BOSS.fanTell }
        : {
          kind: 'circles', at: s.tick + BOSS.circles.fuse,
          spots: lineThrough(s, b, BOSS.circles.spacing),
        };
    }
  }
}

/** Three spots on the line through the player, spread along the boss-to-player perpendicular. */
function lineThrough(s: State, b: Boss, spacing: number) {
  const p = s.player;
  const dx = p.x - b.x, dy = p.y - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d, ny = dx / d;
  return [-1, 0, 1].map((k) => {
    const spot = { x: p.x + nx * k * spacing, y: p.y + ny * k * spacing };
    spot.x = Math.min(Math.max(spot.x, FLOOR.x1 + 10), FLOOR.x2 - 10);
    spot.y = Math.min(Math.max(spot.y, FLOOR.y1 + 10), FLOOR.y2 - 10);
    return spot;
  });
}
