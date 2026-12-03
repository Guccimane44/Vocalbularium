// @ts-check
// A Chinese selection's readings and English glosses from the local copy of
// CC-CEDICT (v0.17.0 step 9). Nothing leaves this computer. Every entry the
// selection has comes back in the export's order, by its simplified or its
// traditional form, each reading in tone marks as well as CC-CEDICT's numbered
// pinyin, so the model can pick the reading the card's Context means
// (銀行 yínháng beside 行 xíng and háng).
import { readFileSync } from 'node:fs';

/** The pinned file: its URL, the day it was downloaded, and its SHA-256. */
export const CEDICT = Object.freeze(JSON.parse(readFileSync(new URL('./cedict.json', import.meta.url), 'utf8')));
const CEDICT_URL = 'https://cc-cedict.org/wiki/';

const MAX_ENTRIES = 20;
const MARKS = /** @type {Record<string, readonly string[]>} */ ({
  a: ['ā', 'á', 'ǎ', 'à'], e: ['ē', 'é', 'ě', 'è'], i: ['ī', 'í', 'ǐ', 'ì'], o: ['ō', 'ó', 'ǒ', 'ò'], u: ['ū', 'ú', 'ǔ', 'ù'], ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ']
});

/**
 * One numbered syllable in tone marks: lu:4 is lǜ, er2 is ér, r5 is r. The mark
 * goes on a or e, on the o of ou, or else on the last vowel. Anything that is
 * not a numbered syllable (a Latin letter, a comma) stays as it is.
 * @param {string} syllable
 */
export function marked(syllable) {
  const match = /^([a-zü:]+)([1-5])$/i.exec(syllable.replace(/u:|v/gi, 'ü'));
  if (!match) return syllable;
  const [, letters, tone] = match;
  if (tone === '5') return letters;
  const lower = letters.toLowerCase();
  const at = /[ae]/.test(lower) ? lower.search(/[ae]/) : lower.includes('ou') ? lower.indexOf('o') : Math.max(...['a', 'e', 'i', 'o', 'u', 'ü'].map(vowel => lower.lastIndexOf(vowel)));
  if (at < 0) return letters;
  const vowel = lower[at];
  const mark = MARKS[vowel][Number(tone) - 1];
  return letters.slice(0, at) + (letters[at] === vowel ? mark : mark.toUpperCase()) + letters.slice(at + 1);
}

/**
 * A reading in tone marks as Hanyu Pinyin writes one word: its syllables run
 * together, an apostrophe before a syllable that starts with a, o or e
 * ("yín háng" → "yínháng", "hé àn" → "hé'àn").
 * @param {string} reading
 */
export const joinedReading = reading => reading.split(' ').map((syllable, at) => at > 0 && /^[aoeāáǎàōóǒòēéěè]/i.test(syllable) ? `'${syllable}` : syllable).join('');

/**
 * The syllables with 一 and 不 in the tone said before the next syllable (一 yi2
 * before a fourth tone and yi4 before the others; 不 bu2 before a fourth
 * tone), or null when neither changes. Only a word whose characters and
 * syllables pair one to one is read; a third tone's change is never written.
 * @param {string} characters @param {string[]} syllables @returns {string[] | null}
 */
export function said(characters, syllables) {
  const chars = [...characters];
  if (chars.length !== syllables.length) return null;
  const tone = /** @param {string | undefined} each */ each => Number(/([1-5])$/.exec(each ?? '')?.[1] ?? 5);
  let changed = false;
  const spoken = syllables.map((syllable, at) => {
    const next = tone(syllables[at + 1]);
    if (chars[at] === '一' && /^yi1$/i.test(syllable) && at + 1 < syllables.length && next !== 5) { changed = true; return next === 4 ? 'yi2' : 'yi4'; }
    if (chars[at] === '不' && /^bu4$/i.test(syllable) && next === 4) { changed = true; return 'bu2'; }
    return syllable;
  });
  return changed ? spoken : null;
}

/**
 * One line of the export, or null for a comment or a line that is not an
 * entry: "銀行 银行 [yin2 hang2] /bank/CL:家[jia1],個|个[ge4]/".
 * @param {string} line
 * @returns {{ traditional: string, simplified: string, pinyin: string, definitions: string[] } | null}
 */
export function entryOf(line) {
  if (line.startsWith('#')) return null;
  const match = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/.exec(line);
  if (!match) return null;
  const [, traditional, simplified, pinyin, glosses] = match;
  return { traditional, simplified, pinyin: pinyin.trim().replace(/\s+/g, ' '), definitions: glosses.split('/').filter(Boolean) };
}

/** @typedef {{ traditional: string, simplified: string, pinyin: string, reading: string, said?: string, definitions: string[] }} Entry */
/** @typedef {{ status: 'found' | 'none' | 'failed', entries: Entry[], source: { url: string, exported: string | null }, reason?: string }} Result */
/** @typedef {import('./openthesaurus.mjs').Database} Database */

/**
 * Every entry the selection has, by its simplified or traditional form, in
 * the export's order: the numbered reading, the same in tone marks with a
 * space between syllables, the reading said when 一 or 不 changes tone, and
 * the English glosses. "none" when the copy has no such headword or is not
 * loaded; "failed" when the database cannot answer.
 * @param {string} selection @param {Database} database @returns {Promise<Result>}
 */
export async function lookUpCedict(selection, database) {
  const source = { url: CEDICT_URL, exported: /** @type {string | null} */ (null) };
  try {
    const copy = (await database.query('SELECT exported FROM cedict_copy WHERE id = 1')).rows[0];
    if (!copy) return { status: 'none', entries: [], source };
    source.exported = copy.exported;
    // A capture's spaces and full-width spaces are not part of a headword.
    const word = selection.replace(/[\s　]+/g, '');
    if (!word) return { status: 'none', entries: [], source };
    const rows = (await database.query('SELECT traditional, simplified, pinyin, definitions FROM cedict_entries WHERE simplified = $1 OR traditional = $1 ORDER BY id LIMIT $2', [word, MAX_ENTRIES])).rows;
    if (!rows.length) return { status: 'none', entries: [], source };
    const entries = rows.map(row => {
      const syllables = row.pinyin.split(' ');
      const spoken = said(word, syllables);
      return {
        traditional: row.traditional, simplified: row.simplified, pinyin: row.pinyin,
        reading: syllables.map(marked).join(' '),
        ...(spoken ? { said: spoken.map(marked).join(' ') } : {}),
        definitions: JSON.parse(row.definitions)
      };
    });
    return { status: 'found', entries, source };
  } catch (error) {
    return { status: 'failed', entries: [], source, reason: error instanceof Error ? error.message : String(error) };
  }
}
