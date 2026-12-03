// @ts-check
// Checks Chinese's golden references (tests/golden/chinese/references.json)
// against a local copy of CC-CEDICT, the Chinese source the owner approved
// (v0.17.0 step 9, 2026-12-01). CC-CEDICT gives each word its readings as
// numbered pinyin, per character, in dictionary tones: yi1 qi3 for 一起,
// peng2 you5 for 朋友, yi1 dian3 r5 for 一點兒. A reference reading is
// confirmed when it is one of the word's readings in tone marks, or that
// reading with 一 and 不 in the tone said before the next syllable (yìqǐ,
// búduì), which the plan accepts beside the dictionary tone. A sentence is not
// a dictionary entry, so its reading rests on the draft. Every other reading,
// and every reading CC-CEDICT gives that no reference accepts (dōngxī beside
// dōngxi), is a disagreement, which a dispute in references.json decides
// ({ "facet": "pinyin", "cell": "pinyin", "form", "decided" }).
// The copy is read from .data/sources/ (never committed); the check records its
// sha256, which the Chinese lookup pins when it is built (step 9, Chinese 3b).
// Usage: npm run golden:cedict -- [words…] [--write] [--source <file>]
//   --write sets "checked" on each reference with no undecided disagreement.
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { parseArgs } from 'node:util';
import { moduleSet, reading } from './golden-sets.mjs';

const SOURCE = '.data/sources/cedict_1_0_ts_utf-8_mdbg.txt.gz';
const MARKS = /** @type {Record<string, readonly string[]>} */ ({
  a: ['ā', 'á', 'ǎ', 'à'], e: ['ē', 'é', 'ě', 'è'], i: ['ī', 'í', 'ǐ', 'ì'], o: ['ō', 'ó', 'ǒ', 'ò'], u: ['ū', 'ú', 'ǔ', 'ù'], ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ']
});

/**
 * One numbered syllable in tone marks: lu:4 is lǜ, er2 is ér, r5 is r. The mark
 * goes on a or e, on the o of ou, or else on the last vowel.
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
 * The readings a word may be given from one CC-CEDICT reading: the reading in
 * tone marks, and, when it holds 一 or 不, the same with their tone said before
 * the next syllable (一 yí before a fourth tone and yì before the others; 不 bú
 * before a fourth tone). Erhua's r5 joins the syllable before it.
 * @param {string} characters @param {string} numbered
 * @returns {{ dictionary: string, spoken: string | null }}
 */
export function readingsOf(characters, numbered) {
  const syllables = numbered.trim().split(/\s+/);
  const chars = [...characters];
  const tone = /** @param {string | undefined} each */ each => Number(/([1-5])$/.exec(each ?? '')?.[1] ?? 5);
  let changed = false;
  const spoken = syllables.map((syllable, at) => {
    if (chars.length !== syllables.length) return syllable;
    const next = tone(syllables[at + 1]);
    if (chars[at] === '一' && /^yi1$/i.test(syllable) && at + 1 < syllables.length && next !== 5) { changed = true; return next === 4 ? 'yi2' : 'yi4'; }
    if (chars[at] === '不' && /^bu4$/i.test(syllable) && next === 4) { changed = true; return 'bu2'; }
    return syllable;
  });
  const join = /** @param {string[]} list */ list => reading(list.map(marked).join(''));
  return { dictionary: join(syllables), spoken: changed ? join(spoken) : null };
}

/**
 * Every headword's readings, by its simplified and its traditional form:
 * 银行 → [yínháng, yínxíng]. A line is "傳統 传统 [chuan2 tong3] /…/".
 * @param {AsyncIterable<string> | Iterable<string>} lines
 * @returns {Promise<Map<string, { dictionary: string, spoken: string | null }[]>>}
 */
export async function cedictReadings(lines) {
  /** @type {Map<string, { dictionary: string, spoken: string | null }[]>} */
  const readings = new Map();
  for await (const line of lines) {
    const entry = /^(\S+) (\S+) \[([^\]]*)\]/.exec(line);
    if (!entry || line.startsWith('#')) continue;
    const [, traditional, simplified, numbered] = entry;
    for (const word of new Set([simplified, traditional])) {
      const found = readingsOf(word, numbered);
      const list = readings.get(word) ?? [];
      if (!list.some(each => each.dictionary === found.dictionary)) list.push(found);
      readings.set(word, list);
    }
  }
  return readings;
}

