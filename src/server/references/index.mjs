// @ts-check
// A selection's references for generation (D385, v0.17.0 steps 4 and 9), per
// module: a German card reads the German and the English Wiktionary live and
// the OpenThesaurus copy locally; an English card reads the English Wiktionary
// live and the Open English WordNet copy locally; a Chinese card reads the
// CC-CEDICT copy locally, then the English Wiktionary live. All are looked up
// before the request and outside any transaction. Nothing is kept: the test-run cache is
// only for scripts, and the server never sets it.
import { lookUp } from './wiktionary.mjs';
import { lookUpOpenThesaurus } from './openthesaurus.mjs';
import { lookUpWordNet } from './wordnet.mjs';
import { lookUpCedict } from './cedict.mjs';
import { principalForms } from './forms.mjs';

/** The modules whose cards are written from references; the others are written as before. */
export const REFERENCE_MODULES = new Set(['german', 'english', 'chinese']);

const PARTS = /** @type {Record<string, string>} */ ({ Substantiv: 'noun', Verb: 'verb', Adjektiv: 'adjective' });
// The English Wiktionary's parts of speech that have forms on an English card.
const ENGLISH_INFLECTED = new Set(['Noun', 'Verb', 'Adjective', 'Adverb']);
const OPENTHESAURUS_URL = 'https://www.openthesaurus.de';

/** @typedef {import('./openthesaurus.mjs').Database} Database */
/** @typedef {'found' | 'none' | 'failed'} Status */
/**
 * @typedef {{
 *   word: string,
 *   request: { references: unknown[], thesaurus?: unknown[], wordnet?: unknown[], cedict?: unknown[] },
 *   tables: (Record<string, unknown[]> | null)[], headings: string[], sources: string[],
 *   credits: { synonyms: string[], antonyms: string[], pinyin?: string[] },
 *   status: Record<string, Status>,
 *   german?: { entries: boolean, inflected: boolean, table: boolean, synonyms: boolean },
 *   foreign?: { synonyms: boolean },
 *   english?: { inflects: boolean, forms: boolean, synonyms: boolean },
 *   chinese?: { han: boolean, reading: boolean },
 *   readings?: string[]
 * }} SelectionReferences
 * `credits` names the local copies a card's lists and readings came from, beside the Wiktionary pages in `sources`.
 * A German card has `german` and `foreign`, an English one `english`, a Chinese one `chinese`: what routing reads.
 * A Chinese card's `readings` are CC-CEDICT's distinct readings of the selection, as said, in tone marks.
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

// Han characters, and the marks inside a Chinese sentence that a word never holds.
const HAN = /\p{Script=Han}/u;
const CLAUSE = /[，、；：,;]/;
// A Chinese selection that CC-CEDICT does not list and is longer than this is read as a sentence.
const MAX_UNLISTED_WORD = 4;

/**
 * A Chinese capture as a dictionary names it: the brackets and the Chinese
 * punctuation around it dropped as well ("「经济」", "银行，").
 * @param {string} key
 */
const cleanedChinese = key => cleaned(key).replace(/^[「『《〈（【“‘]+/u, '').replace(/[」』》〉）】，、；：。！？”’]+$/u, '');

/** A Wiktionary entry as the request lists it, numbered. @param {import('./wiktionary.mjs').Entry} entry @param {number} index */
const listed = (entry, index) => ({
  entry: index + 1, source: `${entry.host}.wiktionary.org`, language: entry.language, heading: entry.heading,
  ...(principalForms(entry.inflection) ? { forms: principalForms(entry.inflection) } : {}),
  ...(entry.etymology ? { etymology: entry.etymology } : {}),
  ...(entry.synonyms?.length ? { synonyms: entry.synonyms } : {}), ...(entry.antonyms?.length ? { antonyms: entry.antonyms } : {})
});

/**
 * The references service generation is given. `database` reads the local
 * copies (OpenThesaurus, WordNet); without one, they find nothing.
 * `cache` keeps Wiktionary's answers for a test run (scripts only; the server never sets it).
 * @param {{ database?: Database | null, timeoutMs?: number, fetch?: typeof fetch, cache?: string }} [options]
 */
