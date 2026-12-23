// The twelve passive upgrades. All stack additively with themselves to two ranks
// unless noted; one rank means the card leaves the pool after a single pick.
export interface Passive { id: PassiveId; name: string; ranks: number; detail: string }

export type PassiveId =
  | 'wide' | 'cork' | 'syrup' | 'shoes' | 'soles' | 'mitts'
  | 'specs' | 'flask' | 'glass' | 'bang' | 'mix' | 'crew';

export const PASSIVES: Passive[] = [
  { id: 'wide', name: 'Wide Mouth', ranks: 2, detail: '+15% patch radius per rank. The direct hit area is unchanged.' },
  { id: 'cork', name: 'Quick Cork', ranks: 2, detail: '−10% throw cooldown per rank, both flasks.' },
  { id: 'syrup', name: 'Thick Syrup', ranks: 2, detail: '+1 s patch lifetime per rank, before Lingering doubles it.' },
  { id: 'shoes', name: 'Running Shoes', ranks: 2, detail: '+10% move speed per rank.' },
  { id: 'soles', name: 'Spring Soles', ranks: 2, detail: '−0.4 s dash cooldown per rank.' },
  { id: 'mitts', name: 'Magnet Mitts', ranks: 2, detail: '+24 px crystal pickup reach per rank.' },
  { id: 'specs', name: 'Safety Specs', ranks: 1, detail: 'Block one hit every 60 s. Ready from the start.' },
  { id: 'flask', name: 'Spare Flask', ranks: 2, detail: 'One more maximum heart per rank, filled immediately.' },
  { id: 'glass', name: 'Heavy Glass', ranks: 2, detail: '+20% initial direct hit damage per rank. Child hits stay small.' },
  { id: 'bang', name: 'Big Bang', ranks: 2, detail: '+15% reaction radius per rank.' },
  { id: 'mix', name: 'Perfect Mix', ranks: 2, detail: '+15% reaction damage per rank on chains of four or more.' },
  { id: 'crew', name: 'Cleanup Crew', ranks: 1, detail: 'Heal one heart after five chains of six or more.' },
];

export const PASSIVE_IDS: PassiveId[] = PASSIVES.map((p) => p.id);
export const passiveById = (id: string) => PASSIVES.find((p) => p.id === id)!;
