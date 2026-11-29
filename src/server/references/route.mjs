// @ts-check
// Which model writes a card (D385): the default when the lookups the card
// needs found something, the fallback when they found nothing or failed. Only
// the facets the module asks for count. Etymology and antonyms do not route.

const GRAMMAR = ['article', 'declension', 'conjugation', 'comparison'];

/** @typedef {'no-inflection-table' | 'no-synonym-list' | 'lookup-failed'} Reason */

/**
 * @param {readonly string[]} facets the facets the request asks for
 * @param {import('./index.mjs').SelectionReferences | null} references null for a sentence, which goes to the default
 * @returns {{ fallback: boolean, reasons: Reason[] }}
 */
export function route(facets, references) {
  if (!references) return { fallback: false, reasons: [] };
  /** @type {Reason[]} */
  const reasons = [];
  const { status, german, foreign } = references;
  // A lookup that failed counts as not found, whatever else came back.
  if (status.de === 'failed' || status.en === 'failed' || status.openthesaurus === 'failed') reasons.push('lookup-failed');
  // A selection with a German Wiktionary entry is German; otherwise foreign.
  if (german.entries) {
    if (german.inflected && !german.table && facets.some(facet => GRAMMAR.includes(facet))) reasons.push('no-inflection-table');
    if (!german.synonyms && facets.includes('synonyms')) reasons.push('no-synonym-list');
  } else if (!foreign.synonyms && facets.includes('synonyms')) reasons.push('no-synonym-list');
  return { fallback: reasons.length > 0, reasons };
}
