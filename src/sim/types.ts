import type { EnemyKind } from '../content/enemies';
import type { PassiveId } from '../content/passives';
import type { Delivery, Element, Modifier, Reaction } from '../content/potions';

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

/** What one flask is set to. Socket cards change it; the modifier starts empty. */
export interface Flask { element: Element; delivery: Delivery; modifier: Modifier | null }

/** The recipe one impact carries, fixed when it was thrown. Later drafts never change it. */
export interface Potion {
  element: Element;
  delivery: Delivery;
  modifier: Modifier | null;
  /** Patch radius. */
  r: number;
  /** Direct hit radius. */
  hit: number;
  damage: number;
  /** Patch lifetime in ticks, with Thick Syrup and Lingering already applied. */
  life: number;
  /** Children never make further children. */
  child: boolean;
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
  /** Safety Specs: one blocked hit, ready again 60 s after it is spent. */
  specsReady: boolean;
  specsRefreshAt: number;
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
  /** Mop Mimic: the patch locked when its tell started. */
  patchId?: number;
}

export interface Shot {
  id: number;
  flask: 0 | 1;
  potion: Potion;
  x: number; y: number;
  fromX: number; fromY: number;
  toX: number; toY: number;
  age: number;
  /** A Split throw spawns its children where this one lands. */
  split: boolean;
  /** Creatures a bolt child flies past: the ones its parent already hit. */
  skip: number[];
}

/** A landed trap. It waits outside the patch system until it detonates. */
export interface Trap {
  id: number;
  flask: 0 | 1;
  potion: Potion;
  x: number; y: number;
  /** Tick it becomes armed, then the tick it times out. */
  armedAt: number;
  expiresAt: number;
  /** Throw direction, so Split splashes go to the left and right of the approach. */
  dirX: number; dirY: number;
  /** A Bounce trap replants once toward the nearest creature. */
  replanted: boolean;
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

/** The Grand Bottler: a fixed-tick machine that holds the floor from 9:00 to the bell. */
export interface Boss {
  hp: number; maxHp: number;
  x: number; y: number;
  phase: 1 | 2 | 3;
  /** The attack in telegraph, or null while recovering. */
  pattern: null | { kind: 'fan'; at: number } | { kind: 'circles'; at: number; spots: { x: number; y: number }[] };
  /** What the last pattern was, so the machine alternates. */
  lastKind: 'fan' | 'circles' | 'spill';
  nextPatternAt: number;
  nextSpillAt: number;
  nextGloopsAt: number;
  /** While this is in the future, reaction damage against the valve is boosted. */
  valveUntil: number;
  sweep: null | { x: number; dir: 1 | -1; at: number };
  nextSweepAt: number;
}

export interface Draft { cards: string[] }

export interface State {
  seed: number;
  rng: number;
  draftRng: number;
  tick: number;
  nextId: number;
  player: Player;
  flasks: [Flask, Flask];
  passives: Record<PassiveId, number>;
  enemies: Enemy[];
  shots: Shot[];
  patches: Patch[];
  chains: Chain[];
  hazards: Hazard[];
  crystals: Crystal[];
  hearts: { id: number; x: number; y: number; pulled: boolean }[];
  traps: Trap[];
  bullets: Bullet[];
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
  score: { kills: number; chains: number; hearts: number; skips: number; xp: number; boss: number; time: number };
  kills: number;
  /** Stable recipe IDs thrown for the first time this run, journal order. */
  discovered: string[];
  bestChain: number;
  chainsTriggered: number;
  /** Chains of six or more since the last Cleanup Crew heal. */
  crewCount: number;
  /** What landed the latest hit. */
  hurtBy: EnemyKind | 'shot' | 'cork' | 'burst' | 'sweep' | null;
  boss: Boss | null;
  outcome: null | 'passed' | 'hearts' | 'retest';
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
  | { type: 'trapArm'; x: number; y: number }
  | { type: 'discover'; id: string }
  | { type: 'pickup' }
  | { type: 'heartDrop'; x: number; y: number }
  | { type: 'eat'; x: number; y: number }
  | { type: 'bossWarn'; kind: 'fan' | 'circles' }
  | { type: 'bossPhase'; phase: 1 | 2 | 3 }
  | { type: 'burst'; x: number; y: number; r: number }
  | { type: 'spill' }
  | { type: 'sweepWarn'; side: 'left' | 'right' }
  | { type: 'valve' }
  | { type: 'win' }
  | { type: 'draft' }
  | { type: 'hurt' }
  | { type: 'block'; x: number; y: number }
  | { type: 'heal' }
  | { type: 'dash' };
