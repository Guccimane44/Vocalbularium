// The reference lookups of v0.17.0 step 3b, on recorded Wiktionary responses:
// no test reaches the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { USER_AGENT, lookUp, plain } from '../src/server/references/wiktionary.mjs';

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
    // A page is asked for by the selection, its Flexion page, or the page Wiktionary points to;
    // an expansion sends back only text Wiktionary gave.
    if (request.params.action === 'query') assert.ok(['Bank', 'Flexion:Bank', '经济', '經濟'].includes(request.params.titles), request.params.titles);
    else assert.equal(request.params.action, 'expandtemplates');
  }
  assert.ok(sent.length >= 4);
});

test('expanded wiki markup becomes plain text', () => {
  assert.equal(plain('From <span class="etyl">[[w:Old English|Old English]][[Category:English terms derived from Old English|BANK]]</span> <i>[[:banc#Old&#95;English|banc]]</i> &#42;bankô.'), 'From Old English banc *bankô.');
  assert.equal(plain('<div class="interproject-box"><div>[[File:Wikipedia-logo-v2.svg|x40px]]Wikipedia has an article on:</div></div>Various origins.'), 'Various origins.');
});
