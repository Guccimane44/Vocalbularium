// @ts-check
// A selection's references for generation (D385, v0.17.0 step 4): the German
// and English Wiktionary looked up live and the OpenThesaurus copy read locally,
// both before the request and outside any transaction. Nothing is kept: the
// test-run cache is only for scripts, and the server never sets it.
import { lookUp } from './wiktionary.mjs';
import { lookUpOpenThesaurus } from './openthesaurus.mjs';
import { principalForms } from './forms.mjs';

const PARTS = /** @type {Record<string, string>} */ ({ Substantiv: 'noun', Verb: 'verb', Adjektiv: 'adjective' });

/** @typedef {import('./openthesaurus.mjs').Database} Database */
/** @typedef {'found' | 'none' | 'failed'} Status */
/**
 * @typedef {{
 *   word: string,
 *   request: { references: unknown[], thesaurus?: unknown[] },
 *   tables: (Record<string, unknown[]> | null)[], headings: string[], sources: string[],
 *   status: { de: Status, en: Status, openthesaurus: Status },
 *   german: { entries: boolean, inflected: boolean, table: boolean, synonyms: boolean },
 *   foreign: { synonyms: boolean }
 * }} SelectionReferences
 */

/**
 * A selection as a dictionary names it: the punctuation, quotes, hashtag or
 * emoji a capture brings around a word dropped ("Ufer," "#Fernweh" "ocean 🌊"
 * «liberté»). A period stays, for an abbreviation such as "z.B.".
 * @param {string} key
 */
export const cleaned = key => key.trim().replace(/^[\s#@"'«»‹›“”„‘’‚(\[{\p{S}\p{Extended_Pictographic}]+/u, '').replace(/[\s,;:!?…"'«»‹›“”„‘’)\]}\p{S}\p{Extended_Pictographic}]+$/u, '');

/** Whether a main key is a sentence, which makes no lookup: more than four words, or ending as one. @param {string} key */
export const isSentence = key => key.trim().split(/\s+/).length > 4 || /[.!?。！？]$/.test(key.trim());

/**
 * The references service generation is given. `database` reads the
 * OpenThesaurus copy; without one, OpenThesaurus finds nothing.
 * `cache` keeps Wiktionary's answers for a test run (scripts only; the server never sets it).
 * @param {{ database?: Database | null, timeoutMs?: number, fetch?: typeof fetch, cache?: string }} [options]
 */
export function createReferences({ database = null, timeoutMs, fetch: fetchImpl, cache } = {}) {
  return {
    /** @param {string} mainKey @returns {Promise<SelectionReferences | null>} */
    async forSelection(mainKey) {
      if (isSentence(mainKey)) return null;
      const word = cleaned(mainKey).replace(/^(der|die|das|sich)\s+/i, '');
      if (!word) return null;
      const [wiktionary, direct] = await Promise.all([
        lookUp(word, { ...(timeoutMs ? { timeoutMs } : {}), ...(fetchImpl ? { fetch: fetchImpl } : {}), ...(cache ? { cache } : {}) }),
        database ? lookUpOpenThesaurus(word, database) : Promise.resolve(null)
      ]);
      // OpenThesaurus lists lemmas: an inflected form is looked up again as the lemma Wiktionary found.
      const lemma = wiktionary.de.lemma;
      const thesaurus = direct?.status === 'none' && lemma && lemma !== word && database ? await lookUpOpenThesaurus(lemma, database) : direct;
      const all = [...wiktionary.de.entries, ...wiktionary.en.entries];
      const references = all.map((entry, index) => ({
        entry: index + 1, source: `${entry.host}.wiktionary.org`, language: entry.language, heading: entry.heading,
        ...(principalForms(entry.inflection) ? { forms: principalForms(entry.inflection) } : {}),
        ...(entry.etymology ? { etymology: entry.etymology } : {}),
        ...(entry.synonyms?.length ? { synonyms: entry.synonyms } : {}), ...(entry.antonyms?.length ? { antonyms: entry.antonyms } : {})
      }));
      const senses = (thesaurus?.senses ?? []).map(sense => ({
        words: sense.words.map(term => term.level ? `${term.word} (${term.level})` : term.word),
        ...(sense.antonyms.length ? { antonyms: sense.antonyms } : {}), ...(sense.categories.length ? { categories: sense.categories } : {}), ...(sense.broader.length ? { broader: sense.broader } : {})
      }));
      const german = wiktionary.de.entries.filter(entry => entry.language === 'Deutsch');
      const others = all.filter(entry => entry.language !== 'Deutsch' && entry.language !== 'German');
      return {
        word,
        request: { references, ...(senses.length ? { thesaurus: senses } : {}) },
        tables: all.map(entry => entry.inflection && Object.keys(entry.inflection).length ? /** @type {Record<string, unknown[]>} */ (entry.inflection) : null),
        headings: all.map(entry => entry.heading),
        sources: [...new Set([...wiktionary.de.sources, ...wiktionary.en.sources].map(source => source.url))],
        status: { de: wiktionary.de.status, en: wiktionary.en.status, openthesaurus: thesaurus?.status ?? 'none' },
        german: {
          entries: german.length > 0,
          inflected: german.some(entry => entry.partOfSpeech in PARTS),
          table: german.some(entry => entry.partOfSpeech in PARTS && entry.inflection && Object.keys(entry.inflection).length),
          synonyms: Boolean(senses.some(sense => sense.words.length)) || german.some(entry => entry.synonyms?.length)
        },
        foreign: { synonyms: others.some(entry => entry.synonyms?.length) }
      };
    }
  };
}
