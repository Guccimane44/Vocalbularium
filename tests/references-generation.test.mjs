// References and routing in generation (D385, v0.17.0 step 4): the rule, the
// forms filled from a table, and an attempt written by the default model or the
// fallback, with a fake references service, so no test reaches the network.
import test from './helpers/database.mjs';
import { test as unit } from 'node:test';
import assert from 'node:assert/strict';
import { route } from '../src/server/references/route.mjs';
import { facetFromTable, principalForms, withForms } from '../src/server/references/forms.mjs';
import { cleaned, isSentence } from '../src/server/references/index.mjs';
import { withReading } from '../src/server/references/writer.mjs';
import { joinedReading } from '../src/server/references/cedict.mjs';
import { fixture, finish, session } from './helpers/generation.mjs';
import { confirmed, useModules } from './helpers/pages.mjs';
import { randomUUID } from 'node:crypto';

/** A selection's references as the service returns them, found everywhere unless told otherwise. @param {Record<string, any>} [overrides] */
const found = (overrides = {}) => ({
  word: 'Bank',
  request: { references: [{ entry: 1, source: 'de.wiktionary.org', language: 'Deutsch', heading: 'Substantiv, f, Bänke', etymology: 'mittelhochdeutsch banc' }], thesaurus: [{ words: ['Sitzbank'] }] },
  tables: [{ article: [{ singular: ['die Bank'], plural: ['die Bänke'] }], declension: [{ Singular: { Nominativ: ['die Bank'], Genitiv: ['der Bank'], Dativ: ['der Bank'], Akkusativ: ['die Bank'] }, Plural: { Nominativ: ['die Bänke'], Genitiv: ['der Bänke'], Dativ: ['den Bänken'], Akkusativ: ['die Bänke'] } }] }],
  headings: ['Substantiv, f, Bänke'], sources: ['https://de.wiktionary.org/wiki/Bank'],
  credits: { synonyms: ['https://www.openthesaurus.de'], antonyms: [] },
  status: { de: 'found', en: 'none', openthesaurus: 'found' },
  german: { entries: true, inflected: true, table: true, synonyms: true }, foreign: { synonyms: false },
  ...overrides
});
const ALL = ['article', 'declension', 'etymology', 'synonyms', 'antonyms'];

unit('a card routes to the fallback only for a lookup it needs that found nothing or failed', () => {
  assert.deepEqual(route(ALL, found()), { fallback: false, reasons: [] });
  assert.deepEqual(route(ALL, null), { fallback: false, reasons: [] }, 'a sentence makes no lookup');
  assert.deepEqual(route(ALL, found({ german: { entries: true, inflected: true, table: false, synonyms: true } })).reasons, ['no-inflection-table']);
  assert.deepEqual(route(['etymology', 'synonyms'], found({ german: { entries: true, inflected: true, table: false, synonyms: true } })).reasons, [], 'no grammar facet asked, no table needed');
  assert.deepEqual(route(ALL, found({ german: { entries: true, inflected: false, table: false, synonyms: false } })).reasons, ['no-synonym-list'], 'an adverb needs no table');
  assert.deepEqual(route(['etymology'], found({ german: { entries: true, inflected: false, table: false, synonyms: false } })).reasons, [], 'without Synonyms asked');
  assert.deepEqual(route(ALL, found({ german: { entries: false, inflected: false, table: false, synonyms: false }, foreign: { synonyms: false } })).reasons, ['no-synonym-list'], 'a foreign word without a list');
  assert.deepEqual(route(ALL, found({ german: { entries: false, inflected: false, table: false, synonyms: false }, foreign: { synonyms: true } })).reasons, []);
  assert.deepEqual(route(ALL, found({ status: { de: 'failed', en: 'none', openthesaurus: 'found' } })).reasons, ['lookup-failed']);
  // An English card routes on WordNet: no synonym list, or no forms for a word that has them.
  const english = (/** @type {Partial<{ inflects: boolean, forms: boolean, synonyms: boolean }>} */ flags, status = { en: 'found', wordnet: 'found' }) =>
    route(['forms', 'synonyms', 'etymology'], /** @type {any} */ ({ status, english: { inflects: true, forms: true, synonyms: true, ...flags } })).reasons;
  assert.deepEqual(english({}), []);
  assert.deepEqual(english({ forms: false }), ['no-forms'], 'put up with: a verb WordNet lacks');
  assert.deepEqual(english({ inflects: false, forms: false }), [], 'a word with no forms needs none');
  assert.deepEqual(english({ synonyms: false }), ['no-synonym-list']);
  assert.deepEqual(english({}, { en: 'found', wordnet: 'failed' }), ['lookup-failed']);
  assert.deepEqual(route(['etymology'], /** @type {any} */ ({ status: { en: 'found', wordnet: 'none' }, english: { inflects: true, forms: false, synonyms: false } })).reasons, [], 'neither Forms nor Synonyms asked');
  assert.ok(isSentence('Wir saßen auf der Bank.') && !isSentence('Bank') && !isSentence('ins Gras beißen'));
  // A capture's punctuation, quotes, hashtag or emoji are dropped before a lookup; an abbreviation's period stays.
  assert.deepEqual(['Ufer,', '#Fernweh', 'ocean 🌊', '«liberté»', 'z.B.', 'ins Gras beißen'].map(cleaned), ['Ufer', 'Fernweh', 'ocean', 'liberté', 'z.B.', 'ins Gras beißen']);
});

