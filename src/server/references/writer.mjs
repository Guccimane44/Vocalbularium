// @ts-check
// One card's writing with its references (D385), shared by generation and the
// golden set, so the gate measures cards as users get them: the route, the
// request with the entries, the fallback tried once more on the default model,
// the forms from the entry's table, a Chinese word's one reading, and an
// assisted facet written empty dropped.
import { route } from './route.mjs';
import { withForms } from './forms.mjs';
import { joinedReading } from './cedict.mjs';

/** @typedef {{ generate(request: any, signal?: AbortSignal): Promise<unknown>, model?: string | null }} Writer */

// An assisted facet a reply wrote empty, as when told to leave it out: dropped
// before the module's shapes check it, so it never refuses the card.
/** @param {string} facet @param {unknown} value */
const emptyAssisted = (facet, value) => facet === 'etymology' ? !value || typeof value !== 'object' || !String(/** @type {any} */ (value).text ?? '').trim() || !(/** @type {any} */ (value).origins?.length)
  : ['synonyms', 'antonyms'].includes(facet) ? Array.isArray(value) && !value.length : false;

/**
 * A Chinese card's Pinyin from CC-CEDICT: when the selection has exactly one
 * reading there, its one line takes that reading, as said and written as one
 * word, in place of the model's. With several readings (行, 东西) the model's
 * choice by the Context stays, as does a line that is not the selection.
 * @param {any} reply @param {import('./index.mjs').SelectionReferences} references
 * @returns {{ reply: any, filled: boolean }}
 */
export function withReading(reply, references) {
  const lines = reply?.facets?.pinyin;
  const [reading] = references.readings ?? [];
  if (references.readings?.length !== 1 || !Array.isArray(lines) || lines.length !== 1) return { reply, filled: false };
  const [line] = lines;
  if (typeof line?.text !== 'string' || line.text.replace(/[\s　]/g, '') !== references.word.replace(/[\s　]/g, '')) return { reply, filled: false };
  // Only a reading of syllables alone: a selection with a Latin letter or digit (AA制, 3D), or a proverb's comma, is left to the model.
  if (/[\p{Script=Latin}\d]/u.test(references.word) || !reading.split(' ').every(syllable => /^\p{Script=Latin}+$/u.test(syllable) && /[aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]|^r$/i.test(syllable))) return { reply, filled: false };
  return { reply: { ...reply, facets: { ...reply.facets, pinyin: [{ ...line, pinyin: joinedReading(reading) }] } }, filled: true };
}

/**
 * The model that writes a card and a `generate` for the domain's module
 * functions, which sends the references and reads the reply. `state` tells,
 * once it has run, which model wrote the card, which facets came from a
 * table or CC-CEDICT, and which entry the core named.
 * @param {{
 *   references: import('./index.mjs').SelectionReferences | null, asked: readonly string[],
 *   provider: Writer, fallback?: Writer | null,
 *   send: (writer: Writer, extra: { references?: unknown }) => Promise<unknown>,
 *   onFallbackFailed?: (error: unknown) => void
 * }} options
 */
export function referencedWriter({ references, asked, provider, fallback = null, send, onFallbackFailed = () => {} }) {
  const routed = route(asked, references);
  const writer = routed.fallback && fallback ? fallback : provider;
  const state = { routed, writer, wrote: writer, filled: /** @type {string[]} */ ([]), entry: 0, raw: /** @type {any} */ (null) };
  /** @param {any} request */
  async function generate(request) {
    const extra = references ? { references: references.request } : {};
    let reply;
    try { reply = await send(writer, extra); }
    catch (error) {
      if (writer === provider) throw error;
      onFallbackFailed(error);
      state.wrote = provider;
      reply = await send(provider, extra);
    }
    state.raw = reply;
    if (!references) return reply;
    // The forms of the entry the core names replace the model's; the core's "entry" goes.
    const formed = withForms(reply, references, request.facets ?? []);
    const read = withReading(formed.reply, references);
    state.filled = [...formed.filled, ...(read.filled ? ['pinyin'] : [])];
    state.entry = formed.entry;
    const facets = Object.fromEntries(Object.entries(/** @type {any} */ (read.reply).facets ?? {}).filter(([facet, value]) => !emptyAssisted(facet, value)));
    return { ...read.reply, facets };
  }
  return { generate, state };
}
