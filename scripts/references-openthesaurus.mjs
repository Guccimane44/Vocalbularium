// @ts-check
// Loads the pinned OpenThesaurus dump into PostgreSQL for the synonym and
// antonym lookup (v0.17.0 step 3b). The dump is checked against the SHA-256 in
// src/server/references/openthesaurus.json and refused if it differs; updating
// the copy is a PR that changes that file. Only visible senses and German terms
// are kept. The data is CC BY-SA 4.0: see openthesaurus-LICENSE.md beside it.
// Usage: npm run references:openthesaurus [-- --file <the dump's .tar.bz2>]
//   Without --file the pinned dump is downloaded from openthesaurus.de.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { bare } from '../src/server/references/openthesaurus.mjs';

const PINNED = JSON.parse(readFileSync(new URL('../src/server/references/openthesaurus.json', import.meta.url), 'utf8'));
const GERMAN = 2;
const BROADER = 1;
const BATCH = 5000;

/**
 * The values of one row of a MySQL dump's INSERT: "(2,1,'it''s',NULL,0x01)," →
 * [2, 1, "it's", null, 1].
 * @param {string} line @returns {(string | number | null)[] | null}
 */
export function row(line) {
  const text = line.trim().replace(/[,;]$/, '');
  if (!text.startsWith('(') || !text.endsWith(')')) return null;
  /** @type {(string | number | null)[]} */
  const values = [];
  let index = 1;
  while (index < text.length - 1) {
    if (text[index] === "'") {
      let value = '';
      for (index++; index < text.length; index++) {
        const char = text[index];
        if (char === '\\') { const next = text[++index]; value += next === 'n' ? '\n' : next === 'r' ? '\r' : next === 't' ? '\t' : next === '0' ? '\0' : next; continue; }
        if (char === "'" && text[index + 1] === "'") { value += "'"; index++; continue; }
        if (char === "'") { index++; break; }
        value += char;
      }
      values.push(value);
    } else {
      const end = text.indexOf(',', index);
      const raw = text.slice(index, end < 0 || end > text.length - 1 ? text.length - 1 : end).trim();
      values.push(raw === 'NULL' ? null : raw.startsWith('0x') ? parseInt(raw.slice(2), 16) : Number(raw));
      index += raw.length;
    }
    if (text[index] === ',') index++;
  }
  return values;
}

/** Every row a table's INSERT statements hold, in a dump with one row per line. @param {string} sql @param {string} table */
export function rowsOf(sql, table) {
  const start = `INSERT INTO \`${table}\` VALUES`;
  /** @type {(string | number | null)[][]} */
  const rows = [];
  let inside = false;
  for (const line of sql.split('\n')) {
    if (line.startsWith(start)) { inside = true; continue; }
    if (!inside) continue;
    const values = row(line);
    if (values) rows.push(values);
    if (!values || line.trimEnd().endsWith(';')) inside = false;
  }
  return rows;
}

/**
 * The trimmed copy: visible senses, their German terms, antonym links between
 * kept terms, categories and broader senses' first words.
 * @param {string} sql
 */