unit('forms come from the table of the entry the core names, by the rules for alternatives', () => {
  // Keks: Wiktionary lists the bare singular first among the plurals; the standard plural is taken.
  const keks = { article: [{ singular: ['der Keks'], plural: ['die Keks', 'die Kekse'] }], declension: [{ Singular: { Nominativ: ['der Keks'], Genitiv: ['des Keks', 'des Kekses'] }, Plural: { Nominativ: ['die Keks', 'die Kekse'], Dativ: ['den Keks', 'den Keksen'] } }] };
  assert.deepEqual(facetFromTable('article', keks.article[0]), { singular: 'der Keks', plural: 'die Kekse' });
  assert.deepEqual(/** @type {any} */ (facetFromTable('declension', keks.declension[0])).rows.map((/** @type {any} */ row) => row.cells), [['der Keks', 'die Kekse'], ['des Keks', '—'], ['—', 'den Keksen']]);
  // übersetzen: the entry's heading names the conjugation; without one, the core's "separable".
  const conjugations = [{ Präsens: { ich: ['übersetze'] } }, { Präsens: { ich: ['setze über'] } }];
  const tables = [{ conjugation: conjugations }, { conjugation: conjugations }, { conjugation: conjugations }];
  const headings = ['Verb, untrennbar', 'Verb, trennbar', 'Verb'];
  const conjugated = (/** @type {number} */ entry, /** @type {boolean | undefined} */ separable) =>
    /** @type {any} */ (withForms({ core: { language: 'Deutsch', entry, ...(separable === undefined ? {} : { separable }) }, facets: { conjugation: 'the model\'s' } }, { tables, headings }, ['conjugation']).reply).facets.conjugation;
  assert.deepEqual(conjugated(1).rows[0].cells, ['übersetze']);
  assert.deepEqual(conjugated(2).rows[0].cells, ['setze über']);
  assert.deepEqual(conjugated(3, true).rows[0].cells, ['setze über']);
  assert.equal(conjugated(3), 'the model\'s', 'with neither, the model\'s forms stay');
  // A table with nothing in it is never filled, and a foreign card never is.
  assert.equal(facetFromTable('declension', { Singular: {}, Plural: {} }), undefined);
  const foreign = withForms({ core: { language: 'Englisch', entry: 1 }, facets: {} }, { tables: [keks], headings: ['x'] }, ['article']);
  assert.deepEqual(foreign.filled, []);
  // Where Wiktionary lists several forms, the model's own is kept when it is one of them (step 5).
  const filledWith = (/** @type {any} */ table, /** @type {string} */ facet, /** @type {any} */ own) =>
    withForms({ core: { language: 'Deutsch', entry: 1 }, facets: own === undefined ? {} : { [facet]: own } }, { tables: [table], headings: ['x'] }, [facet]);
  const maedchen = { article: [{ singular: ['das Mädchen'], plural: ['die Mädchen', 'die Mädchens'] }] };
  assert.equal(filledWith(maedchen, 'article', { singular: 'das Mädchen', plural: 'die Mädchen' }).reply.facets.article.plural, 'die Mädchen');
  assert.equal(filledWith(keks, 'article', { singular: 'der Keks', plural: 'die Kekses' }).reply.facets.article.plural, 'die Kekse', 'a form Wiktionary lacks is replaced');
  const chaiselongue = { article: [{ singular: ['die Chaiselongue'], plural: ['die Chaiselonguen', 'die Chaiselongues'] }, { singular: ['das Chaiselongue'], plural: ['die Chaiselonguen', 'die Chaiselongues'] }] };
  assert.deepEqual(filledWith(chaiselongue, 'article', { singular: 'das Chaiselongue', plural: 'die Chaiselongues' }).reply.facets.article, { singular: 'das Chaiselongue', plural: 'die Chaiselongues' }, 'the gender the model agrees with');
  const verbleichen = { conjugation: [{ Präteritum: { ich: ['verbleichte'] } }, { Präteritum: { ich: ['verblich'] } }] };
  assert.deepEqual(filledWith(verbleichen, 'conjugation', { columns: ['Präteritum'], rows: [{ label: 'ich', cells: ['verblich'] }] }).reply.facets.conjugation.rows[0].cells, ['verblich'], 'the conjugation the model agrees with');
  // A facet the model left out stays out; Wiktionary's "none" or "–" takes one away.
  const lila = { declension: [{ Maskulinum: { 'stark Nominativ': ['lilaner'] } }] };
  assert.deepEqual(filledWith(lila, 'declension', undefined).reply.facets, {});
  assert.deepEqual(filledWith({ comparison: 'none' }, 'comparison', { positive: 'haushoch', comparative: 'haushöher', superlative: 'am haushöchsten' }).reply.facets, {});
  const ocker = filledWith({ comparison: [{ positive: ['ocker'], comparative: ['–'], superlative: ['am –'] }] }, 'comparison', { positive: 'ocker', comparative: 'ockerer', superlative: 'am ockersten' });
  assert.deepEqual([ocker.reply.facets, ocker.filled], [{}, ['comparison']]);
  // A reflexive verb that Wiktionary conjugates bare keeps the model's forms.
  const own = { columns: ['Präsens'], rows: [{ label: 'ich', cells: ['schnäuze mich'] }] };
  assert.equal(filledWith({ conjugation: [{ Präsens: { ich: ['schnäuze'] } }] }, 'conjugation', own).reply.facets.conjugation, own);
  // Each entry's principal forms reach the request, for the grammar tip to check its points against.
  assert.equal(principalForms({ declension: [{ Singular: { Nominativ: ['der Tisch'], Genitiv: ['des Tischs', 'des Tisches'] }, Plural: { Nominativ: ['die Tische'], Dativ: ['den Tischen'] } }] }),
    'der Tisch, mehrere Formen; Plural: die Tische, den Tischen', 'a cell with two forms shows neither');
  assert.equal(principalForms({ declension: [{ Singular: { Nominativ: ['das Mädchen'] }, Plural: { Nominativ: ['die Mädchen', 'die Mädchens'] } }] }), 'das Mädchen; Plural: mehrere Formen');
  assert.equal(principalForms({ conjugation: [{ Präsens: { ich: ['flechte'], du: ['flichtst'], 'er/sie/es': ['flicht'] }, Präteritum: { ich: ['flocht'] }, Perfekt: { 'er/sie/es': ['hat geflochten'] } }] }),
    'ich flechte, du flichtst, er/sie/es flicht; Präteritum: ich flocht; Perfekt: er/sie/es hat geflochten');
  // Two conjugations are merged: where they differ, neither is shown.
  assert.equal(principalForms({ conjugation: [{ Präsens: { ich: ['verbleiche'] }, Präteritum: { ich: ['verbleichte'] } }, { Präsens: { ich: ['verbleiche'] }, Präteritum: { ich: ['verblich'] } }] }),
    'ich verbleiche; Präteritum: ich mehrere Formen');
  assert.equal(principalForms({ comparison: [{ positive: ['ocker'], comparative: ['–'], superlative: ['am –'] }], declension: 'none' }), 'keine Steigerung | undekliniert');
  assert.equal(principalForms(null), null);
  // The core's "entry" and "separable" never reach the stored card.
  assert.deepEqual(Object.keys(withForms({ core: { language: 'Deutsch', entry: 0, separable: true, key: 'x' }, facets: {} }, { tables: [], headings: [] }, []).reply.core), ['language', 'key']);
});

