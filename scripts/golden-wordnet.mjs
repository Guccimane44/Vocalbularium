// @ts-check
// Checks English's golden references (tests/golden/english/references.json)
// against the local copy of Open English WordNet 2025, the English source the
// owner approved (v0.17.0 step 9). WordNet lists a word's irregular forms
// (mice, went, learnt, bigger) and no others: its morphology finds a regular
// form by stripping a suffix (cats, tried, hoped, nicer). So a reference form
// is confirmed when WordNet lists it for the word, or when stripping a suffix
// by WordNet's own rules gives the word. Forms WordNet does not describe are
// reported apart: more and most, a plural the same as the singular, and a
// noun's "uncountable" or "plural only". Every other form, and every form
// WordNet lists that no reference accepts, is a disagreement, which a dispute
// in references.json decides ({ "facet": "forms", "cell", "form", "decided" }).
// The copy is read from .data/sources/ (never committed); its hash is pinned.
// Usage: npm run golden:wordnet -- [words…] [--write] [--source <file>]
//   --write sets "checked" on each reference with no undecided disagreement.
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { parseArgs } from 'node:util';
import { moduleSet } from './golden-sets.mjs';

export const WORDNET = Object.freeze({
  file: '.data/sources/english-wordnet-2025.xml.gz',
  url: 'https://github.com/globalwordnet/english-wordnet/releases/download/2025-edition/english-wordnet-2025.xml.gz',
  bytes: 11363503,
  sha256: '9ca6d1dcb75f822fdd66617f7d9da48142ace38dd544d6ad5e2feca1674ad3fe',
  name: 'Open English WordNet 2025'
});

// An adverb is compared as its adjective is (faster, earlier), which WordNet's
// rules cover only for adjectives; a comparison it lists for one is taken for
// both (WordNet lists farther and further under the adverb far only).
const POS = /** @type {Record<string, readonly string[]>} */ ({ noun: ['n'], verb: ['v'], adjective: ['a', 's'], adverb: ['r', 'a'] });
const LISTED = /** @type {Record<string, readonly string[]>} */ ({ noun: ['n'], verb: ['v'], adjective: ['a', 's', 'r'], adverb: ['r', 'a', 's'] });
// WordNet's detachment rules (morphy): a suffix and what replaces it.
const RULES = /** @type {Record<string, readonly (readonly [string, string])[]>} */ ({
  n: [['s', ''], ['ses', 's'], ['xes', 'x'], ['zes', 'z'], ['ches', 'ch'], ['shes', 'sh'], ['men', 'man'], ['ies', 'y']],
  v: [['s', ''], ['ies', 'y'], ['es', 'e'], ['es', ''], ['ed', 'e'], ['ed', ''], ['ing', 'e'], ['ing', '']],
  a: [['er', ''], ['est', ''], ['er', 'e'], ['est', 'e']],
  s: [['er', ''], ['est', ''], ['er', 'e'], ['est', 'e']],
  r: []
});
const NOTES = new Set(['uncountable', 'plural only']);

/** @param {string} text */
const unescape = text => text.replace(/&(apos|quot|amp|lt|gt);/g, (_, name) => ({ apos: "'", quot: '"', amp: '&', lt: '<', gt: '>' })[/** @type {'apos'} */ (name)]);

/**
 * Every lemma's listed forms, by part of speech: "mouse|n" → [mice].
 * @param {string} file @returns {Promise<Map<string, Set<string>>>}
 */
export async function wordnetForms(file) {
  const hash = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (hash !== WORDNET.sha256) throw new Error(`${file} has sha256 ${hash}, not the pinned ${WORDNET.sha256}: download ${WORDNET.url} again.`);
  /** @type {Map<string, Set<string>>} */
  const forms = new Map();
  let lemma = '';
  for await (const line of createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })) {
    const entry = /<Lemma writtenForm="([^"]*)" partOfSpeech="(\w)"/.exec(line);
    if (entry) { lemma = `${unescape(entry[1])}|${entry[2]}`; if (!forms.has(lemma)) forms.set(lemma, new Set()); continue; }
    const form = /<Form writtenForm="([^"]*)"/.exec(line);
    if (form && lemma) forms.get(lemma)?.add(unescape(form[1]));
  }
  return forms;
}

/**
 * How WordNet describes one reference form of a word: listed, regular,
 * outside (forms WordNet does not describe) or unconfirmed. A phrasal verb's
 * form is read by its first word, the particles the same as the word's.
 * @param {Map<string, Set<string>>} wordnet @param {string} word @param {string} pos @param {string} form
 * @returns {'listed' | 'regular' | 'outside' | 'unconfirmed'}
 */
