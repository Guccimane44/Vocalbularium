// The reference lookups of v0.17.0 step 3b, on recorded Wiktionary responses:
// no test reaches the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import databaseTest, { createTestDatabase } from './helpers/database.mjs';
import { USER_AGENT, lookUp, plain } from '../src/server/references/wiktionary.mjs';
import { bare, lookUpOpenThesaurus } from '../src/server/references/openthesaurus.mjs';
import { load, row, trim } from '../scripts/references-openthesaurus.mjs';

const RECORDED = 'tests/fixtures/references/wiktionary';
const offline = { cache: RECORDED, offline: true };

test('a German word has each German entry with its etymology, synonyms by sense and forms', async () => {
  const { de, en } = await lookUp('Bank', offline);
  assert.equal(de.status, 'found');
  const german = de.entries.filter(entry => entry.language === 'Deutsch');
  assert.deepEqual(german.map(entry => entry.heading), ['Substantiv, f, Bänke', 'Substantiv, f, Banken']);
  assert.match(german[0].etymology ?? '', /^mittelhochdeutsch banc, althochdeutsch bank/);
  // The arrow {{Ü|it|banco}} leaves, and the category its expansion adds, are gone.
  assert.match(german[1].etymology ?? '', /^im 13\. Jahrhundert von italienisch banco, banca „Tisch“/);
  assert.doesNotMatch(german[1].etymology ?? '', /→|Kategorie/);
  assert.deepEqual(german[1].synonyms?.[0], { senses: '1', words: ['Geldhaus', 'Geldinstitut', 'Finanzinstitut', 'Finanzunternehmen', 'Kreditinstitut', 'Bankhaus'] });
  assert.deepEqual(/** @type {any} */ (german[0].inflection).article, [{ singular: ['die Bank'], plural: ['die Bänke'] }]);
  assert.deepEqual(de.sources, [{ url: 'https://de.wiktionary.org/wiki/Bank', revision: de.sources[0].revision }]);
  // The English Wiktionary gives every language but German.
  assert.ok(en.entries.length && en.entries.every(entry => entry.host === 'en' && entry.language !== 'German'));
  assert.match(en.entries[0].etymology ?? '', /^From Old English banc \(“bank, hillock, embankment”\), from Proto-Germanic \*bankô\.$/);
});

test('a verb has its conjugation and its antonyms, and a word with two genders both entries', async () => {
  const gehen = (await lookUp('gehen', offline)).de.entries[0];
  assert.equal(gehen.partOfSpeech, 'Verb');
  assert.deepEqual(/** @type {any} */ (gehen.inflection).conjugation[0].Präteritum['er/sie/es'], ['ging']);
  assert.ok(gehen.antonyms?.some(list => list.words.includes('stehen')));
  const kiefer = (await lookUp('Kiefer', offline)).de.entries;
  assert.equal(kiefer.length, 2);
  assert.match(kiefer[0].etymology ?? '', /Kien und Föhre/);
});

test('a foreign word comes from the English Wiktionary, a simplified Chinese page by way of its traditional one', async () => {
  const toska = await lookUp('тоска', offline);
  assert.equal(toska.de.status, 'none');
  assert.equal(toska.en.entries[0].language, 'Russian');
  assert.match(toska.en.entries[0].etymology ?? '', /^Inherited from Proto-Slavic \*tъska/);
  assert.ok(toska.en.entries[0].synonyms?.flatMap(list => list.words).includes('хандра́'));
  const jingji = await lookUp('经济', offline);
  assert.equal(jingji.en.status, 'found');
  assert.equal(jingji.en.sources[0].url, `https://en.wiktionary.org/wiki/${encodeURIComponent('經濟')}`);
  assert.match(jingji.en.entries[0].etymology ?? '', /borrowed from Japanese 経済/);
});

test('a word with no page is "none", and a request that fails or times out is "failed"', async () => {
  const missing = await lookUp('Xqzvbnmwort', offline);
  assert.deepEqual([missing.de.status, missing.en.status], ['none', 'none']);
  const refused = await lookUp('Bank', { fetch: async () => new Response('', { status: 429 }) });
  assert.deepEqual([refused.de.status, refused.en.status], ['failed', 'failed']);
  assert.match(refused.de.reason ?? '', /429/);
  const slow = /** @type {typeof fetch} */ ((_, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))));
  const timedOut = await lookUp('Bank', { fetch: slow, timeoutMs: 20 });
  assert.equal(timedOut.de.status, 'failed');
});

