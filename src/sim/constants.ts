// Starting values from the design plan. All times are in ticks at 60 ticks/s.
export const TPS = 60;
export const sec = (s: number) => Math.round(s * TPS);

export const FLOOR = { x1: 16, y1: 38, x2: 464, y2: 262 };
export const ROUND_TICKS = sec(90);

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

export const BOMB = { cooldown: sec(0.45), flight: sec(0.22), radius: 20, damage: 10 };
export const BOLT = { cooldown: sec(0.32), speed: 420, hit: 9, radius: 12, damage: 18 };

export const PATCH = { life: sec(4), fade: sec(0.6), max: 40, slow: 0.7 };

export const CONDUCTOR = { damage: 34, radius: 30, popEvery: sec(0.05), maxPatches: 12 };

export const GLOOP = { hp: 24, speed: 32, radius: 6, separation: 11 };

export const SPAWN = { warning: sec(0.7), minDistance: 80 };
