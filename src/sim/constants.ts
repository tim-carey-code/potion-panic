// Starting values from the design plan. All times are in ticks at 60 ticks/s.
export const TPS = 60;
export const sec = (s: number) => Math.round(s * TPS);

export const FLOOR = { x1: 16, y1: 38, x2: 464, y2: 262 };
export const ROUND_TICKS = sec(180);
/** From here to the end, groups arrive from opposite sides at once. */
export const LAST_CALL = sec(150);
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
 * Spawns per second, live cap, the share of groups that are Cork Fleas and the most Spitters
 * and Kiln Crabs alive at once, by the clock. The plan's ten-minute schedule squeezed into
 * three, and faster after the first playtest found it too easy.
 */
export const SCHEDULE = [
  { from: 0, rate: 0.8, cap: 14, fleas: 0, spitters: 0, crabs: 0 },
  { from: sec(40), rate: 1.3, cap: 20, fleas: 0.4, spitters: 1, crabs: 0 },
  { from: sec(75), rate: 1.6, cap: 26, fleas: 0.4, spitters: 2, crabs: 1 },
  { from: sec(125), rate: 2.0, cap: 34, fleas: 0.45, spitters: 4, crabs: 3 },
  { from: LAST_CALL, rate: 3.0, cap: 40, fleas: 0.45, spitters: 4, crabs: 3 },
];

export const DRAFT = { /** None open this close to the end: the card would hardly be used. */ lastAt: ROUND_TICKS - sec(12), firstCost: 12, costStep: 6, firstFallback: sec(45), maxRank: 2 };

export const CRYSTAL = { reach: 36, speed: 220 };
