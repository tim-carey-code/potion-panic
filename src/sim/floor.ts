import { FLOOR } from './constants';

type Point = { x: number; y: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function clampFloor(o: Point, r: number) {
  o.x = clamp(o.x, FLOOR.x1 + r, FLOOR.x2 - r);
  o.y = clamp(o.y, FLOOR.y1 + r, FLOOR.y2 - r);
}

export const within = (e: Point, x: number, y: number, r: number) => Math.hypot(e.x - x, e.y - y) <= r;
