// The step 5 report's arithmetic (v0.17.0, docs/plans/v0.17.0/05-measure.md):
// each part rated by the check fit for it, the rates, the spread between
// samples, the bar, and the routes, on a small recorded run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measuresOf, routes, summarise, verdictsOf } from '../scripts/references-report.mjs';
import { rubricOf } from '../scripts/judge.mjs';
import { remaining, routedIds } from '../scripts/references-bench.mjs';

/** A run card: its id, sample, split and shown facets, written by `model`, routed for `reasons`. */
const card = (id, sample, { split = 'test', facets = ['article', 'etymology', 'synonyms', 'antonyms'], checks = [], model = 'haiku', reasons = [], language = 'Deutsch', error, antonyms = true } = {}) => ({
  id, sample, split, parent: 'german', key: id, facets, checks, cost: model === 'argon' ? 0.004 : 0.001, ms: 2000,
  ...(error ? { error } : { json: { core: { language, key: id } } }),
  references: { model, reasons, lists: { synonyms: true, antonyms } } });
/** A judge result: every criterion pass but the ones given, the facets criterion naming `named`. */
const judged = (id, sample, verdicts = {}, named = []) => ({ id, sample, verdict: 'pass',
  scores: ['sense', 'german', 'facets', 'examples', 'etymology', 'simple-translation', 'grammar-teacher'].map(criterion => ({ criterion, verdict: verdicts[criterion] ?? 'pass', reason: '', ...(criterion === 'facets' ? { facets: named } : {}) })) });

test('each part is rated by its own check: the scorer, a content check, the judge, or the facets the judge names', () => {
  const run = { model: 'haiku', results: [
    card('bank', 1), card('bank', 2, { checks: [{ part: 'etymology', check: 'origins-in-entry' }] }), card('ufer', 1, { error: 'timeout' }) ] };
  const score = { scores: [{ id: 'bank', sample: 1, facet: 'article', verdict: 'fail' }, { id: 'bank', sample: 2, facet: 'article', verdict: 'unscored' }] };
  const judge = [judged('bank', 1, { facets: 'weak', etymology: 'fail' }, ['antonyms']), judged('bank', 2, { etymology: 'pass' })];
  const { verdicts, unusable } = verdictsOf(run, score, judge);
  const of = (sample, part) => verdicts.find(each => each.sample === sample && each.part === part);
  assert.deepEqual([of(1, 'article').verdict, of(1, 'article').by], ['fail', 'scorer']);
  assert.equal(of(2, 'article'), undefined, 'an unscored facet is not rated');
  assert.deepEqual([of(1, 'etymology').verdict, of(2, 'etymology').verdict, of(2, 'etymology').by], ['fail', 'fail', 'check'], 'a failed check fails the part whatever the judge says');
  assert.deepEqual([of(1, 'antonyms').verdict, of(1, 'synonyms').verdict], ['weak', 'pass'], 'only the facet the judge names takes the facets verdict');
  assert.equal(of(1, 'examples'), undefined, 'a facet the card does not show is not rated');
  assert.ok(of(1, 'meaning') && of(1, 'german'), 'meaning and German are rated on every judged card');
  assert.deepEqual(unusable, [{ id: 'ufer', sample: 1, split: 'test', error: 'timeout' }]);
  assert.equal(verdictsOf({ results: [card('bank', 1)] }, null, null).verdicts.length, 0, 'without a judge, only the scorer rates');
  assert.match(verdictsOf({ results: [card('bank', 1)] }, null, []).unusable[0].error, /not judged/, 'a card the judge has no result for is unusable');
});

test('a part meets the bar on the test split at no more than 2% fail and 10% weak, with samples within 5 points', () => {
  // 100 cards per sample over three samples; sample 3 has two more fails.
  const many = (sample, fails, weaks, split = 'test') => Array.from({ length: 100 }, (_, index) => ({ id: `k${index}`, sample, split, part: 'synonyms', by: 'judge',
    verdict: index < fails ? 'fail' : index < fails + weaks ? 'weak' : 'pass' }));
  const [row] = summarise([...many(1, 1, 8), ...many(2, 1, 8), ...many(3, 3, 8)]);
  assert.deepEqual([row.cards, row.samples, row.fails, row.fail, row.weak, row.spread], [300, 3, 5, 1.7, 8, { fail: 2, weak: 0 }]);
  assert.equal(row.meets, true);
  assert.equal(summarise([...many(1, 3, 0), ...many(2, 3, 0)])[0].meets, false, '3% fail');
  assert.equal(summarise([...many(1, 0, 2), ...many(2, 0, 9)])[0].meets, false, 'the samples 7 points apart');
  assert.equal(summarise(many(1, 9, 0, 'dev'))[0].meets, null, 'the dev split is reported, never judged by the bar');
});

test('the routes count the cards sent to the fallback, by reason and language, and cost and time by model', () => {
  const run = { model: 'haiku', results: [card('bank', 1), card('weter', 1, { model: 'argon', reasons: ['no-synonym-list', 'lookup-failed'] }), card('fridge', 1, { model: 'argon', reasons: ['no-synonym-list'], language: 'Englisch' })] };
  const route = routes(run);
  assert.deepEqual([route.cards, route.routed, route.home, route.foreign], [3, 2, { cards: 2, routed: 1 }, { cards: 1, routed: 1 }]);
  assert.deepEqual(route.reasons, { 'no-synonym-list': 2, 'lookup-failed': 1 });
  assert.deepEqual(route.models.argon, { cards: 2, cost: 0.004, ms: 2000 });
  assert.deepEqual(routedIds(run), ['weter', 'fridge'], 'run B writes the keys run A routed');
});

