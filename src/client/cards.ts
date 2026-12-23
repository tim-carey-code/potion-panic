// The words on a draft card. Pure, so the recipes shown can be tested.
import { passiveById } from '../content/passives';
import { BOUNCE, DELIVERIES, ELEMENTS, MODIFIERS, reactionFor, type Element } from '../content/potions';
import { PLAYER } from '../sim/constants';
import { maxHearts } from '../sim/health';
import { parseCard } from '../sim/draft';
import type { Flask, State } from '../sim/types';

export const SYMBOL: Record<Element, string> = { slime: '●', lightning: '⚡', fire: '▲', ice: '◆' };

export const recipe = (f: Flask) =>
  `${SYMBOL[f.element]} ${ELEMENTS[f.element].name} ${DELIVERIES[f.delivery].name}${f.modifier ? ` + ${MODIFIERS[f.modifier].name}` : ''}`;

export interface CardText {
  title: string;
  /** The affected flask before and after, or the stat before and after. */
  before: { text: string; element?: Element };
  after: { text: string; element?: Element };
  detail: string;
}

const flaskName = (i: number) => (i ? 'Flask B' : 'Flask A');
const percent = (v: number) => `${Math.round(v * 100)}%`;

/** Before/after wording for every passive, by its id and rank. */
const passiveText = (s: State, kind: keyof State['passives']): CardText => {
  const def = passiveById(kind);
  const rank = s.passives[kind];
  const state = (r: number): string => {
    switch (kind) {
      case 'wide': return `Patches +${r * 15}%`;
      case 'cork': return `Throw cooldown −${r * 10}%`;
      case 'syrup': return `Patch life +${r} s`;
      case 'shoes': return `${Math.round(PLAYER.speed * (1 + 0.1 * r))} speed`;
      case 'soles': return `Dash cooldown ${(2.4 - 0.4 * r).toFixed(1)} s`;
      case 'mitts': return `Pickup reach ${36 + 24 * r} px`;
      case 'specs': return 'Block 1 hit / 60 s';
      case 'flask': return `${maxHearts(s)} max hearts`;
      case 'glass': return `Direct hits +${r * 20}%`;
      case 'bang': return `Reactions +${r * 15}% radius`;
      case 'mix': return `Big chains +${r * 15}% damage`;
      case 'crew': return 'Heal after five 6+ chains';
    }
  };
  return { title: def.name, before: { text: state(rank) }, after: { text: state(rank + 1) }, detail: def.detail };
};

export function cardText(s: State, id: string): CardText {
  const card = parseCard(id);
  if (card.kind !== 'modifier' && card.kind !== 'element' && card.kind !== 'delivery') return passiveText(s, card.kind);

  const from = s.flasks[card.flask];
  const to: Flask = { ...from };
  if (card.kind === 'modifier') to.modifier = card.modifier;
  else if (card.kind === 'element') to.element = card.element;
  else to.delivery = card.delivery;

  const other = s.flasks[1 - card.flask].element;
  const reaction = reactionFor(to.element, other);
  const pair = reaction ? `With ${ELEMENTS[other].name}: ${reaction.name}, ${reaction.preview}.` : '';
  const modDetail = () => {
    if (card.kind !== 'modifier') return undefined;
    if (card.modifier === 'bounce') {
      const flavor = to.delivery === 'bolt'
        ? `Jumps to another monster within ${BOUNCE.jump} px`
        : to.delivery === 'trap'
          ? `Replants ${BOUNCE.hop} px toward the nearest monster, arming once more`
          : `Hops ${BOUNCE.hop} px forward`;
      return `${flavor} for a second hit: ${percent(BOUNCE.damage)} damage, ${percent(BOUNCE.radius)} size.`;
    }
    if (card.modifier === 'split') {
      const flavor = to.delivery === 'bolt'
        ? `Two extra bolts at ±${MODIFIERS.split.fan}°`
        : to.delivery === 'trap'
          ? `Two small splashes left and right when it goes off`
          : `Two small splashes ${MODIFIERS.split.offset} px either side of the landing`;
      return `${flavor}: ${percent(MODIFIERS.split.childDamage)} damage, ${percent(MODIFIERS.split.childRadius)} size. Children make puddles but never split or bounce.`;
    }
    return 'Puddles last twice as long' + (to.delivery === 'trap' ? ' after the trap goes off.' : '.');
  };
  const detail = card.kind === 'modifier'
    ? modDetail()!
    : card.kind === 'delivery'
      ? card.delivery === 'bolt'
        ? 'Flies fast. Bursts on a monster or a different puddle.'
        : card.delivery === 'trap'
          ? 'Lands, arms, and goes off under a monster or after 3 s, hitting 50% harder.'
          : 'Arcs over to the reticle and hits the whole circle.'
      : `${ELEMENTS[to.element].damage} damage. ${pair}`;
  return {
    title: card.kind === 'modifier' ? `${MODIFIERS[card.modifier].name} on ${flaskName(card.flask)}`
      : card.kind === 'element' ? `${ELEMENTS[card.element].name} in ${flaskName(card.flask)}`
      : `${DELIVERIES[card.delivery].name} for ${flaskName(card.flask)}`,
    before: { text: recipe(from), element: from.element },
    after: { text: recipe(to), element: to.element },
    detail,
  };
}
