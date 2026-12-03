// The reference lookups of v0.17.0 step 3b, on recorded Wiktionary responses:
// no test reaches the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import databaseTest, { createTestDatabase } from './helpers/database.mjs';
import { USER_AGENT, lookUp, plain } from '../src/server/references/wiktionary.mjs';
import { bare, lookUpOpenThesaurus } from '../src/server/references/openthesaurus.mjs';
import { load, row, trim } from '../scripts/references-openthesaurus.mjs';
import { candidates, lookUpWordNet } from '../src/server/references/wordnet.mjs';
import { checked, load as loadWordNet, trim as trimWordNet } from '../scripts/references-wordnet.mjs';
import { createReferences } from '../src/server/references/index.mjs';
import { lookUpCedict } from '../src/server/references/cedict.mjs';
import { checked as checkedCedict, load as loadCedict, trim as trimCedict } from '../scripts/references-cedict.mjs';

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

const wordnetCopy = () => trimWordNet(readFileSync('tests/fixtures/references/wordnet-mini.xml', 'utf8'));

test('the trimmed WordNet copy keeps each synset\'s words, first gloss and example, antonyms both direct and by a satellite\'s head, and the irregular forms', () => {
  const copy = wordnetCopy();
  assert.equal(copy.edition, '2025');
  const synset = (/** @type {string} */ id) => copy.synsets.find(each => each.id === id);
  assert.deepEqual(synset('oewn-03799022-n')?.words, ['mouse', 'computer mouse']);
  assert.deepEqual(synset('oewn-02332897-n')?.broader, ['rodent']);
  assert.equal(synset('oewn-02561888-a')?.definition, 'free from liquid or moisture');
  assert.equal(synset('oewn-01126910-a')?.example, 'good news from the hospital');
  assert.equal(synset('oewn-01128406-a')?.example, 'a bad "report" card');
  const sense = (/** @type {string} */ id) => copy.senses.find(each => each.id === id);
  assert.deepEqual(sense('oewn-good__3.00.01..')?.antonyms, ['bad']);
  // arid has no antonym of its own: it is similar to dry, whose antonym is wet.
  assert.deepEqual([sense('oewn-arid__5.00.00.dry.01')?.antonyms, sense('oewn-arid__5.00.00.dry.01')?.indirect], [[], ['wet']]);
  assert.deepEqual([sense('oewn-mouse__1.05.00..')?.rank, sense('oewn-mouse__1.06.00..')?.rank], [0, 1]);
  assert.deepEqual(copy.forms.filter(each => each.lemma === 'mouse'), [{ form: 'mice', lemma: 'mouse', pos: 'n' }]);
});

test('a regular form gives the lemmas WordNet\'s rules allow, in their order', () => {
  assert.deepEqual(candidates('hoped'), [{ lemma: 'hope', pos: 'v' }, { lemma: 'hop', pos: 'v' }]);
  assert.deepEqual(candidates('looked up').map(each => each.lemma), ['looke up', 'look up']);
  assert.deepEqual(candidates('nicer').map(each => `${each.lemma}|${each.pos}`), ['nic|a', 'nice|a', 'nic|s', 'nice|s']);
});

