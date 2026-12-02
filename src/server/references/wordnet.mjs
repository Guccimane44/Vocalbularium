// @ts-check
// An English selection's senses, synonyms, antonyms and irregular forms from
// the local copy of Open English WordNet (v0.17.0 step 9). Nothing leaves this
// computer. Every entry the selection has comes back, each with its senses in
// WordNet's order (the commonest first) and a gloss for each, so the model can
// pick the sense the card's Context means. An inflected form (mice, went,
// running) is read as its lemma by WordNet's own morphology.
import { readFileSync } from 'node:fs';

/** The pinned file: its edition, URL, size and SHA-256. */
export const WORDNET = Object.freeze(JSON.parse(readFileSync(new URL('./wordnet.json', import.meta.url), 'utf8')));
const WORDNET_URL = 'https://en-word.net';

const MAX_SENSES = 30;
const PARTS = /** @type {Record<string, string>} */ ({ n: 'noun', v: 'verb', a: 'adjective', s: 'adjective', r: 'adverb' });

/**
 * WordNet's detachment rules (morphy), by part of speech: a suffix and what
 * replaces it. A regular form is found by stripping a suffix (cats, tried,
 * hoped, nicer); an irregular one is listed with its entry.
 */
export const RULES = /** @type {Record<string, readonly (readonly [string, string])[]>} */ (Object.freeze({
  n: [['s', ''], ['ses', 's'], ['xes', 'x'], ['zes', 'z'], ['ches', 'ch'], ['shes', 'sh'], ['men', 'man'], ['ies', 'y']],
  v: [['s', ''], ['ies', 'y'], ['es', 'e'], ['es', ''], ['ed', 'e'], ['ed', ''], ['ing', 'e'], ['ing', '']],
  a: [['er', ''], ['est', ''], ['er', 'e'], ['est', 'e']],
  s: [['er', ''], ['est', ''], ['er', 'e'], ['est', 'e']],
  r: []
}));

/**
 * The lemmas a regular form could come from, with their part of speech:
 * "hoped" → hope|v and hop|v, both kept when both are words, as morphy keeps
 * them. A form with a doubled consonant (running, bigger) is listed with its
 * entry instead. A phrasal verb is read by its first
 * word, the rest kept ("looked up" → look up|v).
 * @param {string} word @returns {{ lemma: string, pos: string }[]}
 */
export function candidates(word) {
  const [head, ...tail] = word.split(' ');
  const rest = tail.length ? ` ${tail.join(' ')}` : '';
  /** @type {{ lemma: string, pos: string }[]} */
  const found = [];
  for (const [pos, rules] of Object.entries(RULES)) for (const [suffix, ending] of rules) {
    if (head.length > suffix.length && head.endsWith(suffix)) found.push({ lemma: head.slice(0, -suffix.length) + ending + rest, pos });
  }
  return found;
}

/** @typedef {{ synset: string, definition: string, example?: string, synonyms: string[], antonyms: string[], indirect?: string[], broader: string[] }} Sense */
/** @typedef {{ lemma: string, partOfSpeech: string, forms: string[], senses: Sense[] }} Entry */
/** @typedef {{ status: 'found' | 'none' | 'failed', entries: Entry[], lemma?: string, source: { url: string, edition: string | null }, reason?: string }} Result */
/** @typedef {import('./openthesaurus.mjs').Database} Database */

/**
 * Every entry the selection has, as written or as the lemma of an inflected
 * form, with its irregular forms and its senses: a gloss, the other words of
 * the synset, the antonyms and the broader synsets' first words. "none" when
 * the copy has no such word or is not loaded; "failed" when the database cannot answer.
 * @param {string} selection @param {Database} database @returns {Promise<Result>}
 */
