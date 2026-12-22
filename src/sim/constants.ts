// Starting values from the design plan. All times are in ticks at 60 ticks/s.
export const TPS = 60;
export const sec = (s: number) => Math.round(s * TPS);

export const FLOOR = { x1: 16, y1: 38, x2: 464, y2: 262 };
export const ROUND_TICKS = sec(180);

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

export const GLOOP = { hp: 24, speed: 32, radius: 6, separation: 11, xp: 1 };

export const SPAWN = { warning: sec(0.7), minDistance: 80 };

/** Spawns per second and the live cap, by the clock. */
export const SCHEDULE = [
  { from: 0, rate: 0.55, cap: 12 },
  { from: sec(60), rate: 0.8, cap: 18 },
  { from: sec(120), rate: 1.0, cap: 24 },
];

export const DRAFT = { firstCost: 12, costStep: 6, firstFallback: sec(45), maxRank: 2 };

export const CRYSTAL = { reach: 36, speed: 220 };
