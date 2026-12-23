// Starting values from the design plan. All times are in ticks at 60 ticks/s.
export const TPS = 60;
export const sec = (s: number) => Math.round(s * TPS);

export const FLOOR = { x1: 16, y1: 38, x2: 464, y2: 262 };
export const ROUND_TICKS = sec(600);
/** 8:00: the final rush, groups arrive from opposite sides at once. */
export const LAST_CALL = sec(480);
export const CROSS_PRESSURE_AT = sec(390);
/** 8:55: spawning stops and every pickup sweeps to the player. */
export const SWEEP_AT = sec(535);
/** 9:00: regular enemies leave, the Grand Bottler takes the floor. */
export const BOSS_AT = sec(540);
/** Regular spawns start here, after the scripted opening. */
export const OPENING = sec(25);

export const PLAYER = {
  hearts: 5,
  speed: 116,
  radius: 5,
  invuln: sec(0.9),
  dashDistance: 48,
  dashTicks: sec(0.15),
  dashCooldown: sec(2.4),
  reach: 144,
};

export const BOMB_FLIGHT = sec(0.22);
export const BOLT_SPEED = 420;

export const PATCH = { life: sec(4), fade: sec(0.6), max: 40, slow: 0.7 };

export const CHAIN = { popEvery: sec(0.05), maxPatches: 12 };

/** Body size, shared by every enemy so far. */
export const GLOOP = { radius: 6, separation: 11 };

export const SPAWN = { warning: sec(0.7), minDistance: 80 };

/**
 * The plan's ten-minute schedule: spawns per second, live cap, the share of groups that are
 * Cork Fleas, the most Spitters, Kiln Crabs and Mop Mimics (live + warned) at once, by clock.
 */
export const SCHEDULE = [
  { from: 0, rate: 0.55, cap: 12, fleas: 0, spitters: 0, crabs: 0, mops: 0 },
  { from: sec(60), rate: 0.8, cap: 18, fleas: 0.35, spitters: 0, crabs: 0, mops: 0 },
  { from: sec(120), rate: 1.0, cap: 24, fleas: 0.3, spitters: 1, crabs: 0, mops: 0 },
  { from: sec(210), rate: 1.15, cap: 30, fleas: 0.25, spitters: 2, crabs: 1, mops: 0 },
  { from: sec(300), rate: 1.3, cap: 36, fleas: 0.25, spitters: 2, crabs: 1, mops: 1 },
  { from: CROSS_PRESSURE_AT, rate: 1.5, cap: 44, fleas: 0.25, spitters: 3, crabs: 1, mops: 2 },
  { from: LAST_CALL, rate: 1.8, cap: 52, fleas: 0.3, spitters: 4, crabs: 2, mops: 2 },
];

export const DRAFT = { lastAt: BOSS_AT, firstCost: 12, costStep: 6, firstFallback: sec(45), maxRank: 2 };

export const CRYSTAL = { reach: 36, speed: 220 };

/** Every 45th regular kill drops a heart while the player is hurt; two may wait on the floor. */
export const HEART = { every: 45, maxFloor: 2 };

/** The Grand Bottler: plan tuning target of 1,600 HP, one damage record per chain. */
export const BOSS = {
  hp: 1600,
  radius: 34,
  // A fan of five corks around the line to the player, telegraphed for 0.7 s.
  fanCorks: 5, fanSpread: 0.42, fanSpeed: 90 / TPS, fanTell: sec(0.7),
  // A line of three warning circles through the player that burst after one second.
  circles: { spacing: 72, radius: 30, fuse: sec(1) },
  // Every eight seconds the machine spills three connected Slime patches on the player's side.
  spill: { every: sec(8), radius: 22, spacing: 18 },
  gloopEvery: sec(6),
  sweep: { every: sec(9), speed: 30 / TPS, width: 44, warn: sec(1) },
  valve: sec(2),
  /** Recovery between patterns, by phase. Phase 3 alternates faster but keeps telegraphs. */
  recovery: [sec(1.5), sec(1.5), sec(1)] as const,
  /** HP fractions where phases 2 and 3 begin. */
  phases: [0.6, 0.25] as const,
  score: { win: 2000, perSecond: 20 },
};