export function trim(sql) {
  const visible = new Set(rowsOf(sql, 'synset').filter(values => values[3] === 1).map(values => Number(values[0])));
  const levels = new Map(rowsOf(sql, 'term_level').map(values => [Number(values[0]), String(values[2])]));
  // term: id, version, language_id, level_id, normalized_word, original_id, synset_id, user_comment, word, normalized_word2
  const terms = rowsOf(sql, 'term').filter(values => values[2] === GERMAN && visible.has(Number(values[6])))
    .map(values => ({ id: Number(values[0]), sense: Number(values[6]), word: String(values[8]), level: values[3] === null ? null : levels.get(Number(values[3])) ?? null }));
  const kept = new Set(terms.map(term => term.id));
  // term_link: id, version, link_type_id, target_term_id, term_id
  const antonyms = rowsOf(sql, 'term_link').filter(values => kept.has(Number(values[4])) && kept.has(Number(values[3]))).map(values => ({ term: Number(values[4]), antonym: Number(values[3]) }));
  const categoryNames = new Map(rowsOf(sql, 'category').map(values => [Number(values[0]), String(values[2])]));
  /** @type {Map<number, string[]>} */
  const categories = new Map();
  // category_link: id, version, category_id, synset_id
  for (const values of rowsOf(sql, 'category_link')) {
    const name = categoryNames.get(Number(values[2]));
    if (name) categories.set(Number(values[3]), [...(categories.get(Number(values[3])) ?? []), name]);
  }
  /** @type {Map<number, string>} */
  const firstWord = new Map();
  for (const term of terms) if (!firstWord.has(term.sense)) firstWord.set(term.sense, term.word);
  /** @type {Map<number, string[]>} */
  const broader = new Map();
  // synset_link: id, version, evaluation_status, fact_count, link_type_id, synset_id, target_synset_id
  for (const values of rowsOf(sql, 'synset_link').filter(each => each[4] === BROADER)) {
    const word = firstWord.get(Number(values[6]));
    if (word && visible.has(Number(values[5]))) broader.set(Number(values[5]), [...(broader.get(Number(values[5])) ?? []), word]);
  }
  const senses = [...new Set(terms.map(term => term.sense))].map(id => ({ id, categories: categories.get(id) ?? [], broader: broader.get(id) ?? [] }));
  const exported = /export date: (.+)/.exec(sql.slice(0, 2000))?.[1]?.trim() ?? null;
  return { senses, terms, antonyms, exported };
}

/** @param {pg.Client} client @param {string} table @param {string[]} columns @param {unknown[][]} rows */
async function insert(client, table, columns, rows) {
  for (let start = 0; start < rows.length; start += BATCH) {
    const batch = rows.slice(start, start + BATCH);
    const placeholders = batch.map((_, row) => `(${columns.map((__, column) => `$${row * columns.length + column + 1}`).join(', ')})`).join(', ');
    await client.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${placeholders}`, batch.flat());
  }
}

/**
 * Replaces the copy in one transaction, so a lookup never sees half of it.
 * @param {pg.Client} client @param {ReturnType<typeof trim>} copy @param {{ exported: string, sha256: string }} pinned
 */
export async function load(client, copy, pinned) {
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM openthesaurus_copy');
    await client.query('TRUNCATE openthesaurus_antonyms, openthesaurus_terms, openthesaurus_senses');
    await insert(client, 'openthesaurus_senses', ['id', 'categories', 'broader'], copy.senses.map(sense => [sense.id, JSON.stringify(sense.categories), JSON.stringify(sense.broader)]));
    await insert(client, 'openthesaurus_terms', ['id', 'sense_id', 'word', 'bare', 'level'], copy.terms.map(term => [term.id, term.sense, term.word, bare(term.word), term.level]));
    await insert(client, 'openthesaurus_antonyms', ['term_id', 'antonym_id'], [...new Map(copy.antonyms.map(link => [`${link.term} ${link.antonym}`, [link.term, link.antonym]])).values()]);
    await client.query('INSERT INTO openthesaurus_copy (id, exported, sha256, loaded_at) VALUES (1, $1, $2, $3)', [pinned.exported, pinned.sha256, new Date().toISOString()]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { file: { type: 'string' } } });
  const archive = values.file ? readFileSync(values.file) : Buffer.from(await (await fetch(PINNED.url)).arrayBuffer());
  const sha256 = createHash('sha256').update(archive).digest('hex');
  if (sha256 !== PINNED.sha256) throw new Error(`The dump's SHA-256 is ${sha256}, not the pinned ${PINNED.sha256}. Updating the copy is a deliberate change to src/server/references/openthesaurus.json.`);
  const sql = execFileSync('tar', ['-xjOf', '-', 'openthesaurus_dump.sql'], { input: archive, maxBuffer: 200 * 1024 * 1024 }).toString('utf8');
  const copy = trim(sql);
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error('Set MIGRATION_DATABASE_URL (npm run references:openthesaurus reads .env.postgres).');
  const client = new pg.Client({ connectionString: url, statement_timeout: 60_000 });
  await client.connect();
  try { await load(client, copy, { exported: PINNED.exported, sha256 }); } finally { await client.end(); }
  console.log(`OpenThesaurus ${copy.exported ?? PINNED.exported}: ${copy.senses.length} senses, ${copy.terms.length} terms, ${copy.antonyms.length} antonym links loaded.`);
}