/** A German reply for Bank: the model's own forms, which the table replaces. @param {Record<string, unknown>} [facets] */
const reply = (facets = {}) => ({ core: { kind: 'word', language: 'Deutsch', key: 'Bank', gramRole: 'noun', meanings: ['Sitzgelegenheit'], entry: 1 },
  facets: { article: { singular: 'der Bank', plural: 'die Banks' }, etymology: { origins: ['Mittelhochdeutsch'], text: 'Von mittelhochdeutsch banc.' }, synonyms: ['Sitzbank'], ...facets } });

/** @param {{ model: string, replies?: (() => unknown)[] }} options */
function provider({ model, replies = [] }) {
  const requests = /** @type {any[]} */ ([]);
  return { model, requests, generate: async (/** @type {any} */ request) => { requests.push(request); const next = replies.shift(); return next ? next() : reply(); } };
}

/** A capture of Bank on a German module with the given facets, and what it stored. @param {import('node:test').TestContext} t @param {any} references @param {any} main @param {any} fallback */
async function captured(t, references, main, fallback, facets = ['article', 'synonyms', 'etymology']) {
  const { store, generation, capture } = await fixture(t, main, [], { references: { forSelection: async () => references }, fallback });
  await useModules(store, ['german']);
  const deck = await store.deck((await store.snapshot()).id);
  await store.saveDeck('german', { deck: { ...deck, modules: [deck.modules[0], { id: 'g', type: 'german', facets }] } });
  const page = await capture('Bank');
  await finish(store, generation);
  const german = (await store.page(page.id)).components.find(component => component.moduleType === 'german');
  return { store, page, german, records: await store.generationRecords(page.id) };
}

