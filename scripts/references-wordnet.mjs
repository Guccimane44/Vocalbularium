// @ts-check
// Loads the pinned Open English WordNet file into PostgreSQL for the English
// synonym, antonym and forms lookup (v0.17.0 step 9). The file is checked
// against the size and SHA-256 in src/server/references/wordnet.json and
// refused if it differs; updating the copy is a PR that changes that file. The
// data is CC BY 4.0 over the Princeton WordNet licence: see
// wordnet-LICENSE.md beside it.
// Usage: npm run references:wordnet [-- --file <english-wordnet-2025.xml.gz>]
//   Without --file the copy in .data/sources/ is read, and the pinned file is
//   downloaded there first if it is missing.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { WORDNET } from '../src/server/references/wordnet.mjs';

const BATCH = 5000;

/** @param {string} text */
const unescape = text => text.replace(/&(apos|quot|amp|lt|gt|#(\d+));/g, (_, name, code) => code ? String.fromCodePoint(Number(code)) : ({ apos: "'", quot: '"', amp: '&', lt: '<', gt: '>' })[/** @type {'apos'} */ (name)]);
/** @param {string} line @param {string} name */
const attribute = (line, name) => { const match = new RegExp(`\\s${name}="([^"]*)"`).exec(line); return match ? unescape(match[1]) : null; };

/**
 * The trimmed copy, read from a WN-LMF file with one element per line, as
 * Open English WordNet writes it: each synset's part of speech, first
 * definition and example, words and broader synsets' first words; each sense's
 * word, place in its entry and antonyms (an adjective satellite with none
 * takes its head's, as indirect); each entry's irregular forms.
 * @param {string} xml
 */
export function trim(xml) {
  /** @type {Map<string, string>} entry id → lemma */
  const entryLemma = new Map();
  /** @type {{ id: string, synset: string, lemma: string, pos: string, rank: number, antonymIds: string[] }[]} */
  const senses = [];
  /** @type {{ form: string, lemma: string, pos: string }[]} */
  const forms = [];
  /** @type {Map<string, { id: string, pos: string, definition: string, example: string | null, members: string[], hypernyms: string[], similar: string[] }>} */
  const synsets = new Map();
  let entry = /** @type {{ id: string, lemma: string, pos: string, rank: number } | null} */ (null);
  let sense = /** @type {(typeof senses)[number] | null} */ (null);
  let synset = /** @type {ReturnType<typeof synsets.get> | null} */ (null);
  // The Lexicon's attributes span several lines.
  const edition = /<Lexicon\b[^>]*\sversion="([^"]*)"/.exec(xml.slice(0, 4000))?.[1] ?? null;
  for (const line of xml.split('\n')) {
    const tag = /^\s*<(\/?[A-Za-z]+)/.exec(line)?.[1];
    if (!tag) continue;
    if (tag === 'LexicalEntry') { entry = { id: attribute(line, 'id') ?? '', lemma: '', pos: '', rank: 0 }; sense = null; synset = null; }
    else if (tag === 'Lemma' && entry) { entry.lemma = attribute(line, 'writtenForm') ?? ''; entry.pos = attribute(line, 'partOfSpeech') ?? ''; entryLemma.set(entry.id, entry.lemma); }
    else if (tag === 'Form' && entry) forms.push({ form: attribute(line, 'writtenForm') ?? '', lemma: entry.lemma, pos: entry.pos });
    else if (tag === 'Sense' && entry) {
      sense = { id: attribute(line, 'id') ?? '', synset: attribute(line, 'synset') ?? '', lemma: entry.lemma, pos: entry.pos, rank: entry.rank++, antonymIds: [] };
      senses.push(sense);
    } else if (tag === 'SenseRelation' && sense && attribute(line, 'relType') === 'antonym') sense.antonymIds.push(attribute(line, 'target') ?? '');
    else if (tag === '/LexicalEntry') { entry = null; sense = null; }
    else if (tag === 'Synset') {
      synset = { id: attribute(line, 'id') ?? '', pos: attribute(line, 'partOfSpeech') ?? '', definition: '', example: null, members: (attribute(line, 'members') ?? '').split(' ').filter(Boolean), hypernyms: [], similar: [] };
      synsets.set(synset.id, synset);
    } else if (tag === 'Definition' && synset && !synset.definition) synset.definition = unescape(/<Definition>(.*)<\/Definition>/.exec(line)?.[1] ?? '');
    else if (tag === 'Example' && synset && synset.example === null) synset.example = unescape(/<Example[^>]*>(.*)<\/Example>/.exec(line)?.[1] ?? '') || null;
    else if (tag === 'SynsetRelation' && synset) {
      const type = attribute(line, 'relType');
      const target = attribute(line, 'target') ?? '';
      if (type === 'hypernym' || type === 'instance_hypernym') synset.hypernyms.push(target);
      else if (type === 'similar') synset.similar.push(target);
    } else if (tag === '/Synset') synset = null;
  }
  const senseLemma = new Map(senses.map(each => [each.id, each.lemma]));
  /** @param {string} id */
  const words = id => (synsets.get(id)?.members ?? []).map(member => entryLemma.get(member)).filter(/** @returns {word is string} */ word => Boolean(word));
  /** @type {Map<string, string[]>} synset → its senses' direct antonyms */
  const synsetAntonyms = new Map();
  const unique = /** @param {string[]} list */ list => [...new Set(list)];
  for (const each of senses) {
    const antonyms = each.antonymIds.map(id => senseLemma.get(id)).filter(/** @returns {word is string} */ word => Boolean(word));
    synsetAntonyms.set(each.synset, unique([...(synsetAntonyms.get(each.synset) ?? []), ...antonyms]));
  }
  return {
    edition,
    synsets: [...synsets.values()].map(each => ({
      id: each.id, pos: each.pos, definition: each.definition, example: each.example,
      words: unique(words(each.id)), broader: unique(each.hypernyms.map(id => words(id)[0]).filter(Boolean))
    })),
    senses: senses.filter(each => synsets.has(each.synset)).map(each => {
      const antonyms = unique(each.antonymIds.map(id => senseLemma.get(id)).filter(/** @returns {word is string} */ word => Boolean(word)));
      const own = synsets.get(each.synset);
      const indirect = !antonyms.length && own?.pos === 's' ? unique(own.similar.flatMap(head => synsetAntonyms.get(head) ?? [])) : [];
      return { id: each.id, synset: each.synset, lemma: each.lemma, pos: each.pos, rank: each.rank, antonyms, indirect };
    }),
    forms: [...new Map(forms.filter(each => each.form && each.lemma).map(each => [`${each.form}|${each.lemma}|${each.pos}`, each])).values()]
  };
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
 * @param {pg.Client} client @param {ReturnType<typeof trim>} copy @param {{ edition: string, sha256: string }} pinned
 */
export async function load(client, copy, pinned) {
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM wordnet_copy');
    await client.query('TRUNCATE wordnet_senses, wordnet_synsets, wordnet_forms');
    await insert(client, 'wordnet_synsets', ['id', 'pos', 'definition', 'example', 'words', 'broader'], copy.synsets.map(each => [each.id, each.pos, each.definition, each.example, JSON.stringify(each.words), JSON.stringify(each.broader)]));
    await insert(client, 'wordnet_senses', ['id', 'synset_id', 'lemma', 'key', 'pos', 'rank', 'antonyms', 'indirect'], copy.senses.map(each => [each.id, each.synset, each.lemma, each.lemma.toLowerCase(), each.pos, each.rank, JSON.stringify(each.antonyms), JSON.stringify(each.indirect)]));
    await insert(client, 'wordnet_forms', ['form', 'lemma', 'pos'], copy.forms.map(each => [each.form, each.lemma, each.pos]));
    await client.query('INSERT INTO wordnet_copy (id, edition, sha256, loaded_at) VALUES (1, $1, $2, $3)', [pinned.edition, pinned.sha256, new Date().toISOString()]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

/**
 * The pinned file's bytes, refused unless its size and SHA-256 are the pinned ones.
 * @param {Buffer} file @returns {Buffer}
 */
export function checked(file) {
  const sha256 = createHash('sha256').update(file).digest('hex');
  if (sha256 !== WORDNET.sha256 || file.length !== WORDNET.bytes) throw new Error(`The file's SHA-256 is ${sha256} (${file.length} bytes), not the pinned ${WORDNET.sha256} (${WORDNET.bytes} bytes). Updating the copy is a deliberate change to src/server/references/wordnet.json.`);
  return file;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { file: { type: 'string' } } });
  const path = values.file ?? WORDNET.file;
  if (!values.file && !existsSync(path)) {
    const response = await fetch(WORDNET.url);
    if (!response.ok) throw new Error(`${WORDNET.url} answered ${response.status}.`);
    const bytes = checked(Buffer.from(await response.arrayBuffer()));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  }
  const copy = trim(gunzipSync(checked(readFileSync(path))).toString('utf8'));
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error('Set MIGRATION_DATABASE_URL (npm run references:wordnet reads .env.postgres).');
  const client = new pg.Client({ connectionString: url, statement_timeout: 120_000 });
  await client.connect();
  try { await load(client, copy, { edition: copy.edition ?? WORDNET.edition, sha256: WORDNET.sha256 }); } finally { await client.end(); }
  console.log(`${WORDNET.name}: ${copy.synsets.length} synsets, ${copy.senses.length} senses, ${copy.forms.length} irregular forms loaded.`);
}
