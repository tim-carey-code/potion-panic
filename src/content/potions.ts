// Element, delivery and reaction tables from the design plan. IDs are stable.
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
};
export type Delivery = keyof typeof DELIVERIES;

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

export const BOUNCE = { damage: 0.6, radius: 0.75, hop: 32, jump: 56 };
