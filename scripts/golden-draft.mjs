// @ts-check
// Drafts German reference answers from de.wiktionary: the word's page and its
// Flexion page at their current revision, with the inflection templates
// expanded by Wiktionary itself (action=expandtemplates), so no local engine
// produces the forms the failure points measure. Writes each word not yet in
// references.json as a draft ("checked": null), never touching a stored one,
// fills a knowledge item's missing DWDS frequency class, and prints what needs
// a decision. --diff compares stored references with Wiktionary today.
// --check compares their key cells with DWDS's grammar line, prints each
// disagreement no dispute decides, and fails if one remains; it writes nothing.
// No script fetches dwds.de (its terms need permission for automated queries,
// v0.17.0 step 3b), so --check reads entry pages a person saved from the
// browser into --pages <dir> as <lemma>.html, and lists the links of the rest.
// Usage: npm run golden:draft -- german [words…] [--diff | --check --pages <dir>] [--folder <dir>]
//   With no words: every word an item names that has no reference yet
//   (with --diff or --check, every stored reference).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { moduleSet } from './golden-sets.mjs';
import { decides, disagreements, grammarLines } from './golden-dwds.mjs';
import { inflectionReader } from '../src/server/references/inflection.mjs';

const WIKTIONARY = 'https://de.wiktionary.org/w/api.php';
const DWDS = 'https://www.dwds.de/';
const HEADERS = { 'user-agent': 'vocabularium-golden-draft/1.0 (reference drafting script)' };

const pause = (/** @type {number} */ ms) => new Promise(resolve => setTimeout(resolve, ms));

/** A request that waits and tries again while the server answers 429. @param {string} url @param {RequestInit} init @returns {Promise<Response>} */
async function request(url, init = {}, attempt = 1) {
  const response = await fetch(url, { ...init, headers: HEADERS });
  if (response.status === 429 && attempt < 5) {
    await pause(1000 * (Number(response.headers.get('retry-after')) || 5 * attempt));
    return request(url, init, attempt + 1);
  }
  return response;
}

/** @param {Record<string, string>} params */
async function wiktionary(params) {
  const response = await request(WIKTIONARY, { method: 'POST', body: new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params }) });
  if (!response.ok) throw new Error(`de.wiktionary answered ${response.status}`);
  return response.json();
}

/** @param {string} title @returns {Promise<{ title: string, revision: number, text: string } | null>} */
async function page(title) {
  const { query } = await wiktionary({ action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', titles: title });
  const found = query.pages[0];
  return found?.revisions ? { title: found.title, revision: found.revisions[0].revid, text: found.revisions[0].slots.main.content } : null;
}

/** @param {string} call @param {string} title @returns {Promise<string>} */
async function expand(call, title) {
  return (await wiktionary({ action: 'expandtemplates', prop: 'wikitext', text: call, title })).expandtemplates.wikitext;
}

/** The DWDS entry page a person opens to check a lemma. @param {string} lemma */
const dwdsLink = lemma => `${DWDS}wb/${encodeURIComponent(lemma)}`;

const { draft } = inflectionReader({ page, expand });

/** @param {unknown} a @param {unknown} b @param {string} path @returns {string[]} */
function differences(a, b, path) {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(key => differences(/** @type {any} */ (a)[key], /** @type {any} */ (b)[key], `${path} ${key}`));
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.some(each => typeof each === 'object')) return a.flatMap((each, index) => differences(each, b[index], `${path} #${index + 1}`));
  return [`${path.trim()}: stored ${JSON.stringify(a) ?? 'nothing'}, Wiktionary today ${JSON.stringify(b) ?? 'nothing'}`];
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { diff: { type: 'boolean', default: false }, check: { type: 'boolean', default: false }, pages: { type: 'string' }, folder: { type: 'string' } } });
const [module, ...asked] = positionals;
if (module !== 'german') throw new Error('golden:draft knows German\'s sources only: npm run golden:draft -- german [words…] [--diff | --check --pages <dir>] [--folder <dir>]');
const folder = values.folder ?? 'tests/golden/german';
const files = { items: `${folder}/items.json`, references: `${folder}/references.json` };
const raw = { items: JSON.parse(readFileSync(files.items, 'utf8')), references: JSON.parse(readFileSync(files.references, 'utf8')) };
const set = moduleSet(module, raw);
const named = [...new Set(set.items.flatMap(item => item.word ? [item.word] : item.candidates))];
const words = asked.length ? asked : values.diff || values.check ? Object.keys(raw.references.words) : named.filter(word => !(word in raw.references.words));
const decisions = /** @type {string[]} */ ([]);