/**
 * A reference against CC-CEDICT: the readings it confirms, the disagreements
 * no dispute decides, and the line "checked" records.
 * @param {Map<string, { dictionary: string, spoken: string | null }[]>} cedict @param {string} key @param {any} reference
 */
export function compare(cedict, key, reference) {
  const word = key.split('#')[0];
  const accepted = (Array.isArray(reference.pinyin) ? reference.pinyin : []).flatMap((/** @type {any} */ alternative) => alternative.pinyin ?? []);
  if (reference.pos === 'sentence') {
    return { disagreements: [], open: [], line: `CC-CEDICT does not list sentences; ${accepted.join(', ')} rests on the draft` };
  }
  const found = cedict.get(word) ?? [];
  /** @type {{ form: string, note: string }[]} */
  const disagreements = [];
  if (!found.length) disagreements.push({ form: word, note: `CC-CEDICT has no ${word}` });
  /** @type {Record<'listed' | 'spoken' | 'unconfirmed', string[]>} */
  const kinds = { listed: [], spoken: [], unconfirmed: [] };
  for (const form of accepted) {
    const kind = found.some(each => each.dictionary === reading(form)) ? 'listed' : found.some(each => each.spoken === reading(form)) ? 'spoken' : 'unconfirmed';
    kinds[kind].push(form);
    if (kind === 'unconfirmed' && found.length) disagreements.push({ form, note: `${form} is not a reading CC-CEDICT gives ${word}` });
  }
  const mine = new Set(accepted.map(reading));
  for (const each of found) if (!mine.has(each.dictionary) && !(each.spoken && mine.has(each.spoken))) disagreements.push({ form: each.dictionary, note: `CC-CEDICT also reads ${word} ${each.dictionary}` });
  const decided = /** @param {{ form: string }} each */ each => (reference.disputes ?? []).some((/** @type {any} */ dispute) => dispute.facet === 'pinyin' && reading(String(dispute.form ?? '')) === reading(each.form) && dispute.decided);
  const open = disagreements.filter(each => !decided(each));
  const parts = [
    kinds.listed.length && `gives ${kinds.listed.join(', ')}`,
    kinds.spoken.length && `gives ${kinds.spoken.join(', ')} with 一 or 不 in the tone said`,
    kinds.unconfirmed.length && `lacks ${kinds.unconfirmed.join(', ')}, kept by dispute`
  ].filter(Boolean);
  return { disagreements, open, line: `CC-CEDICT ${parts.join('; ')}` };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { write: { type: 'boolean', default: false }, source: { type: 'string', default: SOURCE } } });
  const source = /** @type {string} */ (values.source);
  const file = 'tests/golden/chinese/references.json';
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const sha256 = createHash('sha256').update(readFileSync(source)).digest('hex');
  const cedict = await cedictReadings(createInterface({ input: createReadStream(source).pipe(createGunzip()), crlfDelay: Infinity }));
  const words = positionals.length ? positionals : Object.keys(raw.words);
  let open = 0;
  for (const key of words) {
    const reference = raw.words[key];
    if (!reference) { console.log(`${key}: no reference in ${file}.`); open++; continue; }
    const result = compare(cedict, key, reference);
    for (const each of result.open) console.log(`${key} pinyin: ${each.note}.`);
    open += result.open.length;
    if (values.write && !result.open.length) reference.checked = `${result.line} (npm run golden:cedict, ${new Date().toISOString().slice(0, 10)}, sha256 ${sha256.slice(0, 12)})`;
  }
  if (values.write) {
    // Parsing the result again proves it still fits the plan before it is written.
    moduleSet('chinese', { items: JSON.parse(readFileSync('tests/golden/chinese/items.json', 'utf8')), references: raw });
    writeFileSync(file, JSON.stringify(raw, null, 2) + '\n');
  }
  console.log(`\n${words.length} references against CC-CEDICT (sha256 ${sha256}): ${open} disagreements no dispute decides.`);
  process.exit(open ? 1 : 0);
}
