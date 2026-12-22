import { sec } from '../sim/constants';

export type EnemyKind = 'gloop' | 'flea' | 'spitter';

/** Starting values from the design plan's enemy roster. */
export const ENEMIES: Record<EnemyKind, { name: string; hp: number; speed: number; xp: number }> = {
  gloop: { name: 'Gloop', hp: 24, speed: 32, xp: 1 },
  flea: { name: 'Cork Flea', hp: 18, speed: 52, xp: 1 },
  spitter: { name: 'Spitter', hp: 36, speed: 28, xp: 2 },
};

/**
 * Crouches, then dashes along the line it marked when it crouched. The plan's 65 px dash was too
 * short: most Fleas died before they were close enough to start one.
 */
export const FLEA = { range: 110, crouch: sec(0.5), distance: 100, dash: sec(0.35), rest: sec(1.2) };

/** Holds its distance, puffs its cheeks, then shoots straight. */
export const SPITTER = { hold: 105, slack: 10, tell: sec(0.7), every: sec(3), shotSpeed: 78, shotRadius: 3 };
