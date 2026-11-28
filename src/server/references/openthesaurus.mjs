// @ts-check
// A German selection's synonyms and antonyms from the local OpenThesaurus copy
// (v0.17.0 step 3b). Nothing leaves this computer. Every sense the selection
// has comes back, since OpenThesaurus gives no gloss and does not order senses
// by frequency: the model picks the one the card's Context means.

const MAX_SENSES = 30;

/** @typedef {{ word: string, level: string | null }} Term */
/** @typedef {{ id: number, words: Term[], antonyms: string[], categories: string[], broader: string[] }} Sense */
/** @typedef {{ status: 'found' | 'none' | 'failed', senses: Sense[], source: { url: string, exported: string | null }, reason?: string }} Result */
/** @typedef {{ query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }> }} Database */

/** "nah (räumlich)" → "nah", "sich freuen" → "freuen", "(die) See" → "See". @param {string} word */
export function bare(word) {
  return word.replace(/\([^)]*\)/g, ' ').replace(/^\s*sich\s+/, '').replace(/\s+/g, ' ').trim();
}

/**
 * Every sense the selection has, with its words, register levels, categories,
 * broader senses and the antonyms of the selection in it. "none" when the copy
 * has no such word or is not loaded; "failed" when the database cannot answer.
 * @param {string} selection @param {Database} database @returns {Promise<Result>}
 */
export async function lookUpOpenThesaurus(selection, database) {
  const source = { url: 'https://www.openthesaurus.de', exported: /** @type {string | null} */ (null) };
  try {
    const copy = (await database.query('SELECT exported FROM openthesaurus_copy WHERE id = 1')).rows[0];
    if (!copy) return { status: 'none', senses: [], source };
    source.exported = copy.exported;
    const word = selection.trim();
    // The word as written first; its lower case only when that finds nothing.
    let matched = (await database.query('SELECT id, sense_id FROM openthesaurus_terms WHERE word = $1 OR bare = $1 ORDER BY sense_id LIMIT $2', [word, MAX_SENSES * 4])).rows;
    if (!matched.length) matched = (await database.query('SELECT id, sense_id FROM openthesaurus_terms WHERE lower(bare) = lower($1) ORDER BY sense_id LIMIT $2', [word, MAX_SENSES * 4])).rows;
    if (!matched.length) return { status: 'none', senses: [], source };
    const senseIds = [...new Set(matched.map(row => Number(row.sense_id)))].slice(0, MAX_SENSES);
    const termIds = matched.map(row => Number(row.id));
    // One after another: a single connection answers one query at a time.
    const senses = await database.query('SELECT id, categories, broader FROM openthesaurus_senses WHERE id = ANY($1)', [senseIds]);
    const terms = await database.query('SELECT sense_id, word, level FROM openthesaurus_terms WHERE sense_id = ANY($1) ORDER BY id', [senseIds]);
    // An antonym link is read in both directions.
    const antonyms = await database.query(`SELECT matched.sense_id, other.word FROM openthesaurus_antonyms link
      JOIN openthesaurus_terms matched ON matched.id = CASE WHEN link.term_id = ANY($1) THEN link.term_id ELSE link.antonym_id END
      JOIN openthesaurus_terms other ON other.id = CASE WHEN link.term_id = ANY($1) THEN link.antonym_id ELSE link.term_id END
      WHERE link.term_id = ANY($1) OR link.antonym_id = ANY($1)`, [termIds]);
    const bySense = new Map(senses.rows.map(row => [Number(row.id), row]));
    return {
      status: 'found', source,
      senses: senseIds.filter(id => bySense.has(id)).map(id => ({
        id,
        words: terms.rows.filter(row => Number(row.sense_id) === id && bare(row.word) !== word).map(row => ({ word: row.word, level: row.level })),
        antonyms: [...new Set(antonyms.rows.filter(row => Number(row.sense_id) === id).map(row => row.word))],
        categories: JSON.parse(bySense.get(id).categories), broader: JSON.parse(bySense.get(id).broader)
      }))
    };
  } catch (error) {
    return { status: 'failed', senses: [], source, reason: error instanceof Error ? error.message : String(error) };
  }
}