databaseTest('the WordNet copy gives every entry of a word or of the lemma it is a form of, with glosses, synonyms and antonyms', async t => {
  const database = await createTestDatabase(t);
  const client = new pg.Client({ connectionString: database.databaseUrl });
  await client.connect();
  database.resources.push({ close: () => client.end() });
  assert.equal((await lookUpWordNet('mouse', client)).status, 'none', 'nothing is found before the copy is loaded');
  await loadWordNet(client, wordnetCopy(), { edition: '2025', sha256: 'test' });
  const mouse = await lookUpWordNet('mouse', client);
  assert.equal(mouse.status, 'found');
  assert.deepEqual(mouse.source, { url: 'https://en-word.net', edition: '2025' });
  assert.equal(mouse.lemma, undefined);
  assert.deepEqual(mouse.entries.map(entry => [entry.lemma, entry.partOfSpeech, entry.forms]), [['mouse', 'noun', ['mice']]]);
  // The commonest sense first; the selection is not its own synonym.
  assert.deepEqual(mouse.entries[0].senses.map(sense => sense.synonyms), [[], ['computer mouse']]);
  assert.deepEqual(mouse.entries[0].senses[0].broader, ['rodent']);
  // An irregular form, a regular one with two possible lemmas, and a phrasal verb's irregular first word.
  assert.equal((await lookUpWordNet('mice', client)).lemma, 'mouse');
  assert.deepEqual((await lookUpWordNet('hoped', client)).entries.map(entry => entry.lemma), ['hope', 'hop']);
  assert.deepEqual((await lookUpWordNet('gave up', client)).entries.map(entry => entry.lemma), ['give up']);
  const better = await lookUpWordNet('better', client);
  assert.equal(better.lemma, 'good');
  assert.deepEqual(better.entries[0].senses[0].antonyms, ['bad']);
  const arid = (await lookUpWordNet('arid', client)).entries[0].senses[0];
  assert.deepEqual([arid.synonyms, arid.antonyms, arid.indirect, arid.example], [['waterless'], [], ['wet'], 'an arid climate']);
  // A capitalised capture reads the capitalised entry first, then the lower-case one.
  assert.deepEqual((await lookUpWordNet('March', client)).entries.map(entry => entry.lemma), ['March', 'march']);
  assert.deepEqual((await lookUpWordNet('Hope', client)).entries.map(entry => entry.lemma), ['hope']);
  assert.equal((await lookUpWordNet('Quatschwort', client)).status, 'none');
  // Loading again replaces the copy rather than adding to it.
  await loadWordNet(client, wordnetCopy(), { edition: '2025', sha256: 'test' });
  assert.equal((await lookUpWordNet('mouse', client)).entries[0].senses.length, 2);
});

test('a WordNet lookup on a database that cannot answer is "failed"', async () => {
  const broken = { query: async () => { throw new Error('connection refused'); } };
  assert.deepEqual(await lookUpWordNet('mouse', broken), { status: 'failed', entries: [], source: { url: 'https://en-word.net', edition: null }, reason: 'connection refused' });
});