test('a card whose lookups found everything is written by the default model from its references, with its forms from the table', async t => {
  const main = provider({ model: 'claude-haiku-5-5' }), fallback = provider({ model: 'gemini-4-argon' });
  const { german, records } = await captured(t, found(), main, fallback);
  assert.equal(fallback.requests.length, 0);
  assert.deepEqual(main.requests[0].references, found().request, 'the references go into the request');
  assert.equal(german?.status, 'completed');
  const text = JSON.stringify(german?.content);
  // The stored article, with the main key highlighted as every card has it.
  assert.match(text, /die ==Bank== · die Bänke/);
  assert.doesNotMatch(text, /die Banks/, 'the table replaced the model\'s plural');
  const record = /** @type {any} */ (Object.values(records)[0]);
  assert.equal(record.article.model, 'claude-haiku-5-5');
  assert.deepEqual(record.article.sources, ['https://de.wiktionary.org/wiki/Bank']);
  assert.deepEqual(record.synonyms.sources, ['https://de.wiktionary.org/wiki/Bank', 'https://www.openthesaurus.de']);
  assert.equal(record.core.sources, undefined);
  // The page payload carries each facet's sources for its credit link, the core's none.
  assert.deepEqual(german?.sources, { article: ['https://de.wiktionary.org/wiki/Bank'], synonyms: ['https://de.wiktionary.org/wiki/Bank', 'https://www.openthesaurus.de'], etymology: ['https://de.wiktionary.org/wiki/Bank'] });
});

