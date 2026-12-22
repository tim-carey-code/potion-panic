// The words on a draft card. Pure, so the recipes shown can be tested.
import { BOUNCE, DELIVERIES, ELEMENTS, reactionFor, type Element } from '../content/potions';
import { PLAYER } from '../sim/constants';
import { parseCard } from '../sim/draft';
import type { Flask, State } from '../sim/types';

export const SYMBOL: Record<Element, string> = { slime: '●', lightning: '⚡', fire: '▲', ice: '◆' };

export const recipe = (f: Flask) =>
  `${SYMBOL[f.element]} ${ELEMENTS[f.element].name} ${DELIVERIES[f.delivery].name}${f.bounce ? ' + Bounce' : ''}`;

export interface CardText {
  title: string;
  /** The affected flask before and after, or the stat before and after. */
  before: { text: string; element?: Element };
  after: { text: string; element?: Element };
  detail: string;
}

const flaskName = (i: number) => (i ? 'Flask B' : 'Flask A');
const percent = (v: number) => `${Math.round(v * 100)}%`;

export function cardText(s: State, id: string): CardText {
  const card = parseCard(id);
  if (card.kind === 'wide') {
    const rank = s.passives.wide;
    return {
      title: 'Wide Mouth',
      before: { text: `Patches +${rank * 15}%` },
      after: { text: `Patches +${(rank + 1) * 15}%` },
      detail: 'Both flasks. Wider puddles link more easily. Hit area is unchanged.',
    };
  }
  if (card.kind === 'shoes') {
    const speed = (rank: number) => `${Math.round(PLAYER.speed * (1 + 0.1 * rank))} speed`;
    return {
      title: 'Running Shoes',
      before: { text: speed(s.passives.shoes) },
      after: { text: speed(s.passives.shoes + 1) },
      detail: 'Move 10% faster.',
    };
  }

  const from = s.flasks[card.flask];
  const to: Flask = { ...from };
  if (card.kind === 'bounce') to.bounce = true;
  else if (card.kind === 'element') to.element = card.element;
  else to.delivery = card.delivery;

  const other = s.flasks[1 - card.flask].element;
  const reaction = reactionFor(to.element, other);
  const pair = reaction ? `With ${ELEMENTS[other].name}: ${reaction.name}, ${reaction.preview}.` : '';
  const bounce = to.delivery === 'bolt'
    ? `Jumps to another monster within ${BOUNCE.jump} px`
    : `Hops ${BOUNCE.hop} px forward`;
  const detail = card.kind === 'bounce'
    ? `${bounce} for a second hit: ${percent(BOUNCE.damage)} damage, ${percent(BOUNCE.radius)} size.`
    : card.kind === 'delivery'
      ? (card.delivery === 'bolt' ? 'Flies fast. Bursts on a monster or a different puddle.' : 'Arcs over to the reticle and hits the whole circle.')
      : `${ELEMENTS[to.element].damage} damage. ${pair}`;
  return {
    title: card.kind === 'bounce' ? `Bounce on ${flaskName(card.flask)}`
      : card.kind === 'element' ? `${ELEMENTS[card.element].name} in ${flaskName(card.flask)}`
      : `${DELIVERIES[card.delivery].name} for ${flaskName(card.flask)}`,
    before: { text: recipe(from), element: from.element },
    after: { text: recipe(to), element: to.element },
    detail,
  };
}