test('a resumed bench run writes only the cards its file lacks', () => {
  const inputs = [{ id: 'bank' }, { id: 'ufer' }];
  assert.deepEqual(remaining(inputs, 2, [{ id: 'bank', sample: 1 }, { id: 'ufer', sample: 2 }]).map(each => `${each.input.id}#${each.sample}`), ['bank#2', 'ufer#1']);
});

test("each module's parts come from its golden plan and its rubric: German's as before, English's facets named, Chinese's Pinyin scored", async () => {
  const of = async (/** @type {string} */ module) => { const measures = measuresOf(module, await rubricOf(/** @type {any} */ (module))); return { ...measures, always: [...measures.always] }; };
  const german = await of('german');
  assert.deepEqual([german.scored.sort(), german.judged, german.named, german.always], [['article', 'case', 'comparison', 'conjugation', 'declension'],
    { meaning: 'sense', german: 'german', examples: 'examples', etymology: 'etymology', 'simple-translation': 'simple-translation', 'grammar-teacher': 'grammar-teacher' }, ['synonyms', 'antonyms'], ['meaning', 'german']]);
  const english = await of('english');
  assert.deepEqual([english.scored, english.judged, english.named.sort(), english.language], [['forms'], { meaning: 'sense', english: 'english', examples: 'examples' },
    ['antonyms', 'etymology', 'grammar-teacher', 'simple-translation', 'synonyms'], 'English']);
  const chinese = await of('chinese');
  assert.deepEqual([chinese.scored, Object.keys(chinese.judged).sort(), chinese.named, chinese.language], [['pinyin'],
    ['chinese', 'etymology', 'examples', 'grammar-teacher', 'meaning', 'pinyin', 'simple-translation'], [], '中文']);
});

test('a Chinese run is rated as Chinese: Pinyin by the scorer where it has a reference, else by the judge, and its lookups counted per key', async () => {
  const measures = measuresOf('chinese', await rubricOf('chinese'));
  const zh = (/** @type {string} */ id, /** @type {number} */ sample, /** @type {any} */ extra = {}) => ({ id, sample, split: 'test', parent: 'chinese', facets: ['pinyin', 'etymology'], checks: [], cost: 0.002, ms: 3000,
    json: { core: { language: extra.language ?? '中文', key: id } }, references: { model: 'claude-haiku-5-5', reasons: extra.reasons ?? [], lookups: extra.lookups ?? { en: 'found', cedict: 'found' }, filled: extra.filled ?? [] } });
  const run = { model: 'claude-code/claude-haiku-5-5', results: [
    zh('yinhang', 1, { filled: ['pinyin'] }), zh('yinhang', 2, { filled: ['pinyin'] }),
    zh('hang-trade', 1, { lookups: { en: 'failed', cedict: 'found' }, reasons: ['lookup-failed'] }),
    zh('yyds', 1, { lookups: { en: 'none', cedict: 'none' }, reasons: ['no-reading'] }),
    zh('tea', 1, { language: 'English', lookups: { en: 'found', cedict: 'none' } }),
    { id: 'sentence', sample: 1, split: 'test', parent: 'chinese', facets: ['pinyin'], checks: [], json: { core: { language: '中文', key: '我们走吧' } } },
    { id: 'bank', sample: 1, parent: 'english', json: { core: {} } }] };
  const score = { scores: [{ id: 'yinhang', sample: 1, facet: 'pinyin', verdict: 'pass' }, { id: 'yinhang', sample: 2, facet: 'pinyin', verdict: 'pass' },
    { id: 'hang-trade', sample: 1, facet: 'pinyin', verdict: 'fail' }, { id: 'yyds', sample: 1, facet: 'pinyin', verdict: 'unscored' }] };
  const judge = run.results.filter(result => result.parent === 'chinese').map(result => ({ id: result.id, sample: result.sample, verdict: 'pass',
    scores: ['sense', 'chinese', 'pinyin', 'examples', 'etymology', 'simple-translation', 'grammar-teacher'].map(criterion => ({ criterion, verdict: result.id === 'yyds' && criterion === 'pinyin' ? 'weak' : result.id === 'hang-trade' ? 'fail' : 'pass', reason: '' })) }));
  const { verdicts, unusable } = verdictsOf(run, score, judge, measures);
  const pinyin = verdicts.filter(each => each.part === 'pinyin').map(each => `${each.id}#${each.sample} ${each.verdict} ${each.by}`);
  assert.deepEqual(pinyin, ['yinhang#1 pass scorer', 'yinhang#2 pass scorer', 'hang-trade#1 fail scorer', 'yyds#1 weak judge', 'tea#1 pass judge', 'sentence#1 pass judge'],
    'the scorer rates Pinyin where the golden set has its reading; the judge where it does not, and never both');
  assert.ok(verdicts.some(each => each.id === 'tea' && each.part === 'chinese'), 'the module\'s language criterion rates every card');
  assert.equal(verdicts.filter(each => each.part === 'antonyms' || each.part === 'german').length, 0, 'no German part on a Chinese card');
  assert.ok(!verdicts.some(each => each.id === 'bank'), 'another module\'s card is left out');
  assert.deepEqual(unusable, []);
  const route = routes(run, measures);
  assert.deepEqual([route.cards, route.routed, route.home, route.foreign, route.reasons], [6, 2, { cards: 5, routed: 2 }, { cards: 1, routed: 0 }, { 'lookup-failed': 1, 'no-reading': 1 }]);
  assert.deepEqual([route.keys, route.unlooked, route.lookups], [5, 1, { en: { found: 2, failed: 1, none: 1 }, cedict: { found: 2, none: 2 } }],
    'each key counted once, whatever its samples; a sentence makes no lookup');
});