test('a card whose table is missing goes to the fallback; a failed fallback is tried once more on the default model', async t => {
  const missing = found({ tables: [null], german: { entries: true, inflected: true, table: false, synonyms: true } });
  const main = provider({ model: 'claude-haiku-5-5' }), fallback = provider({ model: 'gemini-4-argon' });
  const routed = await captured(t, missing, main, fallback);
  assert.equal(fallback.requests.length, 1);
  assert.equal(main.requests.length, 0);
  assert.equal(/** @type {any} */ (Object.values(routed.records)[0]).core.model, 'gemini-4-argon');
  assert.match(JSON.stringify(routed.german?.content), /die Banks/, 'with no table, the model\'s forms stay');

  const failing = provider({ model: 'gemini-4-argon', replies: [() => { throw Object.assign(new Error('timeout'), { code: 'provider_timeout' }); }] });
  const second = provider({ model: 'claude-haiku-5-5' });
  const retried = await captured(t, missing, second, failing);
  assert.equal(failing.requests.length, 1);
  assert.equal(second.requests.length, 1);
  assert.deepEqual(second.requests[0].references, missing.request, 'the default model gets the same references');
  assert.equal(/** @type {any} */ (Object.values(retried.records)[0]).core.model, 'claude-haiku-5-5');
});

test('an etymology written empty when it should be left out is dropped, not a reason to refuse the card', async t => {
  const main = provider({ model: 'claude-haiku-5-5', replies: [() => reply({ etymology: { origins: [], text: '' } })] });
  const { german, records } = await captured(t, found(), main, null);
  assert.equal(german?.status, 'completed');
  assert.equal(/** @type {any} */ (Object.values(records)[0]).etymology, undefined);
});

test('without a references service, a card is written as before', async t => {
  const main = provider({ model: 'claude-haiku-5-5' });
  const { store, generation, capture } = await fixture(t, main, ['german']);
  await capture('Bank');
  await finish(store, generation);
  assert.equal(main.requests[0].references, undefined);
  assert.ok((await store.pendingAttempts(session)).length === 0);
});

test("a facet's own Retry looks the selection up again and routes by what it finds now", async t => {
  // The first lookup finds everything; the Retry's finds no synonym list, so it goes to the fallback.
  const answers = [found(), found({ german: { entries: true, inflected: true, table: true, synonyms: false } })];
  let lookups = 0;
  const references = { forSelection: async () => { lookups++; return answers.shift() ?? found(); } };
  const main = provider({ model: 'claude-haiku-5-5' });
  const fallback = provider({ model: 'gemini-4-argon', replies: [() => ({ facets: { synonyms: ['Sitzgelegenheit'] } })] });
  const { store, generation, capture } = await fixture(t, main, [], { references, fallback });
  await useModules(store, ['german']);
  const deck = await store.deck((await store.snapshot()).id);
  await store.saveDeck('german', { deck: { ...deck, modules: [deck.modules[0], { id: 'g', type: 'german', facets: ['article', 'synonyms', 'etymology'] }] } });
  const page = await capture('Bank');
  await finish(store, generation);
  const german = async () => /** @type {any} */ ((await store.page(page.id)).components.find(component => component.moduleType === 'german'));
  const result = await confirmed(store, randomUUID(), { pageId: page.id, target: { scope: 'facet', componentId: (await german()).id, facet: 'synonyms' }, session });
  await generation.start(page.id, result.attemptIds);
  await finish(store, generation);
  assert.equal(lookups, 2, 'the Retry looked the selection up again');
  assert.equal(fallback.requests.length, 1, 'and went to the fallback, since its synonym list is missing now');
  assert.deepEqual(fallback.requests[0].references, found().request, 'with the references it found');
  assert.match(JSON.stringify((await german()).content), /Sitzgelegenheit/);
  const record = /** @type {any} */ (Object.values(await store.generationRecords(page.id))[0]);
  assert.equal(record.synonyms.model, 'gemini-4-argon', 'the Retry records the model that wrote the facet');
  assert.equal(record.article.model, 'claude-haiku-5-5', 'the other parts keep theirs');
});