export async function lookUpWordNet(selection, database) {
  const source = { url: WORDNET_URL, edition: /** @type {string | null} */ (null) };
  try {
    const copy = (await database.query('SELECT edition FROM wordnet_copy WHERE id = 1')).rows[0];
    if (!copy) return { status: 'none', entries: [], source };
    source.edition = copy.edition;
    const word = selection.trim().replace(/\s+/g, ' ');
    const lower = word.toLowerCase();
    // The word as written, then lower-cased, then the lemmas of an inflected form: listed irregular forms first, then WordNet's rules.
    const written = (await database.query('SELECT DISTINCT lemma, pos FROM wordnet_senses WHERE lemma = $1 OR key = $2', [word, lower])).rows;
    // "March" reads the month first, then march and MArch; "Bank" finds bank.
    const closeness = /** @param {{ lemma: string }} row */ row => row.lemma === word ? 0 : row.lemma === lower ? 1 : 2;
    const exact = written.sort((one, other) => closeness(one) - closeness(other));
    const irregular = (await database.query('SELECT lemma, pos FROM wordnet_forms WHERE form = $1 OR form = $2', [word, lower])).rows;
    // A phrasal verb's irregular first word ("gave up" → give up), kept only if WordNet has the phrase.
    const [head, ...tail] = lower.split(' ');
    const phrasal = tail.length ? (await database.query('SELECT lemma, pos FROM wordnet_forms WHERE form = $1', [head])).rows.map(row => ({ lemma: `${row.lemma} ${tail.join(' ')}`, pos: row.pos })) : [];
    const guesses = [...phrasal, ...candidates(lower)];
    const regular = guesses.length ? (await database.query('SELECT DISTINCT lemma, pos FROM wordnet_senses WHERE lemma = ANY($1)', [[...new Set(guesses.map(each => each.lemma))]])).rows
      .map(row => ({ ...row, order: guesses.findIndex(each => each.lemma === row.lemma && (each.pos === row.pos || (each.pos === 'a' && row.pos === 's') || (each.pos === 's' && row.pos === 'a'))) }))
      .filter(row => row.order >= 0).sort((one, other) => one.order - other.order) : [];
    /** @type {Map<string, { lemma: string, pos: string }>} */
    const keys = new Map();
    for (const row of [...exact, ...irregular, ...regular]) if (!keys.has(`${row.lemma}|${row.pos}`)) keys.set(`${row.lemma}|${row.pos}`, { lemma: row.lemma, pos: row.pos });
    if (!keys.size) return { status: 'none', entries: [], source };
    const lemmas = [...new Set([...keys.values()].map(each => each.lemma))];
    // One after another: a single connection answers one query at a time.
    const senses = (await database.query(`SELECT sense.lemma, sense.pos, sense.rank, sense.antonyms, sense.indirect, synset.id, synset.definition, synset.example, synset.words, synset.broader
      FROM wordnet_senses sense JOIN wordnet_synsets synset ON synset.id = sense.synset_id WHERE sense.lemma = ANY($1) ORDER BY sense.rank`, [lemmas])).rows;
    const forms = (await database.query('SELECT form, lemma, pos FROM wordnet_forms WHERE lemma = ANY($1) ORDER BY form', [lemmas])).rows;
    let left = MAX_SENSES;
    const entries = [...keys.values()].map(({ lemma, pos }) => {
      const own = senses.filter(row => row.lemma === lemma && row.pos === pos).slice(0, Math.max(left, 0));
      left -= own.length;
      return {
        lemma, partOfSpeech: PARTS[pos] ?? pos,
        forms: forms.filter(row => row.lemma === lemma && row.pos === pos).map(row => row.form),
        senses: own.map(row => {
          const indirect = JSON.parse(row.indirect);
          return {
            synset: row.id, definition: row.definition, ...(row.example ? { example: row.example } : {}),
            synonyms: JSON.parse(row.words).filter((/** @type {string} */ each) => each !== lemma),
            antonyms: JSON.parse(row.antonyms), ...(indirect.length ? { indirect } : {}), broader: JSON.parse(row.broader)
          };
        })
      };
    }).filter(entry => entry.senses.length);
    if (!entries.length) return { status: 'none', entries: [], source };
    const lemma = entries[0].lemma;
    return { status: 'found', entries, ...(lemma.toLowerCase() !== lower ? { lemma } : {}), source };
  } catch (error) {
    return { status: 'failed', entries: [], source, reason: error instanceof Error ? error.message : String(error) };
  }
}