test('a capitalised capture of a lower-case word is looked up lower-case too', async () => {
  /** @type {string[]} */
  const asked = [];
  const fetch = /** @type {typeof globalThis.fetch} */ (async (_url, init) => {
    const title = new URLSearchParams(String(init?.body)).get('titles') ?? '';
    asked.push(title);
    return Response.json({ query: { pages: [{ title, missing: true }] } });
  });
  await lookUp('Author', { fetch });
  assert.deepEqual([...new Set(asked)].sort(), ['Author', 'author']);
  asked.length = 0;
  await lookUp('author', { fetch });
  assert.deepEqual([...new Set(asked)], ['author'], 'a lower-case capture is looked up once');
});

test('a form of two lemmas reads both; a page with its own entries is not followed; a capitalised capture also reads the lower-case word', async () => {
  const german = (/** @type {Awaited<ReturnType<typeof lookUp>>} */ result) => result.de.entries.filter(entry => entry.language === 'Deutsch').map(entry => entry.heading);
  // gehört is the Partizip II of hören and of gehören.
  const gehoert = await lookUp('gehört', offline);
  assert.deepEqual(german(gehoert), ['Verb, hören', 'Verb, gehören']);
  assert.ok(gehoert.de.entries.slice(0, 2).every(entry => entry.etymology));
  // schon is an adverb beside a form of schonen: its own entries stay, schonen is not read.
  const schon = await lookUp('schon', offline);
  assert.deepEqual([schon.de.lemma, german(schon)], [undefined, ['Adverb', 'Antwortpartikel']]);
  // "Wollen" at the start of a sentence: the noun das Wollen, and the verb wollen.
  const wollen = await lookUp('Wollen', offline);
  assert.ok(german(wollen).includes('Verb'), german(wollen).join('; '));
  assert.deepEqual(wollen.de.sources.map(source => source.url), ['https://de.wiktionary.org/wiki/Wollen', 'https://de.wiktionary.org/wiki/wollen']);
});

test('a lookup sends only the selection and the User-Agent naming the repository', async () => {
  // Replays the recorded responses through a fetch that keeps every request.
  const recorded = readdirSync(RECORDED).filter(file => file.endsWith('.json')).map(file => JSON.parse(readFileSync(`${RECORDED}/${file}`, 'utf8')));
  /** @type {{ url: string, headers: Record<string, string>, params: Record<string, string> }[]} */
  const sent = [];
  /** @type {typeof fetch} */
  const keep = async (url, init) => {
    const params = Object.fromEntries(new URLSearchParams(String(init?.body)));
    sent.push({ url: String(url), headers: /** @type {Record<string, string>} */ (init?.headers), params });
    const host = String(url).includes('//de.') ? 'de' : 'en';
    const answer = recorded.find(each => each.host === host && JSON.stringify(Object.entries(each.params).sort()) === JSON.stringify(Object.entries(params).filter(([key]) => !['format', 'formatversion'].includes(key)).sort()));
    return Response.json(answer?.response ?? { query: { pages: [{ missing: true }] } });
  };
  await lookUp('Bank', { fetch: keep });
  await lookUp('经济', { fetch: keep });
  assert.equal(USER_AGENT, `Vocabularium/${JSON.parse(readFileSync('package.json', 'utf8')).version} (https://github.com/Guccimane44/Vocalbularium)`);
  for (const request of sent) {
    assert.match(request.url, /^https:\/\/(de|en)\.wiktionary\.org\/w\/api\.php$/);
    assert.deepEqual(request.headers, { 'User-Agent': USER_AGENT });
    // A page is asked for by the selection, lower-cased or not, its Flexion page, or the page
    // Wiktionary points to; an expansion sends back only text Wiktionary gave.
    if (request.params.action === 'query') assert.ok(['Bank', 'bank', 'Flexion:Bank', '经济', '經濟'].includes(request.params.titles), request.params.titles);
    else assert.equal(request.params.action, 'expandtemplates');
  }
  assert.ok(sent.length >= 4);
});

test('expanded wiki markup becomes plain text', () => {
  assert.equal(plain('From <span class="etyl">[[w:Old English|Old English]][[Category:English terms derived from Old English|BANK]]</span> <i>[[:banc#Old&#95;English|banc]]</i> &#42;bankô.'), 'From Old English banc *bankô.');
  assert.equal(plain('<div class="interproject-box"><div>[[File:Wikipedia-logo-v2.svg|x40px]]Wikipedia has an article on:</div></div>Various origins.'), 'Various origins.');
});

test('a dump row reads strings with escapes, NULL and bits', () => {
  assert.deepEqual(row(String.raw`(23,0,2,NULL,NULL,NULL,4,NULL,'it\'s ''quoted''',0x01),`), [23, 0, 2, null, null, null, 4, null, "it's 'quoted'", 1]);
  assert.equal(row('/*!40000 ALTER TABLE x */;'), null);
  assert.deepEqual(['nah (räumlich)', 'sich freuen', '(die) See'].map(bare), ['nah', 'freuen', 'See']);
});

