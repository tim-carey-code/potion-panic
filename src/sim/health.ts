import { PLAYER } from './constants';
import type { State } from './types';

/** Spare Flask ranks add maximum hearts. Heals and skips cap here. */
export const maxHearts = (s: State) => PLAYER.hearts + s.passives.flask;
