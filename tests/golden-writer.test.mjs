// The golden runs' writer while Go is off (v0.17.0 step 9): GOLDEN_MODEL=claude-code/<model>
// writes cards through headless Claude Code, never OpenCode, with no fallback, so a card
// that would route is written by the same model and its route recorded. Against a fake
// `claude`, as the judge's adapter is tested in tests/judge.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { goldenWriter } from '../scripts/claude-code.mjs';
import { runCard } from '../scripts/golden-card.mjs';
import { routeCount, routedIds } from '../scripts/references-bench.mjs';
import { moduleSet } from '../scripts/golden-sets.mjs';

/** A fake `claude` that records what it was given and answers with `card` as Claude Code's JSON result. @param {unknown} card */
async function fakeClaude(card) {
  const folder = await mkdtemp(join(tmpdir(), 'golden-claude-'));
  const command = join(folder, 'claude');
  await writeFile(command, `#!${process.execPath}
const fs = require('node:fs');
const stdin = fs.readFileSync(0, 'utf8');
fs.writeFileSync(${JSON.stringify(join(folder, 'seen.json'))}, JSON.stringify({ args: process.argv.slice(2), stdin }));
process.stdout.write(${JSON.stringify(JSON.stringify({ is_error: false, result: JSON.stringify(card), total_cost_usd: 0.003 }))});
`);
  await chmod(command, 0o755);
  return { command, folder: join(folder, 'empty'), seen: async () => JSON.parse(await readFile(join(folder, 'seen.json'), 'utf8')) };
}

/** English references for mouse with no synonym list anywhere, so the card would route. */
const mouse = () => ({
  word: 'mouse',
  request: { references: [{ entry: 1, source: 'en.wiktionary.org', language: 'English', heading: 'English, Noun', etymology: 'From Old English mūs.' }],
    wordnet: [{ lemma: 'mouse', partOfSpeech: 'noun', forms: ['mice'], senses: [{ gloss: 'a small rodent', synonyms: [] }] }] },
  tables: [null], headings: ['English, Noun'], sources: ['https://en.wiktionary.org/wiki/mouse'],
  credits: { synonyms: [], antonyms: [] },
  status: { en: 'found', wordnet: 'found' }, english: { inflects: true, forms: true, synonyms: false }
});

const card = { core: { kind: 'word', language: 'English', key: 'mouse', gramRole: 'noun', formsWord: 'mouse', meanings: ['a small rodent'], entry: 1 },
  facets: { etymology: { origins: ['Old English'], text: 'From Old English mūs.' }, forms: { word: 'mouse', plural: 'mice' } } };

test('GOLDEN_MODEL=claude-code/… writes through Claude Code under its own name; anything else needs OpenCode', () => {
  const claude = goldenWriter({ GOLDEN_MODEL: 'claude-code/claude-haiku-5-5', CLAUDE_CODE_OAUTH_TOKEN: 'test-only' });
  assert.deepEqual([claude.viaClaude, claude.service, claude.model, claude.provider.model], [true, 'Claude Code', 'claude-code/claude-haiku-5-5', 'claude-haiku-5-5'],
    'the run records claude-code/, so it stays apart from the same model on Go');
  assert.throws(() => goldenWriter({ GOLDEN_MODEL: 'claude-code/claude-haiku-5-5' }), /CLAUDE_CODE_OAUTH_TOKEN/, 'without the token the run stops before its first card');
  assert.throws(() => goldenWriter({}), /GOLDEN_MODEL=claude-code\/claude-haiku-5-5/, 'without a Go key the error names the way through Claude Code');
  const go = goldenWriter({ OPENCODE_API_KEY: 'test-only', GOLDEN_MODEL: 'gemini-4-argon' });
  assert.deepEqual([go.viaClaude, go.service, go.model], [false, 'OpenCode Go', 'gemini-4-argon']);
});

test('an English golden card is written by Haiku through Claude Code, with its references, and a route it would take is kept', async t => {
  const fake = await fakeClaude(card);
  const { provider } = goldenWriter({ GOLDEN_MODEL: 'claude-code/claude-haiku-5-5', CLAUDE_CODE_OAUTH_TOKEN: 'test-only' }, { command: fake.command, folder: fake.folder });
  // Go is off: nothing may reach OpenCode, so any request over fetch fails the test.
  t.mock.method(globalThis, 'fetch', async (/** @type {unknown} */ url) => { throw new Error(`no request expected, got ${url}`); });
  const references = { forSelection: async (/** @type {string} */ key, /** @type {string} */ module) => (key === 'mouse' && module === 'english' ? mouse() : null) };
  const result = await runCard({ provider, input: { id: 'mouse', key: 'mouse', context: 'A mouse ran across the kitchen floor.' }, type: 'english', language: 'en', sample: 1, sessionId: 'session', references, fallback: null });
  assert.equal(result.error, undefined, result.error);
  assert.deepEqual(result.references.reasons, ['no-synonym-list'], 'the route generation would take is recorded');
  assert.equal(result.references.model, 'claude-haiku-5-5', 'and the card is written by the same model, not a fallback');
  assert.ok(result.facets.includes('etymology'));
  const seen = await fake.seen();
  assert.equal(seen.args[seen.args.indexOf('--model') + 1], 'claude-haiku-5-5');
  const request = JSON.parse(seen.stdin);
  assert.equal(request.wordnet[0].lemma, 'mouse', 'WordNet\'s entries go to the model');
  assert.equal(request.references[0].heading, 'English, Noun', 'and the Wiktionary entries');
});

