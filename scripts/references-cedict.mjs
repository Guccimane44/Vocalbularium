// @ts-check
// Loads the pinned CC-CEDICT export into PostgreSQL for the Chinese reading
// lookup (v0.17.0 step 9). MDBG publishes a new export every day, so the file
// is pinned by the day it was downloaded and its SHA-256 in
// src/server/references/cedict.json, and refused if it differs; updating the
// copy is a PR that changes that file (--repin writes it). The data is
// CC BY-SA 4.0: see cedict-LICENSE.md beside it.
// Usage: npm run references:cedict [-- --file <cedict_1_0_ts_utf-8_mdbg.txt.gz>] [--repin]
//   Without --file the copy in .data/sources/ is read, and the export is
//   downloaded there first if it is missing.
//   --repin pins the file read, writing its date and SHA-256 into cedict.json,
//   and loads it. Review the change before committing it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { CEDICT, entryOf } from '../src/server/references/cedict.mjs';

const BATCH = 5000;

/**
 * The trimmed copy: the export's date from its "#! date=" line, and every
 * entry in the export's order, each with its forms, numbered reading and glosses.
 * @param {string} text
 */
export function trim(text) {
  const exported = /^#! date=(\S+)/m.exec(text)?.[1] ?? null;
  const entries = text.split(/\r?\n/).map(entryOf).filter(/** @returns {entry is NonNullable<ReturnType<typeof entryOf>>} */ entry => entry !== null);
  return { exported, entries };
}

/**
 * Replaces the copy in one transaction, so a lookup never sees half of it.
 * @param {pg.Client} client @param {ReturnType<typeof trim>} copy @param {{ exported: string, sha256: string }} pinned
 */
export async function load(client, copy, pinned) {
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM cedict_copy');
    await client.query('TRUNCATE cedict_entries');
    for (let start = 0; start < copy.entries.length; start += BATCH) {
      const batch = copy.entries.slice(start, start + BATCH);
      const placeholders = batch.map((_, row) => `(${[1, 2, 3, 4, 5].map(column => `$${row * 5 + column}`).join(', ')})`).join(', ');
      await client.query(`INSERT INTO cedict_entries (id, traditional, simplified, pinyin, definitions) VALUES ${placeholders}`,
        batch.flatMap((each, row) => [start + row, each.traditional, each.simplified, each.pinyin, JSON.stringify(each.definitions)]));
    }
    await client.query('INSERT INTO cedict_copy (id, exported, sha256, loaded_at) VALUES (1, $1, $2, $3)', [pinned.exported, pinned.sha256, new Date().toISOString()]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
}

/** @param {Buffer} file */
const sha256Of = file => createHash('sha256').update(file).digest('hex');

/**
 * The pinned file's bytes, refused unless its SHA-256 is the pinned one.
 * @param {Buffer} file @param {{ sha256: string, downloaded: string }} [pin] @returns {Buffer}
 */
export function checked(file, pin = CEDICT) {
  const sha256 = sha256Of(file);
  if (sha256 !== pin.sha256) throw new Error(`The file's SHA-256 is ${sha256}, not the pinned ${pin.sha256} (downloaded ${pin.downloaded}). MDBG publishes a new export each day: to load this one, review it and run again with --repin, which writes its date and SHA-256 into src/server/references/cedict.json for the PR.`);
  return file;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { file: { type: 'string' }, repin: { type: 'boolean', default: false } } });
  const path = values.file ?? CEDICT.file;
  if (!values.file && !existsSync(path)) {
    const response = await fetch(CEDICT.url);
    if (!response.ok) throw new Error(`${CEDICT.url} answered ${response.status}.`);
    // Kept even when its hash is not the pinned one, so --repin reads the file just checked.
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }
  const file = readFileSync(path);
  if (values.repin) {
    const pin = { ...CEDICT, downloaded: new Date().toISOString().slice(0, 10), sha256: sha256Of(file) };
    writeFileSync(new URL('../src/server/references/cedict.json', import.meta.url), JSON.stringify(pin, null, 2) + '\n');
    console.log(`Pinned ${path}: SHA-256 ${pin.sha256}, ${pin.downloaded}.`);
  } else checked(file);
  const copy = trim(gunzipSync(file).toString('utf8'));
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error('Set MIGRATION_DATABASE_URL (npm run references:cedict reads .env.postgres).');
  const client = new pg.Client({ connectionString: url, statement_timeout: 120_000 });
  await client.connect();
  try { await load(client, copy, { exported: copy.exported ?? CEDICT.downloaded, sha256: sha256Of(file) }); } finally { await client.end(); }
  console.log(`${CEDICT.name}: ${copy.entries.length} entries from the export of ${copy.exported ?? 'an unknown date'} loaded.`);
}