/** An English card's references: WordNet's senses of mouse, and the Wiktionary page of its English entry. */
const englishFound = () => ({
  word: 'mouse',
  request: { references: [{ entry: 1, source: 'en.wiktionary.org', language: 'English', heading: 'English, Noun', etymology: 'From Old English mūs.' }],
    wordnet: [{ lemma: 'mouse', partOfSpeech: 'noun', forms: ['mice'], senses: [{ gloss: 'a small rodent', synonyms: [] }, { gloss: 'a hand-operated pointing device', synonyms: ['computer mouse'] }] }] },
  tables: [null], headings: ['English, Noun'], sources: ['https://en.wiktionary.org/wiki/mouse'],
  credits: { synonyms: ['https://en-word.net'], antonyms: [] },
  status: { en: 'found', wordnet: 'found' }, english: { inflects: true, forms: true, synonyms: true }
});

test('an English card is looked up as English and credits WordNet for its synonyms', async t => {
  /** @type {string[]} */
  const modules = [];
  const main = provider({ model: 'claude-haiku-5-5', replies: [() => ({
    core: { kind: 'word', language: 'English', key: 'mouse', gramRole: 'noun', formsWord: 'mouse', meanings: ['a pointing device'], entry: 1 },
    facets: { synonyms: ['computer mouse'], etymology: { origins: ['Old English'], text: 'From Old English mūs.' }, forms: { word: 'mouse', plural: 'mice' } } })] });
  const references = { forSelection: async (/** @type {string} */ _key, /** @type {string} */ module) => { modules.push(module); return englishFound(); } };
  const { store, generation, capture } = await fixture(t, main, [], { references });
  await useModules(store, ['english']);
  const page = await capture('mouse');
  await finish(store, generation);
  assert.deepEqual(modules, ['english'], 'the service is told which module the card is for');
  assert.deepEqual(main.requests[0].references, englishFound().request, 'WordNet\'s senses go into the request beside the entries');
  const english = /** @type {any} */ ((await store.page(page.id)).components.find(component => component.moduleType === 'english'));
  assert.equal(english?.status, 'completed');
  assert.deepEqual(english.sources.synonyms, ['https://en.wiktionary.org/wiki/mouse', 'https://en-word.net']);
  assert.deepEqual(english.sources.etymology, ['https://en.wiktionary.org/wiki/mouse']);
  assert.equal(english.sources.forms, undefined, 'no form came from a table');
});

unit('a Chinese card routes only when a word in Chinese characters has no CC-CEDICT reading and Pinyin is asked', () => {
  const chinese = (/** @type {Partial<{ han: boolean, reading: boolean }>} */ flags, facets = ['pinyin', 'etymology'], status = { en: 'found', cedict: 'found' }) =>
    route(facets, /** @type {any} */ ({ status, chinese: { han: true, reading: true, ...flags } })).reasons;
  assert.deepEqual(chinese({}), []);
  assert.deepEqual(chinese({ reading: false }), ['no-reading'], 'a word CC-CEDICT does not list');
  assert.deepEqual(chinese({ reading: false }, ['etymology']), [], 'Pinyin not asked');
  assert.deepEqual(chinese({ han: false, reading: false }), [], 'tea on a Chinese card has no Pinyin');
  assert.deepEqual(chinese({}, ['pinyin'], { en: 'failed', cedict: 'found' }), ['lookup-failed'], 'a failed Wiktionary lookup routes');
  assert.deepEqual(chinese({ reading: false }, ['pinyin'], { en: 'none', cedict: 'failed' }), ['lookup-failed', 'no-reading']);
});

