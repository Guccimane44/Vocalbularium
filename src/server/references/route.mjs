// @ts-check
// Which model writes a card (D385): the default when the lookups the card
// needs found something, the fallback when they found nothing or failed. Only
// the facets the module asks for count. Etymology and antonyms do not route.

const GRAMMAR = ['article', 'declension', 'conjugation', 'comparison'];

/** @typedef {'no-inflection-table' | 'no-forms' | 'no-synonym-list' | 'no-reading' | 'lookup-failed'} Reason */

/**
 * @param {readonly string[]} facets the facets the request asks for
 * @param {import('./index.mjs').SelectionReferences | null} references null for a sentence, which goes to the default
 * @returns {{ fallback: boolean, reasons: Reason[] }}
 */
export function route(facets, references) {
  if (!references) return { fallback: false, reasons: [] };
  /** @type {Reason[]} */
  const reasons = [];
  const { status, german, foreign, english, chinese } = references;
  // A lookup that failed counts as not found, whatever else came back.
  if (Object.values(status).includes('failed')) reasons.push('lookup-failed');
  if (chinese) {
    // A word in Chinese characters that CC-CEDICT does not list has no reading to take its Pinyin from.
    if (chinese.han && !chinese.reading && facets.includes('pinyin')) reasons.push('no-reading');
  } else if (english) {
    // An English word that has forms (WordNet or the English Wiktionary names it a noun, verb, adjective or adverb) needs WordNet's entry for them.
    if (english.inflects && !english.forms && facets.includes('forms')) reasons.push('no-forms');
    if (!english.synonyms && facets.includes('synonyms')) reasons.push('no-synonym-list');
  } else if (german?.entries) {
    // A selection with a German Wiktionary entry is German; otherwise foreign.
    if (german.inflected && !german.table && facets.some(facet => GRAMMAR.includes(facet))) reasons.push('no-inflection-table');
    if (!german.synonyms && facets.includes('synonyms')) reasons.push('no-synonym-list');
  } else if (!foreign?.synonyms && facets.includes('synonyms')) reasons.push('no-synonym-list');
  return { fallback: reasons.length > 0, reasons };
}
