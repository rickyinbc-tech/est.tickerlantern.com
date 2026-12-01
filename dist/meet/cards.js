// The card registry: every conversation card, in reading order, plus the one
// function that turns a card and some inputs into its chart, takeaway and table.
import { CARDS_A } from './cards-a.js';
import { CARDS_B } from './cards-b.js';
import { normalize, changed, context } from './card-kit.js';
import { taxTable } from './models.js';
import { F, TAX, MARKET } from './facts.js';

export { normalize, changed, encodeList, decodeList, showValue } from './card-kit.js';
export const CARDS = [...CARDS_A, ...CARDS_B];
export const cardById = id => CARDS.find(card => card.id === id);
/** A decoded list with unknown cards removed and each card's values reduced to its own changed inputs, so a link or a saved meeting can carry nothing else. */
export const cleanList = items => items.filter(item => cardById(item.id)).map(item => { const card = cardById(item.id); return { id: item.id, raw: changed(card, normalize(card, item.raw)) }; });
const T = taxTable(TAX);

/** Render one card. `raw` may come from a form or a link; it is clamped first. */
export function renderCard(card, raw = {}, { lang = 'en', w = 760, h, big = false, id } = {}) {
  const state = normalize(card, raw), c = context({ lang, w, h, big, id: id || `ml-${card.id}`, F, T, MARKET });
  const view = card.view(state, c);
  // Optional sentences can leave a doubled or trailing space behind.
  return { state, ...view, take: view.take.replace(/ {2,}/g, ' ').trim() };
}