export function createReferences({ database = null, timeoutMs, fetch: fetchImpl, cache } = {}) {
  const wiktionaryOptions = { ...(timeoutMs ? { timeoutMs } : {}), ...(fetchImpl ? { fetch: fetchImpl } : {}), ...(cache ? { cache } : {}) };

  /** @param {string} word @returns {Promise<SelectionReferences>} */
  async function german(word) {
    const [wiktionary, direct] = await Promise.all([
      lookUp(word, wiktionaryOptions),
      database ? lookUpOpenThesaurus(word, database) : Promise.resolve(null)
    ]);
    // OpenThesaurus lists lemmas: an inflected form is looked up again as the lemma Wiktionary found.
    const lemma = wiktionary.de.lemma;
    const thesaurus = direct?.status === 'none' && lemma && lemma !== word && database ? await lookUpOpenThesaurus(lemma, database) : direct;
    const all = [...wiktionary.de.entries, ...wiktionary.en.entries];
    const senses = (thesaurus?.senses ?? []).map(sense => ({
      words: sense.words.map(term => term.level ? `${term.word} (${term.level})` : term.word),
      ...(sense.antonyms.length ? { antonyms: sense.antonyms } : {}), ...(sense.categories.length ? { categories: sense.categories } : {}), ...(sense.broader.length ? { broader: sense.broader } : {})
    }));
    const germanEntries = wiktionary.de.entries.filter(entry => entry.language === 'Deutsch');
    const others = all.filter(entry => entry.language !== 'Deutsch' && entry.language !== 'German');
    const openthesaurus = thesaurus?.status ?? 'none';
    return {
      word,
      request: { references: all.map(listed), ...(senses.length ? { thesaurus: senses } : {}) },
      tables: all.map(entry => entry.inflection && Object.keys(entry.inflection).length ? /** @type {Record<string, unknown[]>} */ (entry.inflection) : null),
      headings: all.map(entry => entry.heading),
      sources: [...new Set([...wiktionary.de.sources, ...wiktionary.en.sources].map(source => source.url))],
      credits: { synonyms: openthesaurus === 'found' ? [OPENTHESAURUS_URL] : [], antonyms: [] },
      status: { de: wiktionary.de.status, en: wiktionary.en.status, openthesaurus },
      german: {
        entries: germanEntries.length > 0,
        inflected: germanEntries.some(entry => entry.partOfSpeech in PARTS),
        table: germanEntries.some(entry => entry.partOfSpeech in PARTS && entry.inflection && Object.keys(entry.inflection).length),
        synonyms: Boolean(senses.some(sense => sense.words.length)) || germanEntries.some(entry => entry.synonyms?.length)
      },
      foreign: { synonyms: others.some(entry => entry.synonyms?.length) }
    };
  }

  /**
   * An English card's references: the English Wiktionary's English entries
   * (every language's when it has none, for a loanword it lists only under its
   * own), and WordNet's entries of the word or of its lemma, each with its
   * irregular forms and its senses.
   * @param {string} word @returns {Promise<SelectionReferences>}
   */
  async function english(word) {
    const [wiktionary, wordnet] = await Promise.all([
      lookUp(word, { ...wiktionaryOptions, hosts: ['en'] }),
      database ? lookUpWordNet(word, database) : Promise.resolve(null)
    ]);
    const own = wiktionary.en.entries.filter(entry => entry.language === 'English');
    const entries = own.length ? own : wiktionary.en.entries;
    const found = wordnet?.status === 'found' ? wordnet.entries : [];
    const lexicon = found.map(entry => ({
      lemma: entry.lemma, partOfSpeech: entry.partOfSpeech, ...(entry.forms.length ? { forms: entry.forms } : {}),
      senses: entry.senses.map(sense => ({
        gloss: sense.definition, ...(sense.example ? { example: sense.example } : {}),
        ...(sense.synonyms.length ? { synonyms: sense.synonyms } : {}),
        ...(sense.antonyms.length ? { antonyms: sense.antonyms } : sense.indirect?.length ? { antonyms: sense.indirect } : {}),
        ...(sense.broader.length ? { broader: sense.broader } : {})
      }))
    }));
    const credit = wordnet?.status === 'found' ? [wordnet.source.url] : [];
    return {
      word,
      request: { references: entries.map(listed), ...(lexicon.length ? { wordnet: lexicon } : {}) },
      tables: entries.map(() => null),
      headings: entries.map(entry => entry.heading),
      sources: [...new Set(wiktionary.en.sources.map(source => source.url))],
      credits: {
        synonyms: found.some(entry => entry.senses.some(sense => sense.synonyms.length)) ? credit : [],
        antonyms: found.some(entry => entry.senses.some(sense => sense.antonyms.length || sense.indirect?.length)) ? credit : []
      },
      status: { en: wiktionary.en.status, wordnet: wordnet?.status ?? 'none' },
      english: {
        // WordNet lists nouns, verbs, adjectives and adverbs only: an entry there is a word with forms.
        inflects: found.length > 0 || own.some(entry => ENGLISH_INFLECTED.has(entry.partOfSpeech)),
        forms: found.length > 0,
        synonyms: found.some(entry => entry.senses.some(sense => sense.synonyms.length)) || entries.some(entry => entry.synonyms?.length)
      }
    };
  }

  /**
   * A Chinese card's references: CC-CEDICT's entries for the selection, read
   * locally first, then the English Wiktionary's Chinese entries (every
   * language's when it has none, for a selection in another language), whose
   * etymologies and glyph origins the card's Etymology is written from. A
   * Chinese selection that CC-CEDICT does not list and is longer than a word
   * is read as a sentence: null, and nothing is asked of Wiktionary.
   * @param {string} word @returns {Promise<SelectionReferences | null>}
   */
  async function chinese(word) {
    const han = HAN.test(word);
    if (han && CLAUSE.test(word)) return null;
    const cedict = han && database ? await lookUpCedict(word, database) : null;
    const found = cedict?.status === 'found' ? cedict.entries : [];
    if (han && cedict?.status !== 'failed' && !found.length && [...word.replace(/\s/g, '')].length > MAX_UNLISTED_WORD) return null;
    const wiktionary = await lookUp(word, { ...wiktionaryOptions, hosts: ['en'] });
    const own = wiktionary.en.entries.filter(entry => entry.language === 'Chinese');
    const entries = own.length ? own : wiktionary.en.entries;
    const lexicon = found.map(entry => ({
      simplified: entry.simplified, traditional: entry.traditional, reading: entry.reading,
      ...(entry.said ? { said: entry.said } : {}), glosses: entry.definitions
    }));
    return {
      word,
      request: { references: entries.map(listed), ...(lexicon.length ? { cedict: lexicon } : {}) },
      tables: entries.map(() => null),
      headings: entries.map(entry => entry.heading),
      sources: [...new Set(wiktionary.en.sources.map(source => source.url))],
      credits: { synonyms: [], antonyms: [], pinyin: cedict && found.length ? [cedict.source.url] : [] },
      status: { en: wiktionary.en.status, cedict: cedict?.status ?? 'none' },
      chinese: { han, reading: found.length > 0 },
      readings: [...new Set(found.map(entry => entry.said ?? entry.reading))]
    };
  }

  return {
    /**
     * The references a card of `module` is written from, or null for a
     * sentence, for an empty selection, and for a module without references.
     * @param {string} mainKey @param {string} [module] @returns {Promise<SelectionReferences | null>}
     */
    async forSelection(mainKey, module = 'german') {
      if (!REFERENCE_MODULES.has(module) || isSentence(mainKey)) return null;
      // An article or "sich" before a German word, and "to" before a single English verb, are not looked up.
      const word = module === 'english' ? cleaned(mainKey).replace(/^to\s+(?=\S+$)/i, '') : cleaned(mainKey).replace(/^(der|die|das|sich)\s+/i, '');
      if (module === 'chinese') {
        const key = cleanedChinese(mainKey);
        return key ? chinese(key) : null;
      }
      if (!word) return null;
      return module === 'english' ? english(word) : german(word);
    }
  };
}