/** Chinese references for 银行: CC-CEDICT's one reading and its English Wiktionary entry; with `listed` false, CC-CEDICT has no entry. */
const yinhang = (listed = true) => ({
  word: '银行',
  request: { references: [{ entry: 1, source: 'en.wiktionary.org', language: 'Chinese', heading: 'Chinese, Noun', etymology: 'Borrowed from Japanese 銀行 (ginkō).' }],
    cedict: listed ? [{ simplified: '银行', traditional: '銀行', reading: 'yín háng', glosses: ['bank'] }] : [] },
  tables: [null], headings: ['Chinese, Noun'], sources: ['https://en.wiktionary.org/wiki/%E9%8A%80%E8%A1%8C'],
  credits: { synonyms: [], antonyms: [], ...(listed ? { pinyin: ['https://cc-cedict.org/wiki/'] } : {}) },
  status: { en: 'found', cedict: listed ? 'found' : 'none' }, chinese: { han: true, reading: listed }, readings: listed ? ['yín háng'] : []
});

/** Haiku's 银行 card, with the wrong tone on 行. */
const bank = { core: { kind: 'word', language: '中文', key: '银行', meanings: ['经营存款、贷款等业务的金融机构'], entry: 1 },
  facets: { pinyin: [{ text: '银行', pinyin: 'yínhàng' }], etymology: { origins: ['日语'], text: '借自日语「銀行」。' } } };

test('a Chinese golden card is written through Claude Code from CC-CEDICT, its Pinyin filled by code and scored as filled', async t => {
  const fake = await fakeClaude(bank);
  const { provider } = goldenWriter({ GOLDEN_MODEL: 'claude-code/claude-haiku-5-5', CLAUDE_CODE_OAUTH_TOKEN: 'test-only' }, { command: fake.command, folder: fake.folder });
  t.mock.method(globalThis, 'fetch', async (/** @type {unknown} */ url) => { throw new Error(`no request expected, got ${url}`); });
  const item = moduleSet('chinese').items.find(each => each.id === 'yinhang');
  assert.ok(item, 'the golden set has 银行');
  const write = async (/** @type {boolean} */ listed) => runCard({ provider, input: { id: item.id, key: item.key, split: item.split }, type: 'chinese', language: 'en', sample: 1, sessionId: 'session',
    references: { forSelection: async (/** @type {string} */ key, /** @type {string} */ module) => (key === '银行' && module === 'chinese' ? yinhang(listed) : null) }, fallback: null });

  const result = await write(true);
  assert.equal(result.error, undefined, result.error);
  assert.deepEqual([result.references.reasons, result.references.filled, result.references.lookups], [[], ['pinyin'], { en: 'found', cedict: 'found' }]);
  assert.deepEqual(result.json.facets.pinyin, [{ text: '银行', pinyin: 'yínháng' }], "the run file keeps the card as filled, CC-CEDICT's reading in place of Haiku's");
  const request = JSON.parse((await fake.seen()).stdin);
  assert.equal(request.cedict[0].reading, 'yín háng', "CC-CEDICT's entries go to the model");
  const [score] = moduleSet('chinese').score({ results: [result] }).scores.filter(each => each.facet === 'pinyin');
  assert.deepEqual([score.word, score.verdict], ['银行', 'pass'], 'golden:score rates the filled Pinyin against the reference');

  const unlisted = await write(false);
  assert.deepEqual([unlisted.references.reasons, unlisted.references.model, unlisted.references.filled], [['no-reading'], 'claude-haiku-5-5', []],
    'a word CC-CEDICT does not list would route, and is written by the same model, its Pinyin left as written');
  const [kept] = moduleSet('chinese').score({ results: [unlisted] }).scores.filter(each => each.facet === 'pinyin');
  assert.equal(kept.verdict, 'fail', "Haiku's own yínhàng is scored as written");
  assert.deepEqual(routeCount({ results: [result, unlisted] }), { cards: 1, of: 2, keys: 1, reasons: { 'no-reading': 1 } });
});

test('a run counts the cards and keys that would route, by reason', () => {
  const result = (/** @type {string} */ id, /** @type {number} */ sample, /** @type {string[]} */ reasons) => ({ id, sample, references: { reasons } });
  const run = { results: [result('mouse', 1, ['no-synonym-list']), result('mouse', 2, ['no-synonym-list']), result('put-up-with', 1, ['no-forms', 'no-synonym-list']), result('hope', 1, []), { id: 'gone', sample: 1, error: 'timeout' }] };
  assert.deepEqual(routeCount(run), { cards: 3, of: 5, keys: 2, reasons: { 'no-synonym-list': 3, 'no-forms': 1 } });
  assert.deepEqual(routedIds(run), ['mouse', 'put-up-with']);
});

test('the bench takes --module english and chinese, and refuses what it cannot run before writing anything', () => {
  const bench = (/** @type {string[]} */ args, /** @type {Record<string, string>} */ env = {}) =>
    spawnSync(process.execPath, ['scripts/references-bench.mjs', ...args], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...env } });
  const claude = { GOLDEN_MODEL: 'claude-code/claude-haiku-5-5', CLAUDE_CODE_OAUTH_TOKEN: 'test-only' };
  assert.match(bench(['a', '--module', 'computer-science'], claude).stderr, /--module is one with references: german or english or chinese/);
  assert.match(bench(['b', '--module', 'english', '--routed', 'x.json'], claude).stderr, /run A already writes the routed cards/);
  assert.match(bench(['a', '--module', 'english']).stderr, /GOLDEN_MODEL=claude-code/);
  assert.match(bench(['b', '--module', 'chinese', '--routed', 'x.json'], claude).stderr, /run A already writes the routed cards/);
  assert.match(bench(['a', '--module', 'chinese']).stderr, /GOLDEN_MODEL=claude-code/);
  for (const module of ['english', 'chinese']) assert.ok(moduleSet(module).items.length > 0, `${module} has a golden set for the bench to read`);
});
