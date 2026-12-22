export type Element = 'slime' | 'lightning';

export interface Input {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  fireA: boolean;
  fireB: boolean;
  dash: boolean;
}

export interface Player {
  x: number; y: number;
  hearts: number;
  invuln: number;
  dashLeft: number; dashCooldown: number;
  dashX: number; dashY: number;
  faceX: number; faceY: number;
  cooldownA: number; cooldownB: number;
}

export interface Enemy { id: number; x: number; y: number; hp: number }

export interface Shot {
  id: number;
  kind: 'bomb' | 'bolt';
  x: number; y: number;
  fromX: number; fromY: number;
  toX: number; toY: number;
  age: number;
}

export interface Patch {
  id: number;
  element: Element;
  x: number; y: number; r: number;
  born: number; expires: number;
}

export interface Chain {
  id: number;
  pops: { x: number; y: number }[];
  next: number;
  nextTick: number;
  hits: Record<number, number>;
}

export interface Vent { id: number; x: number; y: number; ticks: number }

export interface State {
  seed: number;
  rng: number;
  tick: number;
  nextId: number;
  player: Player;
  enemies: Enemy[];
  shots: Shot[];
  patches: Patch[];
  chains: Chain[];
  vents: Vent[];
  spawnBudget: number;
  groupSize: number;
  score: { kills: number; chains: number; hearts: number };
  kills: number;
  bestChain: number;
  chainsTriggered: number;
  outcome: null | 'passed' | 'hearts';
}

export type GameEvent =
  | { type: 'throw'; kind: Shot['kind'] }
  | { type: 'patch'; element: Element; x: number; y: number }
  | { type: 'impact'; element: Element; x: number; y: number; r: number }
  | { type: 'chain'; size: number }
  | { type: 'pop'; x: number; y: number; index: number; size: number }
  | { type: 'kill'; x: number; y: number }
  | { type: 'hurt' }
  | { type: 'dash' };
