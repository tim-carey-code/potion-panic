import { PASSIVE_IDS, passiveById, type PassiveId } from '../content/passives';
import { ELEMENT_IDS, MODIFIER_IDS, type Delivery, type Element, type Modifier } from '../content/potions';
import { DRAFT } from './constants';
import { maxHearts } from './health';
import { nextRandom } from './rng';
import type { GameEvent, State } from './types';

// A card is a stable string id: a passive id such as "wide", "cork" or "flask",
// or "modifier:1:bounce", "element:0:fire", "delivery:1:bomb".
export type Card =
  | { kind: PassiveId }
  | { kind: 'modifier'; flask: 0 | 1; modifier: Modifier }
  | { kind: 'element'; flask: 0 | 1; element: Element }
  | { kind: 'delivery'; flask: 0 | 1; delivery: Delivery };

export function parseCard(id: string): Card {
  const [kind, flask, value] = id.split(':');
  const slot = Number(flask) as 0 | 1;
  if (PASSIVE_IDS.includes(kind as PassiveId)) return { kind: kind as PassiveId };
  if (kind === 'modifier') return { kind, flask: slot, modifier: value as Modifier };
  if (kind === 'element') return { kind, flask: slot, element: value as Element };
  if (kind === 'delivery') return { kind, flask: slot, delivery: value as Delivery };
  throw new Error(`bad card id: ${id}`);
}

const PASSIVE_CARDS = [...PASSIVE_IDS];
const SOCKETS = [0, 1].flatMap((f) => [
  ...MODIFIER_IDS.flatMap((m) => [`modifier:${f}:${m}`]),
  ...ELEMENT_IDS.map((e) => `element:${f}:${e}`),
  `delivery:${f}:bomb`,
  `delivery:${f}:bolt`,
  `delivery:${f}:trap`,
]);

/** A card must change something, stay under the cap and keep the two elements different. */
export function isLegal(s: State, id: string): boolean {
  const card = parseCard(id);
  if (card.kind !== 'modifier' && card.kind !== 'element' && card.kind !== 'delivery') {
    return s.passives[card.kind] < passiveById(card.kind).ranks;
  }
  const flask = s.flasks[card.flask];
  if (card.kind === 'modifier') return flask.modifier !== card.modifier;
  if (card.kind === 'delivery') return flask.delivery !== card.delivery;
  return flask.element !== card.element && s.flasks[1 - card.flask].element !== card.element;
}

export const draftCost = (s: State) => DRAFT.firstCost + DRAFT.costStep * s.draftsTaken;

/** Drafts have their own stream, so what you pick never changes the spawns. */
function random(s: State) {
  const stream = { rng: s.draftRng };
  const value = nextRandom(stream);
  s.draftRng = stream.rng;
  return value;
}

function shuffle(s: State, items: string[]) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random(s) * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** The next legal card from a shuffled bag, refilling it once every choice has been seen. */
function draw(s: State, category: 'socket' | 'passive', taken: string[], want: (id: string) => boolean = () => true) {
  const all = category === 'socket' ? SOCKETS : PASSIVE_CARDS;
  const fits = (id: string) => isLegal(s, id) && !taken.includes(id) && want(id);
  let i = s.bags[category].findIndex(fits);
  if (i < 0) {
    if (!all.some(fits)) return undefined;
    s.bags[category] = [...s.bags[category], ...shuffle(s, all.filter((id) => !s.bags[category].includes(id)))];
    i = s.bags[category].findIndex(fits);
  }
  return s.bags[category].splice(i, 1)[0];
}

function deal(s: State): string[] {
  if (s.draftsTaken === 0) return ['wide', 'modifier:1:bounce', 'shoes'].filter((id) => isLegal(s, id));
  const cards: string[] = [];
  const add = (id: string | undefined) => { if (id && cards.length < 3) cards.push(id); };
  const noModifier = !s.flasks[0].modifier && !s.flasks[1].modifier;
  const basic = (e: Element) => e === 'slime' || e === 'lightning';
  // The second draft guarantees a modifier when neither flask has one yet.
  if (s.draftsTaken === 1 && noModifier) add(draw(s, 'socket', cards, (id) => id.startsWith('modifier:')));
  // The third draft introduces a new pair: a new element, Fire or Ice where possible.
  if (s.draftsTaken === 2) {
    const swaps = (want: (e: Element) => boolean) => draw(s, 'socket', cards, (id) => {
      const card = parseCard(id);
      return card.kind === 'element' && want(card.element);
    });
    add(swaps((e) => !basic(e)) ?? swaps(() => true));
  }
  if (!cards.length) add(draw(s, 'socket', cards));
  add(draw(s, 'passive', cards));
  // The wildcard comes from either pool.
  const coin = random(s) < 0.5;
  add(draw(s, coin ? 'socket' : 'passive', cards));
  while (cards.length < 3) {
    const extra = draw(s, 'socket', cards) ?? draw(s, 'passive', cards);
    if (!extra) break;
    cards.push(extra);
  }
  return cards;
}

/** Open a draft when there is enough XP, or at 45 s for the first one. */
export function maybeDraft(s: State, events: GameEvent[]) {
  if (s.draft || s.tick > DRAFT.lastAt) return;
  const timedOut = s.draftsTaken === 0 && s.tick >= DRAFT.firstFallback;
  if (s.xp < draftCost(s) && !timedOut) return;
  s.xp = Math.max(0, s.xp - draftCost(s));
  s.draft = { cards: deal(s) };
  events.push({ type: 'draft' });
}

function close(s: State) {
  s.draft = null;
  s.draftsTaken++;
  if (s.draftsTaken === 1) s.rerolls = 1;
}

export function chooseCard(s: State, index: number): boolean {
  const id = s.draft?.cards[index];
  if (!id || !isLegal(s, id)) return false;
  const card = parseCard(id);
  if (card.kind !== 'modifier' && card.kind !== 'element' && card.kind !== 'delivery') {
    s.passives[card.kind]++;
    if (card.kind === 'flask') s.player.hearts = maxHearts(s); // the new maximum arrives filled
  }
  else if (card.kind === 'modifier') s.flasks[card.flask].modifier = card.modifier;
  else if (card.kind === 'element') s.flasks[card.flask].element = card.element;
  else s.flasks[card.flask].delivery = card.delivery;
  close(s);
  return true;
}

/** Skipping heals a heart, or pays 100 points at full health. */
export function skipDraft(s: State) {
  if (!s.draft) return;
  if (s.player.hearts < maxHearts(s)) s.player.hearts++;
  else s.score.skips += 100;
  close(s);
}

export function rerollDraft(s: State): boolean {
  if (!s.draft || s.rerolls <= 0) return false;
  s.rerolls--;
  s.draft = { cards: deal(s) };
  return true;
}