test('the WordNet import refuses a file whose SHA-256 is not the pinned one', async () => {
  assert.throws(() => checked(Buffer.from('not the file')), /SHA-256 is .*, not the pinned 9ca6d1dc/);
  const file = join(tmpdir(), `wordnet-${process.pid}.xml.gz`);
  writeFileSync(file, 'not the file');
  const run = promisify(execFile)('node', ['scripts/references-wordnet.mjs', '--file', file], { env: { ...process.env, MIGRATION_DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none' } });
  await assert.rejects(run, /not the pinned 9ca6d1dc/);
});

/** A Wiktionary that has no page for anything, keeping the hosts it was asked. @param {string[]} hosts */
const noPages = hosts => /** @type {typeof fetch} */ (async (url, init) => {
  hosts.push(new URL(String(url)).hostname);
  return Response.json({ query: { pages: [{ title: new URLSearchParams(String(init?.body)).get('titles'), missing: true }] } });
});

databaseTest('an English card reads the English Wiktionary and the WordNet copy, and routes on what they found', async t => {
  const database = await createTestDatabase(t);
  const client = new pg.Client({ connectionString: database.databaseUrl });
  await client.connect();
  database.resources.push({ close: () => client.end() });
  await loadWordNet(client, wordnetCopy(), { edition: '2025', sha256: 'test' });
  /** @type {string[]} */
  const hosts = [];
  const references = createReferences({ database: client, fetch: noPages(hosts) });
  const mice = /** @type {any} */ (await references.forSelection('mice,', 'english'));
  assert.deepEqual([...new Set(hosts)], ['en.wiktionary.org'], 'an English card never asks the German Wiktionary');
  assert.deepEqual(mice.status, { en: 'none', wordnet: 'found' });
  assert.deepEqual(mice.request.references, []);
  assert.deepEqual(mice.request.wordnet.map((/** @type {any} */ entry) => [entry.lemma, entry.partOfSpeech, entry.forms]), [['mouse', 'noun', ['mice']]]);
  assert.deepEqual(mice.request.wordnet[0].senses[1], { gloss: mice.request.wordnet[0].senses[1].gloss, synonyms: ['computer mouse'] });
  assert.deepEqual(mice.english, { inflects: true, forms: true, synonyms: true });
  assert.deepEqual(mice.credits, { synonyms: ['https://en-word.net'], antonyms: [] });
  // A satellite adjective's head's antonyms stand in for its own; "to" before a single verb is not looked up.
  const arid = /** @type {any} */ (await references.forSelection('arid', 'english'));
  assert.deepEqual(arid.request.wordnet[0].senses[0].antonyms, ['wet']);
  assert.deepEqual(arid.credits.antonyms, ['https://en-word.net']);
  assert.equal(/** @type {any} */ (await references.forSelection('to hope', 'english')).word, 'hope');
  // A word neither knows has no forms to route on, and no synonyms.
  const none = /** @type {any} */ (await references.forSelection('Quatschwort', 'english'));
  assert.deepEqual([none.status, none.english, none.request], [{ en: 'none', wordnet: 'none' }, { inflects: false, forms: false, synonyms: false }, { references: [] }]);
  // A sentence, and a module without references, make no lookup.
  hosts.length = 0;
  assert.equal(await references.forSelection('The mice ran away.', 'english'), null);
  assert.equal(await references.forSelection('mouse', 'computer-science'), null);
  assert.deepEqual(hosts, []);
});

test('an English card with no database reads the English Wiktionary alone; a failed lookup is kept apart', async () => {
  /** @type {string[]} */
  const hosts = [];
  const mouse = /** @type {any} */ (await createReferences({ fetch: noPages(hosts) }).forSelection('mouse', 'english'));
  assert.deepEqual(mouse.status, { en: 'none', wordnet: 'none' });
  const refused = /** @type {any} */ (await createReferences({ fetch: async () => new Response('', { status: 429 }) }).forSelection('mouse', 'english'));
  assert.equal(refused.status.en, 'failed');
  // A German card still reads both Wiktionaries.
  hosts.length = 0;
  await createReferences({ fetch: noPages(hosts) }).forSelection('Bank', 'german');
  assert.deepEqual([...new Set(hosts)].sort(), ['de.wiktionary.org', 'en.wiktionary.org']);
});

const cedictCopy = () => trimCedict(readFileSync('tests/fixtures/references/cedict-mini.txt', 'utf8'));

test('the trimmed CC-CEDICT copy keeps the export\'s date and every entry in its order, with its forms, numbered reading and glosses', () => {
  const copy = cedictCopy();
  assert.equal(copy.exported, '2026-12-01T05:22:39Z');
  assert.equal(copy.entries.length, 15, 'comments and the header are not entries');
  assert.deepEqual(copy.entries[0], { traditional: '銀行', simplified: '银行', pinyin: 'yin2 hang2', definitions: ['bank', 'CL:家[jia1],個|个[ge4]'] });
  assert.deepEqual(copy.entries.filter(each => each.simplified === '东西').map(each => each.pinyin), ['dong1 xi1', 'dong1 xi5']);
});

databaseTest('the CC-CEDICT copy gives every entry of a word by either form, with its reading in tone marks and as said', async t => {
  const database = await createTestDatabase(t);
  const client = new pg.Client({ connectionString: database.databaseUrl });
  await client.connect();
  database.resources.push({ close: () => client.end() });
  assert.equal((await lookUpCedict('银行', client)).status, 'none', 'nothing is found before the copy is loaded');
  await loadCedict(client, cedictCopy(), { exported: '2026-12-01T05:22:39Z', sha256: 'test' });
  const bank = await lookUpCedict('银行', client);
  assert.equal(bank.status, 'found');
  assert.deepEqual(bank.source, { url: 'https://cc-cedict.org/wiki/', exported: '2026-12-01T05:22:39Z' });
  assert.deepEqual(bank.entries, [{ traditional: '銀行', simplified: '银行', pinyin: 'yin2 hang2', reading: 'yín háng', definitions: ['bank', 'CL:家[jia1],個|个[ge4]'] }]);
  assert.deepEqual((await lookUpCedict('銀行', client)).entries.map(entry => entry.simplified), ['银行'], 'a traditional selection finds its entry');
  // Both readings of a word, in the export's order, so the Context can pick one.
  assert.deepEqual((await lookUpCedict('行', client)).entries.map(entry => entry.reading), ['háng', 'xíng']);
  assert.deepEqual((await lookUpCedict('东西', client)).entries.map(entry => [entry.reading, entry.definitions[0]]), [['dōng xī', 'east and west'], ['dōng xi', 'thing']]);
  // 一 and 不 as said before the next syllable; ü, erhua, a capital and a Latin letter as written.
  assert.deepEqual((await lookUpCedict('一起', client)).entries.map(entry => [entry.reading, entry.said]), [['yī qǐ', 'yì qǐ']]);
  assert.deepEqual((await lookUpCedict('不对', client)).entries.map(entry => [entry.reading, entry.said]), [['bù duì', 'bú duì']]);
  assert.deepEqual((await lookUpCedict('一点儿', client)).entries.map(entry => [entry.reading, entry.said]), [['yī diǎn r', 'yì diǎn r']]);
  assert.equal((await lookUpCedict('女儿', client)).entries[0].reading, 'nǚ ér');
  assert.equal((await lookUpCedict('厦门', client)).entries[0].reading, 'Xià mén');
  assert.equal((await lookUpCedict('AA制', client)).entries[0].reading, 'A A zhì');
  assert.equal((await lookUpCedict('来了', client)).entries[0].said, undefined, 'only 一 and 不 change tone');
  // A capture's spaces are not part of the headword; a word the copy lacks is "none".
  assert.equal((await lookUpCedict(' 银 行 ', client)).status, 'found');
  assert.equal((await lookUpCedict('你好', client)).status, 'none');
  assert.equal((await lookUpCedict('  ', client)).status, 'none');
  // Loading again replaces the copy rather than adding to it.
  await loadCedict(client, cedictCopy(), { exported: '2026-12-02T05:00:00Z', sha256: 'test' });
  const again = await lookUpCedict('行', client);
  assert.deepEqual([again.entries.length, again.source.exported], [2, '2026-12-02T05:00:00Z']);
});

test('a CC-CEDICT lookup on a database that cannot answer is "failed"', async () => {
  const broken = { query: async () => { throw new Error('connection refused'); } };
  assert.deepEqual(await lookUpCedict('银行', broken), { status: 'failed', entries: [], source: { url: 'https://cc-cedict.org/wiki/', exported: null }, reason: 'connection refused' });
});

test('the CC-CEDICT import refuses a file whose SHA-256 is not the pinned one, and names --repin', async () => {
  assert.throws(() => checkedCedict(Buffer.from('not the file')), /SHA-256 is .*, not the pinned 1d567b75.*--repin/);
  const file = Buffer.from('a file');
  const sha256 = createHash('sha256').update(file).digest('hex');
  assert.equal(checkedCedict(file, { sha256, downloaded: '2026-12-03' }), file, 'a file is accepted against its own pin');
  const path = join(tmpdir(), `cedict-${process.pid}.txt.gz`);
  writeFileSync(path, 'not the file');
  const run = promisify(execFile)('node', ['scripts/references-cedict.mjs', '--file', path], { env: { ...process.env, MIGRATION_DATABASE_URL: 'postgresql://nobody@127.0.0.1:1/none' } });
  await assert.rejects(run, /not the pinned 1d567b75/);
});

/**
 * A Wiktionary that serves one page's wikitext and expands templates by
 * returning the text as it is, keeping the titles it was asked.
 * @param {string} title @param {string} text @param {string[]} asked
 */
const onePage = (title, text, asked) => /** @type {typeof fetch} */ (async (_url, init) => {
  const params = new URLSearchParams(String(init?.body));
  if (params.get('action') === 'expandtemplates') return Response.json({ expandtemplates: { wikitext: params.get('text') } });
  const wanted = String(params.get('titles'));
  asked.push(wanted);
  return Response.json({ query: { pages: [wanted === title ? { title, revisions: [{ revid: 1, slots: { main: { content: text } } }] } : { title: wanted, missing: true }] } });
});

test('a Chinese character\'s glyph origin goes before each etymology, and its senses under "Definitions" are an entry', async () => {
  const text = [
    '==Translingual==', '===Han character===', '{{Han char|rn=144|rad=行}}',
    '==Chinese==', '===Glyph origin===', 'Pictogram of a crossroads.',
    '===Etymology 1===', 'From Old Chinese *ɡraːŋ.', '====Pronunciation====', '{{zh-pron|m=háng}}', '====Definitions====', '# row; line',
    '===Etymology 2===', 'Uncertain.', '====Pronunciation====', '{{zh-pron|m=xíng}}', '====Definitions====', '# to walk',
    '==Japanese==', '===Kanji===', '# go'
  ].join('\n');
  /** @type {string[]} */
  const asked = [];
  const { en } = await lookUp('行', { fetch: onePage('行', text, asked), hosts: ['en'] });
  assert.equal(en.status, 'found');
  assert.deepEqual(en.entries.map(entry => [entry.heading, entry.etymology]), [
    ['Chinese, Definitions', 'Glyph origin: Pictogram of a crossroads. From Old Chinese *ɡraːŋ.'],
    ['Chinese, Definitions', 'Glyph origin: Pictogram of a crossroads. Uncertain.']
  ], 'a Translingual or Japanese section has no such entry');
  // Another language's "Definitions" is not an entry, nor is a glyph origin outside Chinese.
  const other = await lookUp('x', { fetch: onePage('x', '==Translingual==\n===Glyph origin===\nA letter.\n===Definitions===\n# x', []), hosts: ['en'] });
  assert.equal(other.en.status, 'none');
});

databaseTest('a Chinese card reads CC-CEDICT first, then the English Wiktionary, and reads a long unlisted selection as a sentence', async t => {
  const database = await createTestDatabase(t);
  const client = new pg.Client({ connectionString: database.databaseUrl });
  await client.connect();
  database.resources.push({ close: () => client.end() });
  await loadCedict(client, cedictCopy(), { exported: '2026-12-01T05:22:39Z', sha256: 'test' });
  /** @type {string[]} */
  const hosts = [];
  // 经济's Wiktionary pages are the recorded ones, read from a copy so the run adds nothing to them; any other title finds no page.
  const cache = mkdtempSync(join(tmpdir(), 'wiktionary-'));
  t.after(() => rmSync(cache, { recursive: true, force: true }));
  cpSync(RECORDED, cache, { recursive: true });
  const references = createReferences({ database: client, cache, fetch: noPages(hosts) });
  const economy = /** @type {any} */ (await references.forSelection('「经济」', 'chinese'));
  assert.equal(economy.word, '经济', 'the brackets of a capture are not looked up');
  assert.deepEqual(economy.status, { en: 'found', cedict: 'found' });
  assert.deepEqual(economy.request.references.map((/** @type {any} */ entry) => entry.heading), ['Chinese, Noun', 'Chinese, Adjective', 'Chinese, Verb']);
  assert.match(economy.request.references[0].etymology, /borrowed from Japanese 経済/);
  assert.deepEqual(economy.request.cedict, [{ simplified: '经济', traditional: '經濟', reading: 'jīng jì', glosses: ['economy', 'economic'] }]);
  assert.deepEqual([economy.readings, economy.chinese, economy.credits.pinyin], [['jīng jì'], { han: true, reading: true }, ['https://cc-cedict.org/wiki/']]);
  assert.deepEqual(economy.sources, ['https://en.wiktionary.org/wiki/%E7%B6%93%E6%BF%9F']);
  // Two readings both go to the model; 一 and 不 are offered as said.
  const row = /** @type {any} */ (await references.forSelection('行', 'chinese'));
  assert.deepEqual([row.readings, row.status], [['háng', 'xíng'], { en: 'none', cedict: 'found' }]);
  assert.deepEqual(/** @type {any} */ (await references.forSelection('一起', 'chinese')).request.cedict[0].said, 'yì qǐ');
  // A short word CC-CEDICT lacks has no reading, which routing reads.
  const hello = /** @type {any} */ (await references.forSelection('你好', 'chinese'));
  assert.deepEqual([hello.chinese, hello.status.cedict, hello.credits.pinyin], [{ han: true, reading: false }, 'none', []]);
  assert.equal(hello.request.cedict, undefined);
  // A word in another language is not asked of CC-CEDICT, only of Wiktionary.
  const tea = /** @type {any} */ (await references.forSelection('tea', 'chinese'));
  assert.deepEqual([tea.chinese, tea.status], [{ han: false, reading: false }, { en: 'none', cedict: 'none' }]);
  // A long selection CC-CEDICT lacks, a clause mark, or a sentence's end is a sentence: nothing goes to Wiktionary.
  hosts.length = 0;
  for (const sentence of ['我今天去银行取钱', '银行，邮局', '我们走吧。'])
    assert.equal(await references.forSelection(sentence, 'chinese'), null, sentence);
  assert.deepEqual(hosts, []);
});

test('a Chinese card whose CC-CEDICT copy cannot answer still reads Wiktionary, and the failure routes', async () => {
  const broken = { query: async () => { throw new Error('connection refused'); } };
  /** @type {string[]} */
  const hosts = [];
  const found = /** @type {any} */ (await createReferences({ database: broken, fetch: noPages(hosts) }).forSelection('我今天去银行取钱', 'chinese'));
  assert.deepEqual(found.status, { en: 'none', cedict: 'failed' }, 'with no answer from the copy, a long selection is not taken for a sentence');
  assert.deepEqual([...new Set(hosts)], ['en.wiktionary.org']);
});
