// @ts-check
// One card's writing with its references (D385), shared by generation and the
// golden set, so the gate measures cards as users get them: the route, the
// request with the entries, the fallback tried once more on the default model,
// the forms from the entry's table, and an assisted facet written empty dropped.
import { route } from './route.mjs';
import { withForms } from './forms.mjs';

/** @typedef {{ generate(request: any, signal?: AbortSignal): Promise<unknown>, model?: string | null }} Writer */

// An assisted facet a reply wrote empty, as when told to leave it out: dropped
// before the module's shapes check it, so it never refuses the card.
/** @param {string} facet @param {unknown} value */
const emptyAssisted = (facet, value) => facet === 'etymology' ? !value || typeof value !== 'object' || !String(/** @type {any} */ (value).text ?? '').trim() || !(/** @type {any} */ (value).origins?.length)
  : ['synonyms', 'antonyms'].includes(facet) ? Array.isArray(value) && !value.length : false;

/**
 * The model that writes a card and a `generate` for the domain's module
 * functions, which sends the references and reads the reply. `state` tells,
 * once it has run, which model wrote the card, which facets came from a
 * table, and which entry the core named.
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
    state.filled = formed.filled;
    state.entry = formed.entry;
    const facets = Object.fromEntries(Object.entries(/** @type {any} */ (formed.reply).facets ?? {}).filter(([facet, value]) => !emptyAssisted(facet, value)));
    return { ...formed.reply, facets };
  }
  return { generate, state };
}
