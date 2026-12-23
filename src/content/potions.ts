// Element, delivery, modifier and reaction tables from the design plan. IDs are stable.
const sec = (s: number) => Math.round(s * 60);

export const ELEMENTS = {
  slime: { name: 'Slime', damage: 10 },
  lightning: { name: 'Lightning', damage: 18 },
  fire: { name: 'Fire', damage: 12 },
  ice: { name: 'Ice', damage: 12 },
};
export type Element = keyof typeof ELEMENTS;
export const ELEMENT_IDS = Object.keys(ELEMENTS) as Element[];

export const DELIVERIES = {
  /** Arcs to the reticle and hits everything in the circle. */
  bomb: { name: 'Bomb', cooldown: sec(0.45), hit: 20, radius: 20 },
  /** Flies fast and bursts on the first creature or different patch. */
  bolt: { name: 'Bolt', cooldown: sec(0.32), hit: 9, radius: 12 },
  /** Lands at the reticle, arms, then goes off under a creature or on timeout. */
  trap: { name: 'Trap', cooldown: sec(0.75), hit: 26, radius: 26 },
};
export type Delivery = keyof typeof DELIVERIES;

/** One flask has one modifier socket. It starts empty. */
export const MODIFIERS = {
  /** Two small splashes beside the landing, or two extra bolts on a fan. */
  split: { name: 'Split', childDamage: 0.4, childRadius: 0.6, offset: 24, fan: 15 },
  /** Hops onward after landing. Children never bounce or split. */
  bounce: { name: 'Bounce', damage: 0.6, radius: 0.75, hop: 32, jump: 56 },
  /** Double patch lifetime; on a trap, after it detonates. */
  lingering: { name: 'Lingering', lifeMultiplier: 2 },
};
export type Modifier = keyof typeof MODIFIERS;
export const MODIFIER_IDS = Object.keys(MODIFIERS) as Modifier[];

/** Kept as its own named export because the flight numbers are used on their own. */
export const BOUNCE = MODIFIERS.bounce;

/** Trap behaviour. Traps wait outside the patch system until they detonate. */
export const TRAP = {
  arm: sec(0.25),
  /** A creature this close, or this much time, sets it off. */
  trigger: 18,
  timeout: sec(3),
  /** Four per flask; placing a fifth activates the oldest. */
  cap: 4,
  /** Detonations hit 1.5× harder than the thrown recipe. */
  bonus: 1.5,
};

export interface Reaction {
  id: 'conductor' | 'hotJam' | 'coldSnap' | 'steamPop' | 'flashFry' | 'shatter';
  name: string;
  pair: [Element, Element];
  damage: number;
  radius: number;
  /** One line for draft cards. */
  preview: string;
}

export const REACTIONS: Reaction[] = [
  { id: 'conductor', name: 'Conductor', pair: ['slime', 'lightning'], damage: 34, radius: 30, preview: 'big zaps along the chain' },
  { id: 'hotJam', name: 'Hot Jam', pair: ['slime', 'fire'], damage: 20, radius: 26, preview: 'pops, then burning jam' },
  { id: 'coldSnap', name: 'Cold Snap', pair: ['slime', 'ice'], damage: 22, radius: 28, preview: 'pops and freezes' },
  { id: 'steamPop', name: 'Steam Pop', pair: ['fire', 'ice'], damage: 28, radius: 32, preview: 'wide cloud of steam' },
  { id: 'flashFry', name: 'Flash Fry', pair: ['fire', 'lightning'], damage: 42, radius: 22, preview: 'hard hit, more on burning' },
  { id: 'shatter', name: 'Shatter', pair: ['ice', 'lightning'], damage: 30, radius: 26, preview: 'breaks frozen monsters' },
];

export function reactionFor(a: Element, b: Element): Reaction | undefined {
  return REACTIONS.find((r) => a !== b && r.pair.includes(a) && r.pair.includes(b));
}

export const STATUS = {
  burn: { damage: 4, every: sec(1), duration: sec(3) },
  chill: { factor: 0.6, duration: sec(1.5), freeze: sec(0.6) },
  coldSnapFreeze: sec(0.8),
  freezeImmunity: sec(1.5),
  hazard: { damage: 6, every: sec(0.5), duration: sec(2) },
  flashFryBurnBonus: 10,
  shatterFrozenBonus: 20,
};

/** Stable journal ID: `slime.bomb.lingering`; plain recipes end in `plain`. */
export const recipeId = (p: { element: Element; delivery: Delivery; modifier: Modifier | null }) =>
  `${p.element}.${p.delivery}.${p.modifier ?? 'plain'}`;