if (values.check) {
  if (!values.pages) throw new Error('--check reads DWDS entry pages saved by hand: --pages <dir> with <lemma>.html for each word.');
  let undecided = 0;
  let decided = 0;
  const unsaved = /** @type {string[]} */ ([]);
  for (const word of words) {
    const stored = raw.references.words[word];
    if (!stored) { console.log(`${word}: no stored reference.`); undecided++; continue; }
    const lemma = word.split('#')[0];
    const saved = `${values.pages}/${lemma}.html`;
    if (!existsSync(saved)) { unsaved.push(`${word}: ${dwdsLink(lemma)}`); continue; }
    for (const disagreement of disagreements(word, stored, grammarLines(readFileSync(saved, 'utf8')))) {
      if ((stored.disputes ?? []).some((/** @type {{ facet: string, cell: string }} */ dispute) => decides(dispute, disagreement))) { decided++; continue; }
      console.log(`${word} ${disagreement.facet} ${disagreement.cell}: ${disagreement.note}`);
      undecided++;
    }
  }
  if (unsaved.length) console.log(`\nNo saved page, so not compared; save each from the browser as <lemma>.html:\n${unsaved.join('\n')}`);
  console.log(`\n${words.length - unsaved.length} references against DWDS: ${undecided} disagreements no dispute decides, ${decided} decided by disputes, ${unsaved.length} not compared. Prepositions are not compared.`);
  process.exit(undecided ? 1 : 0);
}

if (values.diff) {
  for (const word of words.filter(each => each in raw.references.words)) {
    const today = await draft(word);
    decisions.push(...today.decisions);
    const stored = raw.references.words[word];
    const facets = Object.keys({ ...today.entry ?? {}, ...stored }).filter(key => !['source', 'checked', 'disputes'].includes(key));
    const changed = facets.flatMap(facet => differences(stored[facet], today.entry?.[facet], `${word} ${facet}`));
    console.log(changed.length ? changed.join('\n') : `${word}: as Wiktionary today (revision ${today.entry?.source.revision ?? '?'}).`);
  }
} else {
  for (const word of words) {
    if (word in raw.references.words) { console.log(`${word}: already in ${files.references}; left as it is (--diff compares it).`); continue; }
    const { entry, decisions: own } = await draft(word);
    decisions.push(...own);
    if (entry) { raw.references.words[word] = entry; console.log(`${word}: drafted from ${entry.source.page} revision ${entry.source.revision}.`); }
  }
  const lemmas = new Set(words.map(word => word.split('#')[0]));
  // A knowledge item's frequency class is read from DWDS by a person, not fetched.
  const unfilled = raw.items.items.filter((/** @type {any} */ each) => each.part === 'knowledge' && each.frequency === undefined && (!asked.length || lemmas.has(each.word.split('#')[0])));
  // Parsing the result again proves the draft fits the plan before it is written.
  moduleSet(module, raw);
  writeFileSync(files.references, JSON.stringify(raw.references, null, 2) + '\n');
  for (const item of unfilled) decisions.push(`${item.word}: no frequency class; read it on ${dwdsLink(item.word.split('#')[0])} and write it into ${files.items}.`);
}
console.log(decisions.length ? `\nDecisions needed:\n${decisions.map(each => `- ${each}`).join('\n')}` : '\nNo decisions needed.');
