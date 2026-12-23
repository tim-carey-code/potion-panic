import { sec } from '../sim/constants';

export type EnemyKind = 'gloop' | 'flea' | 'spitter' | 'crab' | 'mop';

/** Starting values from the design plan's enemy roster. */
export const ENEMIES: Record<EnemyKind, { name: string; hp: number; speed: number; xp: number; points: number }> = {
  gloop: { name: 'Gloop', hp: 24, speed: 32, xp: 1, points: 10 },
  flea: { name: 'Cork Flea', hp: 18, speed: 52, xp: 1, points: 10 },
  spitter: { name: 'Spitter', hp: 36, speed: 28, xp: 2, points: 10 },
  /** Its shell halves direct hits until any reaction cracks it for good. */
  crab: { name: 'Kiln Crab', hp: 95, speed: 21, xp: 3, points: 25 },
  /** Steals patches: the reason to cash out a chain early. */
  mop: { name: 'Mop Mimic', hp: 48, speed: 40, xp: 2, points: 25 },
};

/** Holds the mop up for this long before swallowing the locked patch, from this close. */
export const MOP = { tell: sec(0.8), reach: 10 };

/**
 * Crouches, then dashes along the line it marked when it crouched. The plan's 65 px dash was too
 * short: most Fleas died before they were close enough to start one.
 */
export const FLEA = { range: 110, crouch: sec(0.5), distance: 100, dash: sec(0.35), rest: sec(1.2) };

/**
 * Seconds of the player's current walk that monsters allow for, so running in one direction for
 * ever is not safe and turning after a warning is. Only every other walker and Spitter does it:
 * together with the rest they close in from two sides instead of trailing in one clump.
 */
export const LEAD = { walk: 0.9, flea: 0.6, spitter: 1 };

/** Holds its distance, puffs its cheeks, then shoots straight. */
export const SPITTER = { hold: 105, slack: 10, tell: sec(0.7), every: sec(3), shotSpeed: 78, shotRadius: 3 };
