import type { EnemyKind } from '../content/enemies';
import type { Delivery, Element, Reaction } from '../content/potions';

export type { Delivery, Element, EnemyKind };

export interface Input {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  fireA: boolean;
  fireB: boolean;
  dash: boolean;
  /** Where flask B aims when it differs from flask A: the touch spark button. */
  sparkAim?: { x: number; y: number };
}

/** What one flask is set to. Socket cards change it. */
export interface Flask { element: Element; delivery: Delivery; bounce: boolean }

/** The recipe one impact carries, fixed when it was thrown. */
export interface Potion {
  element: Element;
  delivery: Delivery;
  /** Patch radius. */
  r: number;
  /** Direct hit radius. */
  hit: number;
  damage: number;
}

export interface Player {
  x: number; y: number;
  hearts: number;
  invuln: number;
  dashLeft: number; dashCooldown: number;
  /** Walking velocity in px/s, which monsters use to head the player off. */
  vx: number; vy: number;
  dashX: number; dashY: number;
  faceX: number; faceY: number;
  cooldownA: number; cooldownB: number;
}

/** The *Until and *At fields are ticks; a status is on while its tick is ahead. */
export interface Enemy {
  id: number; kind: EnemyKind; x: number; y: number; hp: number;
  /** What it is doing, until when, and the line it locked when the warning began. */
  act: 'walk' | 'tell' | 'dash'; actUntil: number;
  dirX: number; dirY: number;
  readyAt: number;
  burnUntil: number; burnAt: number;
  chillUntil: number;
  freezeUntil: number; immuneUntil: number;
  scorchAt: number;
  /** Halves direct hits until a reaction cracks it. */
  shell: boolean;
}

export interface Shot {
  id: number;
  flask: 0 | 1;
  potion: Potion;
  x: number; y: number;
  fromX: number; fromY: number;
  toX: number; toY: number;
  age: number;
  /** Bounce once after landing. Children never do. */
  bounce: boolean;
  /** Creatures a bolt bounce flies past: the ones its parent already hit. */
  skip: number[];
}

export interface Patch {
  id: number;
  element: Element;
  x: number; y: number; r: number;
  born: number; expires: number;
}

export interface Chain {
  id: number;
  reaction: Reaction['id'];
  pops: { x: number; y: number }[];
  next: number;
  nextTick: number;
  /** Pops that have already reached each creature, and whether it has been crowd controlled. */
  hits: Record<number, number>;
  controlled: Record<number, boolean>;
}

export interface Hazard { id: number; x: number; y: number; r: number; expires: number }
export interface Crystal { id: number; x: number; y: number; xp: number; pulled: boolean }
/** A hostile shot. */
export interface Bullet { id: number; x: number; y: number; vx: number; vy: number }
export interface Vent { id: number; kind: EnemyKind; x: number; y: number; ticks: number }

export interface Draft { cards: string[] }

export interface State {
  seed: number;
  rng: number;
  draftRng: number;
  tick: number;
  nextId: number;
  player: Player;
  flasks: [Flask, Flask];
  passives: { wide: number; shoes: number };
  enemies: Enemy[];
  shots: Shot[];
  patches: Patch[];
  chains: Chain[];
  hazards: Hazard[];
  bullets: Bullet[];
  crystals: Crystal[];
  vents: Vent[];
  spawnBudget: number;
  groupSize: number;
  xp: number;
  /** While set, the whole game is paused until a card is chosen or skipped. */
  draft: Draft | null;
  draftsTaken: number;
  rerolls: number;
  /** Shuffled bags the draft cycles through. */
  bags: { socket: string[]; passive: string[] };
  score: { kills: number; chains: number; hearts: number; skips: number; xp: number };
  kills: number;
  bestChain: number;
  chainsTriggered: number;
  /** What landed the latest hit. */
  hurtBy: EnemyKind | 'shot' | null;
  outcome: null | 'passed' | 'hearts';
}

export type GameEvent =
  | { type: 'throw'; flask: 0 | 1 }
  | { type: 'patch'; element: Element; x: number; y: number }
  | { type: 'impact'; element: Element; x: number; y: number; r: number }
  | { type: 'chain'; size: number; reaction: Reaction['id'] }
  | { type: 'pop'; reaction: Reaction['id']; x: number; y: number; r: number; index: number; size: number }
  | { type: 'kill'; kind: EnemyKind; x: number; y: number }
  | { type: 'crack'; x: number; y: number }
  | { type: 'tell'; kind: EnemyKind }
  | { type: 'pickup' }
  | { type: 'draft' }
  | { type: 'hurt' }
  | { type: 'dash' };