unit("a Chinese card's Pinyin takes CC-CEDICT's one reading, written as one word", () => {
  assert.deepEqual(['yín háng', 'hé àn', 'yì diǎn r', 'Xià mén', 'nǚ ér', 'xíng'].map(joinedReading), ['yínháng', "hé'àn", 'yìdiǎnr', 'Xiàmén', "nǚ'ér", 'xíng']);
  const chineseReply = (/** @type {string} */ text, /** @type {string} */ pinyin) => ({ core: { kind: 'word', language: '中文', key: text, meanings: ['银行'] }, facets: { pinyin: [{ text, pinyin }] } });
  const references = (/** @type {string} */ word, /** @type {string[]} */ readings) => /** @type {any} */ ({ word, readings });
  const one = withReading(chineseReply('银行', 'yínhàng'), references('银行', ['yín háng']));
  assert.deepEqual([one.filled, one.reply.facets.pinyin], [true, [{ text: '银行', pinyin: 'yínháng' }]]);
  assert.equal(withReading(chineseReply('一点儿', 'yīdiǎnr'), references('一点儿', ['yì diǎn r'])).reply.facets.pinyin[0].pinyin, 'yìdiǎnr', 'the reading as said');
  // Left to the model: several readings, no reading, a line that is not the selection, a Latin letter, no Pinyin.
  assert.equal(withReading(chineseReply('行', 'háng'), references('行', ['háng', 'xíng'])).filled, false);
  assert.equal(withReading(chineseReply('你好', 'nǐhǎo'), references('你好', [])).filled, false);
  assert.equal(withReading(chineseReply('银行卡', 'yínhángkǎ'), references('银行', ['yín háng'])).filled, false);
  assert.equal(withReading(chineseReply('AA制', 'AA zhì'), references('AA制', ['A A zhì'])).filled, false);
  assert.equal(withReading({ core: {}, facets: { etymology: {} } }, references('银行', ['yín háng'])).filled, false);
  assert.equal(withReading(chineseReply(' 银 行', 'yínhàng'), references('银行', ['yín háng'])).filled, true, 'spaces in the line do not count');
});

/** A Chinese card's references: CC-CEDICT's one reading of 银行, and its English Wiktionary page. */
const chineseFound = () => ({
  word: '银行',
  request: { references: [{ entry: 1, source: 'en.wiktionary.org', language: 'Chinese', heading: 'Chinese, Noun', etymology: 'Borrowed from Japanese 銀行 (ginkō).' }],
    cedict: [{ simplified: '银行', traditional: '銀行', reading: 'yín háng', glosses: ['bank'] }] },
  tables: [null], headings: ['Chinese, Noun'], sources: ['https://en.wiktionary.org/wiki/%E9%8A%80%E8%A1%8C'],
  credits: { synonyms: [], antonyms: [], pinyin: ['https://cc-cedict.org/wiki/'] },
  status: { en: 'found', cedict: 'found' }, chinese: { han: true, reading: true }, readings: ['yín háng']
});

test("a Chinese card's Pinyin comes from CC-CEDICT and is credited to it; its etymology to Wiktionary", async t => {
  /** @type {string[]} */
  const modules = [];
  const main = provider({ model: 'claude-haiku-5-5', replies: [() => ({
    core: { kind: 'word', language: '中文', key: '银行', meanings: ['经营存款、贷款等业务的金融机构'], entry: 1 },
    facets: { pinyin: [{ text: '银行', pinyin: 'yínhàng' }], etymology: { origins: ['日语'], text: '借自日语「銀行」。' } } })] });
  const references = { forSelection: async (/** @type {string} */ _key, /** @type {string} */ module) => { modules.push(module); return chineseFound(); } };
  const { store, generation, capture } = await fixture(t, main, [], { references });
  await useModules(store, ['chinese']);
  const page = await capture('银行');
  await finish(store, generation);
  assert.deepEqual(modules, ['chinese']);
  assert.deepEqual(main.requests[0].references, chineseFound().request, "CC-CEDICT's entries go into the request beside Wiktionary's");
  const chinese = /** @type {any} */ ((await store.page(page.id)).components.find(component => component.moduleType === 'chinese'));
  assert.equal(chinese?.status, 'completed');
  assert.match(JSON.stringify(chinese.content ?? chinese), /yínháng/, "the model's wrong tone is replaced by CC-CEDICT's reading");
  assert.doesNotMatch(JSON.stringify(chinese.content ?? chinese), /yínhàng/);
  assert.deepEqual(chinese.sources.pinyin, ['https://cc-cedict.org/wiki/']);
  assert.deepEqual(chinese.sources.etymology, ['https://en.wiktionary.org/wiki/%E9%8A%80%E8%A1%8C']);
});