test('the trimmed copy keeps visible senses and German terms, with levels, categories and broader senses', () => {
  const copy = trim(readFileSync('tests/fixtures/references/openthesaurus-mini.sql', 'utf8'));
  // Sense 3 is hidden and term 17 is English.
  assert.deepEqual(copy.senses.map(sense => sense.id), [1, 2, 4, 5]);
  assert.ok(!copy.terms.some(term => term.id === 15 || term.id === 17));
  assert.equal(copy.terms.find(term => term.id === 14)?.level, 'umgangssprachlich');
  assert.equal(copy.terms.find(term => term.id === 23)?.word, "it's 'quoted'");
  assert.deepEqual(copy.senses.find(sense => sense.id === 2)?.categories, ['Ökonomie']);
  assert.deepEqual(copy.senses.find(sense => sense.id === 1)?.broader, ['Sitzmöbel']);
  assert.deepEqual(copy.antonyms, [{ term: 22, antonym: 20 }]);
});

databaseTest('the local copy gives every sense of a word, and its antonyms read both ways', async t => {
  const database = await createTestDatabase(t);
  const client = new pg.Client({ connectionString: database.databaseUrl });
  await client.connect();
  database.resources.push({ close: () => client.end() });
  assert.equal((await lookUpOpenThesaurus('Bank', client)).status, 'none', 'nothing is found before the copy is loaded');
  const copy = () => trim(readFileSync('tests/fixtures/references/openthesaurus-mini.sql', 'utf8'));
  await load(client, copy(), { exported: '2026-11-27T23:15:02Z', sha256: 'test' });
  const bank = await lookUpOpenThesaurus('Bank', client);
  assert.equal(bank.status, 'found');
  assert.equal(bank.source.exported, '2026-11-27T23:15:02Z');
  assert.deepEqual(bank.senses.map(sense => sense.words.map(term => term.word)), [['Sitzbank'], ['Geldhaus', 'Moneten-Laden']]);
  assert.deepEqual(bank.senses[1].words[1], { word: 'Moneten-Laden', level: 'umgangssprachlich' });
  assert.deepEqual(bank.senses[0].broader, ['Sitzmöbel']);
  // "nah (räumlich)" is found as nah, and the link stored from "weit weg" to it counts for it too.
  const nah = await lookUpOpenThesaurus('nah', client);
  assert.deepEqual(nah.senses[0].antonyms, ['weit weg']);
  assert.equal((await lookUpOpenThesaurus('Quatschwort', client)).status, 'none');
  // Loading again replaces the copy rather than adding to it.
  await load(client, copy(), { exported: '2026-11-27T23:15:02Z', sha256: 'test' });
  assert.equal((await lookUpOpenThesaurus('Bank', client)).senses.length, 2);
});

test('a lookup on a database that cannot answer is "failed"', async () => {
  const broken = { query: async () => { throw new Error('connection refused'); } };
  assert.deepEqual(await lookUpOpenThesaurus('Bank', broken), { status: 'failed', senses: [], source: { url: 'https://www.openthesaurus.de', exported: null }, reason: 'connection refused' });
});

test('the import refuses a dump whose SHA-256 is not the pinned one', async () => {
  const file = join(tmpdir(), `openthesaurus-${process.pid}.tar.bz2`);
  writeFileSync(file, 'not the dump');
  const run = promisify(execFile)('node', ['scripts/references-openthesaurus.mjs', '--file', file], { env: { ...process.env, MIGRATION_DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none' } });
  await assert.rejects(run, /SHA-256 is .*, not the pinned 02e58962/);
});

test('an inflected form is looked up by the lemma its page points to', async () => {
  const begann = await lookUp('begann', offline);
  assert.equal(begann.de.lemma, 'beginnen');
  assert.match(begann.de.entries[0].etymology ?? '', /mittelhochdeutsch beginnen/);
  assert.equal(begann.de.sources[0].url, 'https://de.wiktionary.org/wiki/beginnen');
  const writings = await lookUp('writings', offline);
  assert.equal(writings.en.lemma, 'writing');
  assert.match(writings.en.entries[0].etymology ?? '', /^From Middle English writing, .*equivalent to write \+ -ing\.$/);
});

test('a form whose page has entries in other languages still finds its German lemma, and an impossible title is "none"', async () => {
  const war = await lookUp('war', offline);
  assert.equal(war.de.lemma, 'sein');
  assert.ok(war.de.entries.some(entry => entry.language === 'Deutsch' && entry.etymology));
  assert.ok(war.de.entries.some(entry => entry.language === 'Englisch'), 'the page\'s own English entry stays');
  const hashed = await lookUp('#Fernweh', offline);
  assert.deepEqual([hashed.de.status, hashed.en.status], ['none', 'none']);
});