export function describe(wordnet, word, pos, form) {
  if (NOTES.has(form) || form === word || form === `more ${word}` || form === `most ${word}`) return 'outside';
  const [head, ...tail] = word.split(' ');
  const [formHead, ...formTail] = form.split(' ');
  if (tail.join(' ') !== formTail.join(' ')) return 'unconfirmed';
  for (const tag of LISTED[pos] ?? []) if (wordnet.get(`${head}|${tag}`)?.has(formHead) || wordnet.get(`${word}|${tag}`)?.has(form)) return 'listed';
  for (const tag of POS[pos] ?? []) {
    if (RULES[tag].some(([suffix, ending]) => formHead.endsWith(suffix) && formHead.slice(0, -suffix.length) + ending === head)) return 'regular';
  }
  return 'unconfirmed';
}

/**
 * A reference against WordNet: what each form is, the disagreements no dispute
 * decides, and the line "checked" records.
 * @param {Map<string, Set<string>>} wordnet @param {string} key @param {any} reference
 */
export function compare(wordnet, key, reference) {
  const word = key.split('#')[0];
  const known = (POS[reference.pos] ?? []).some(tag => wordnet.has(`${word}|${tag}`) || wordnet.has(`${word.split(' ')[0]}|${tag}`));
  /** @type {{ cell: string, form: string, note: string }[]} */
  const disagreements = [];
  if (!known) disagreements.push({ cell: '*', form: word, note: `WordNet has no ${reference.pos} ${word}` });
  const alternatives = Array.isArray(reference.forms) ? reference.forms : [];
  /** @type {Record<string, string[]>} */
  const kinds = { listed: [], regular: [], outside: [], unconfirmed: [] };
  const accepted = new Set();
  for (const alternative of alternatives) for (const [cell, forms] of Object.entries(alternative)) {
    if (cell === 'word') continue;
    for (const form of /** @type {string[]} */ (forms)) {
      accepted.add(form.split(' ')[0]);
      const kind = describe(wordnet, word, reference.pos, form);
      if (!kinds[kind].includes(form)) kinds[kind].push(form);
      if (kind === 'unconfirmed') disagreements.push({ cell, form, note: `${form} is neither a form WordNet lists for ${word} nor regular by its rules` });
    }
  }
  // A word with no Forms ("none") names no form, so WordNet's forms of it are not held against it.
  if (alternatives.length) {
    const listed = new Set((LISTED[reference.pos] ?? []).flatMap(tag => [...wordnet.get(`${word.split(' ')[0]}|${tag}`) ?? []]));
    for (const form of [...listed].sort()) if (!accepted.has(form)) disagreements.push({ cell: '*', form, note: `WordNet also lists ${form} for ${word}` });
  }
  const decided = /** @param {{ cell: string, form: string }} each */ each => (reference.disputes ?? []).some((/** @type {any} */ dispute) => dispute.facet === 'forms' && dispute.form === each.form && dispute.decided);
  const open = disagreements.filter(each => !decided(each));
  const parts = [
    kinds.listed.length && `lists ${kinds.listed.join(', ')}`,
    kinds.regular.length && `has ${kinds.regular.join(', ')} by its rules`,
    kinds.unconfirmed.length && `lacks ${kinds.unconfirmed.join(', ')}, kept by dispute`,
    kinds.outside.length && `does not describe ${kinds.outside.join(', ')}`
  ].filter(Boolean);
  const line = reference.forms === 'none'
    ? `${WORDNET.name} ${known ? 'has' : 'has no'} ${reference.pos} ${word} and does not say whether a word has forms; "none" rests on the draft`
    : `${WORDNET.name} ${parts.join('; ')}`;
  return { kinds, disagreements, open, line };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { write: { type: 'boolean', default: false }, source: { type: 'string', default: WORDNET.file } } });
  const file = 'tests/golden/english/references.json';
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const wordnet = await wordnetForms(/** @type {string} */ (values.source));
  const words = positionals.length ? positionals : Object.keys(raw.words);
  let open = 0;
  for (const key of words) {
    const reference = raw.words[key];
    if (!reference) { console.log(`${key}: no reference in ${file}.`); open++; continue; }
    const result = compare(wordnet, key, reference);
    for (const each of result.open) console.log(`${key} forms ${each.cell}: ${each.note}.`);
    open += result.open.length;
    if (values.write && !result.open.length) reference.checked = `${result.line} (npm run golden:wordnet, ${new Date().toISOString().slice(0, 10)})`;
  }
  if (values.write) {
    // Parsing the result again proves it still fits the plan before it is written.
    moduleSet('english', { items: JSON.parse(readFileSync('tests/golden/english/items.json', 'utf8')), references: raw });
    writeFileSync(file, JSON.stringify(raw, null, 2) + '\n');
  }
  console.log(`\n${words.length} references against ${WORDNET.name}: ${open} disagreements no dispute decides.`);
  process.exit(open ? 1 : 0);
}
