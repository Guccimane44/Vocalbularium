// @ts-check
// The v0.17.0 step 5 report (docs/plans/v0.17.0/05-measure.md#how-each-facet-is-rated):
// one verdict per card and part from the check fit for it, then per part and
// split the cards, fails, weak ones, the spread between samples and whether it
// meets the bar; then the routes, how often each lookup found an entry, and cost and time.
// The module is run A's (German, English or Chinese, step 9); every run given must be the same module's.
// Usage: npm run references:report -- --a <run A> [--judge-a <judge run>]... [--b <run B> --judge-b <judge run>...] [--c <run C> --judge-c <judge run>...]
//   Each run's scorer file is read from .data/golden-score/<run>.json (npm run golden:score -- <module> <run> first).
// @ts-nocheck: the run, scorer and judge files' untyped JSON.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { GOLDEN_PLANS } from '@vocabularium/domain/golden';
import { facetsOf } from '@vocabularium/domain/parents';
import { rubricOf } from './judge.mjs';
import { moduleSet } from './golden-sets.mjs';

/** Weak and fail rates above these, or samples further apart, miss the bar (owner's default, open question 1). */
export const BAR = { fail: 2, weak: 10, spread: 5 };
/** The least trustworthy rate: the judge alone, which missed 3 of 7 false tips in step 3. */
const UNTRUSTED = new Set(['grammar-teacher']);

/**
 * How each part of a module's card is rated, from its golden plan and its
 * rubric's criteria (step 9: German, English and Chinese alike):
 *  - `scored`: the closed facets the step 1 scorer rates against the golden set
 *    (German's article, declension, conjugation, comparison and case; English's
 *    forms; Chinese's Pinyin). Where the scorer rates a card, the judge does not.
 *  - `judged`: each part with a criterion of its own, by that criterion. The
 *    sense criterion rates the meaning; the module's language criterion
 *    (german, english, chinese) rates its Chinese or German; both concern every card.
 *  - `named`: the facets the facets criterion covers, each rated by whether the
 *    judge names it. Pronunciation is spoken, never judged.
 * @param {string} module @param {readonly { id: string }[]} criteria the module's rubric criteria
 */
export function measuresOf(module, criteria) {
  const plan = GOLDEN_PLANS[/** @type {keyof typeof GOLDEN_PLANS} */ (module)];
  if (!plan) throw new Error(`${module} has no golden plan, so the report cannot rate its cards.`);
  const ids = new Set(criteria.map(each => each.id));
  const scored = moduleSet(/** @type {any} */ (module)).facets.filter(facet => facet.scoring === 'reference').map(facet => facet.facet);
  /** @type {Record<string, string>} */
  const judged = {};
  if (ids.has('sense')) judged.meaning = 'sense';
  if (ids.has(module)) judged[module] = module;
  const facets = facetsOf(/** @type {any} */ (module)).filter(facet => facet !== 'core' && facet !== 'pronunciation');
  for (const facet of facets) if (ids.has(facet)) judged[facet] = facet;
  const named = ids.has('facets') ? facets.filter(facet => !ids.has(facet) && !scored.includes(facet)) : [];
  return { module, language: plan.language, scored, judged, always: new Set(['meaning', module]), named };
}

/** German's measures, which every run before --module was. */
const GERMAN = measuresOf('german', ['sense', 'german', 'facets', 'examples', 'etymology', 'simple-translation', 'grammar-teacher'].map(id => ({ id })));
/** The content check a part's verdict also comes from: the core's for the meaning. @param {string} part */
const checkedAs = part => part === 'meaning' ? 'core' : part;

/** @typedef {{ id: string, sample: number, split: string, part: string, verdict: 'pass' | 'weak' | 'fail', by: string }} Verdict */

/** A card's id and sample, as the run, scorer and judge files all name it. @param {{ id: string, sample?: number }} each */
const keyOf = each => `${each.id}#${each.sample ?? 1}`;

/**
 * Every card's verdict on every part it can be rated on, and the cards that
 * could not be: a failed generation, or (for the judged parts) a card the judge
 * could not score.
 * @param {{ results: any[] }} run @param {{ scores: any[] } | null} score @param {any[] | null} judged the judge files' results, null when none
 * @param {ReturnType<typeof measuresOf>} [measures] the run's module's, German's by default
 * @returns {{ verdicts: Verdict[], unusable: { id: string, sample: number, error: string }[] }}
 */
export function verdictsOf(run, score, judged, measures = GERMAN) {
  const { module, scored: SCORED, judged: JUDGED, always: ALWAYS, named: NAMED } = measures;
  /** @type {Verdict[]} */
  const verdicts = [];
  const unusable = [];
  const judgement = new Map((judged ?? []).map(each => [keyOf(each), each]));
  const scored = new Map();
  for (const each of score?.scores ?? []) scored.set(`${keyOf(each)}|${each.facet}`, each);
  for (const result of run.results) {
    if (result.parent && result.parent !== module) continue;
    const base = { id: result.id, sample: result.sample ?? 1, split: result.split };
    if (result.error || !result.json?.core) { unusable.push({ ...base, error: result.error ?? 'no card' }); continue; }
    /** The parts the scorer rated on this card, which the judge then leaves. */
    const byScorer = new Set();
    for (const facet of SCORED) {
      const each = scored.get(`${keyOf(base)}|${facet}`);
      if (each && each.verdict !== 'unscored') { verdicts.push({ ...base, part: facet, verdict: each.verdict, by: 'scorer' }); byScorer.add(facet); }
    }
    if (!judged) continue;
    const judge = judgement.get(keyOf(base));
    if (!judge || judge.verdict === 'error') { unusable.push({ ...base, error: `not judged${judge?.error ? `: ${judge.error}` : ''}` }); continue; }
    const shown = new Set(result.facets ?? []);
    const failedCheck = part => (result.checks ?? []).some(check => check.part === checkedAs(part));
    const criterion = id => judge.scores.find(each => each.criterion === id);
    for (const [part, id] of Object.entries(JUDGED)) {
      // The meaning and the module's language concern every card; a facet, only the cards that show it, or whose check says it is missing.
      if (byScorer.has(part)) continue;
      const always = ALWAYS.has(part);
      if (!always && !shown.has(part) && !failedCheck(part)) continue;
      if (failedCheck(part)) { verdicts.push({ ...base, part, verdict: 'fail', by: 'check' }); continue; }
      verdicts.push({ ...base, part, verdict: criterion(id)?.verdict ?? 'pass', by: 'judge' });
    }
    const facets = criterion('facets');
    for (const part of NAMED) {
      if (!shown.has(part) && !failedCheck(part)) continue;
      if (failedCheck(part)) { verdicts.push({ ...base, part, verdict: 'fail', by: 'check' }); continue; }
      const at = facets && facets.verdict !== 'pass' && (facets.facets ?? []).includes(part);
      verdicts.push({ ...base, part, verdict: at ? facets.verdict : 'pass', by: 'judge' });
    }
  }
  return { verdicts, unusable };
}

/** A percentage to one decimal. @param {number} count @param {number} of */
const percent = (count, of) => of ? Math.round(1000 * count / of) / 10 : 0;

/**
 * Per part and split: the cards rated, the fail and weak rates, the spread of
 * each between samples, and whether the test split meets the bar.
 * @param {readonly Verdict[]} verdicts
 */
export function summarise(verdicts) {
  const groups = new Map();
  for (const each of verdicts) {
    const key = `${each.part}|${each.split}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(each);
  }
  return [...groups.entries()].map(([key, group]) => {
    const [part, split] = key.split('|');
    const rates = list => ({ fail: percent(list.filter(each => each.verdict === 'fail').length, list.length), weak: percent(list.filter(each => each.verdict === 'weak').length, list.length) });
    const samples = [...new Set(group.map(each => each.sample))].sort();
    const per = samples.map(sample => rates(group.filter(each => each.sample === sample)));
    const spread = per.length > 1 ? { fail: Math.round(10 * (Math.max(...per.map(each => each.fail)) - Math.min(...per.map(each => each.fail)))) / 10, weak: Math.round(10 * (Math.max(...per.map(each => each.weak)) - Math.min(...per.map(each => each.weak)))) / 10 } : null;
    const { fail, weak } = rates(group);
    const meets = split === 'test' ? fail <= BAR.fail && weak <= BAR.weak && (!spread || (spread.fail <= BAR.spread && spread.weak <= BAR.spread)) : null;
    return { part, split, cards: group.length, samples: samples.length, fails: group.filter(each => each.verdict === 'fail').length, weaks: group.filter(each => each.verdict === 'weak').length, fail, weak, spread, meets, by: [...new Set(group.map(each => each.by))].sort().join(' + ') };
  }).sort((a, b) => `${a.part}|${a.split}`.localeCompare(`${b.part}|${b.split}`));
}

/**
 * Which model wrote each card and why, and its cost and time, by route; and
 * per lookup (Wiktionary's de and en, OpenThesaurus, WordNet, CC-CEDICT), how
 * many of the keys looked up it found, missed or failed on, from each key's
 * first card. A sentence makes no lookup, and is counted apart.
 * @param {{ model: string, results: any[] }} run @param {ReturnType<typeof measuresOf>} [measures] the run's module's, German's by default
 */
export function routes(run, measures = GERMAN) {
  const cards = run.results.filter(result => !result.parent || result.parent === measures.module);
  const routed = result => Boolean(result.references?.reasons?.length);
  const foreign = result => result.json?.core?.language && result.json.core.language !== measures.language;
  const reasons = {};
  for (const result of cards) for (const reason of result.references?.reasons ?? []) reasons[reason] = (reasons[reason] ?? 0) + 1;
  const mean = (list, field) => list.length ? list.reduce((sum, each) => sum + (each[field] ?? 0), 0) / list.length : 0;
  const by = list => ({ cards: list.length, cost: mean(list, 'cost'), ms: Math.round(mean(list, 'ms')) });
  const keys = [...new Map(cards.filter(result => !result.error).map(result => [result.id, result])).values()];
  /** @type {Record<string, Record<string, number>>} */
  const lookups = {};
  for (const result of keys) for (const [source, status] of Object.entries(result.references?.lookups ?? {})) {
    lookups[source] ??= {};
    lookups[source][status] = (lookups[source][status] ?? 0) + 1;
  }
  return {
    cards: cards.length,
    routed: cards.filter(routed).length,
    home: { cards: cards.filter(each => !foreign(each)).length, routed: cards.filter(each => !foreign(each) && routed(each)).length },
    foreign: { cards: cards.filter(foreign).length, routed: cards.filter(each => foreign(each) && routed(each)).length },
    reasons,
    keys: keys.length,
    unlooked: keys.filter(result => !result.references?.lookups).length,
    lookups,
    models: Object.fromEntries([...new Set(cards.map(each => each.references?.model ?? run.model))].map(model => [model, by(cards.filter(each => (each.references?.model ?? run.model) === model))])),
    all: by(cards)
  };
}

/** The table of a summary, in Markdown. @param {ReturnType<typeof summarise>} rows */
function table(rows) {
  const spread = row => row.spread ? `${row.spread.fail} / ${row.spread.weak}` : '–';
  const meets = row => row.meets === null ? '' : row.meets ? 'yes' : '**no**';
  return ['| Part | Split | Cards | Samples | Fail | Weak | Spread (fail / weak, points) | Meets the bar | Rated by |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |',
    ...rows.map(row => `| ${row.part}${UNTRUSTED.has(row.part) ? ' (judge alone, least trustworthy)' : ''} | ${row.split} | ${row.cards} | ${row.samples} | ${row.fails} (${row.fail}%) | ${row.weaks} (${row.weak}%) | ${spread(row)} | ${meets(row)} | ${row.by} |`)].join('\n');
}

async function main() {
  const { values } = parseArgs({ options: { a: { type: 'string' }, b: { type: 'string' }, c: { type: 'string' },
    'judge-a': { type: 'string', multiple: true }, 'judge-b': { type: 'string', multiple: true }, 'judge-c': { type: 'string', multiple: true } } });
  if (!values.a) throw new Error('Name run A: --a <.data/golden/…-bench-a-<module>.json>.');
  const first = JSON.parse(await readFile(values.a, 'utf8'));
  // A run file from before --module is German's.
  const module = first.module ?? 'german';
  const measures = measuresOf(module, await rubricOf(module));
  // A run written before the bench kept each card's split takes it from the golden set.
  const splits = new Map(moduleSet(module).items.map(item => [item.id, item.split]));
  const read = async file => { const run = JSON.parse(await readFile(file, 'utf8')); for (const result of run.results ?? []) result.split ??= splits.get(result.id); return run; };
  const ofModule = async file => { const run = await read(file); if ((run.module ?? 'german') !== module) throw new Error(`${file} is ${run.module ?? 'german'}'s run, and run A is ${module}'s.`); return run; };
  const scoreOf = async file => read(`.data/golden-score/${basename(file, '.json')}.json`).catch(() => { throw new Error(`No scorer file for ${file}; run npm run golden:score -- ${module} ${file} first.`); });
  const judgedOf = async files => files?.length ? (await Promise.all(files.map(read))).flatMap(each => each.results) : null;
  const a = await ofModule(values.a);
  const rated = { a: verdictsOf(a, await scoreOf(values.a), await judgedOf(values['judge-a']), measures) };
  const b = values.b ? await ofModule(values.b) : null;
  if (b) rated.b = verdictsOf(b, await scoreOf(values.b), await judgedOf(values['judge-b']), measures);
  const c = values.c ? await ofModule(values.c) : null;
  if (c) rated.c = verdictsOf(c, await scoreOf(values.c), await judgedOf(values['judge-c']), measures);
  const route = routes(a, measures);
  const unusable = list => list.length ? list.map(each => `- ${each.id} #${each.sample}: ${each.error}`).join('\n') : 'None.';
  // Through Claude Code there is no fallback: a card that would route is written by the same model (step 9).
  const went = a.fallback ? 'went to the fallback' : `would route, written here by ${a.model} as there is no fallback`;
  const lookups = Object.entries(route.lookups).map(([source, counts]) => `| ${source} | ${Object.entries(counts).sort().map(([status, count]) => `${status} ${count} (${percent(count, route.keys - route.unlooked)}%)`).join(', ')} |`);
  const lines = [`# Step 5 report: ${module}`, '', `Run A: ${basename(values.a)} · ${a.model}, fallback ${a.fallback ?? 'none'} · ${a.samples} samples`, '',
    `The bar (owner's default, open question 1): at most ${BAR.fail}% fail and ${BAR.weak}% weak on the test split, samples within ${BAR.spread} points.`, '',
    '## Run A: as built', '', table(summarise(rated.a.verdicts)), '', `**Unusable cards:** ${rated.a.unusable.length}`, '', unusable(rated.a.unusable), '',
    '## Routes (run A)', '',
    `${route.routed} of ${route.cards} cards (${percent(route.routed, route.cards)}%) ${went}: ${measures.language} ${route.home.routed} of ${route.home.cards}, foreign ${route.foreign.routed} of ${route.foreign.cards}.`, '',
    `Reasons: ${Object.entries(route.reasons).map(([reason, count]) => `${reason} ${count}`).join(', ') || 'none'}.`, '',
    '| Model | Cards | Cost per card | Time per card |', '| --- | ---: | ---: | ---: |',
    ...Object.entries(route.models).map(([model, each]) => `| ${model} | ${each.cards} | $${each.cost.toFixed(4)} | ${(each.ms / 1000).toFixed(1)} s |`),
    `| all | ${route.all.cards} | $${route.all.cost.toFixed(4)} | ${(route.all.ms / 1000).toFixed(1)} s |`, '',
    '## Lookups (run A, per key)', '',
    `${route.keys - route.unlooked} of ${route.keys} keys were looked up; ${route.unlooked} made no lookup, as a sentence makes none.`, '',
    ...(lookups.length ? ['| Source | Keys |', '| --- | --- |', ...lookups] : ['No lookups.']), ''];
  // Antonyms without a list: the default model's antonyms, on cards with and without an antonym list.
  const lists = new Map(a.results.map(result => [keyOf(result), result.references]));
  const plain = rated.a.verdicts.filter(each => each.part === 'antonyms' && (lists.get(keyOf(each))?.model ?? a.model) === a.model);
  const antonyms = summarise(plain.map(each => ({ ...each, split: lists.get(keyOf(each))?.lists?.antonyms ? 'with a list' : 'without a list' })));
  if (measures.named.includes('antonyms') || measures.judged.antonyms) lines.push('## Antonyms with and without a list (run A, default model)', '', table(antonyms), '');
  if (b) {
    const ids = new Set(b.results.map(result => result.id));
    const pick = (verdicts, model) => summarise(verdicts.filter(each => ids.has(each.id)).map(each => ({ ...each, split: model })));
    lines.push('## Argon against Haiku on the routed keys', '', `Run B: ${basename(values.b)} · ${ids.size} keys · ${b.samples} samples`, '',
      table([...pick(rated.a.verdicts, `A, ${a.fallback}`), ...pick(rated.b.verdicts, `B, ${b.model}`)].sort((x, y) => x.part.localeCompare(y.part))), '',
      `**Unusable cards in run B:** ${rated.b.unusable.length}`, '', unusable(rated.b.unusable), '');
    const rb = routes(b, measures);
    lines.push(`Run B cost per card $${rb.all.cost.toFixed(4)}, time ${(rb.all.ms / 1000).toFixed(1)} s.`, '');
  }
  if (c) {
    const rc = routes(c, measures);
    lines.push('## Baseline (run C, no references)', '', `${basename(values.c)} · ${c.model} · cost per card $${rc.all.cost.toFixed(4)}, time ${(rc.all.ms / 1000).toFixed(1)} s, against $${route.all.cost.toFixed(4)} and ${(route.all.ms / 1000).toFixed(1)} s in run A.`, '',
      table(summarise(rated.c.verdicts)), '', `**Unusable cards:** ${rated.c.unusable.length}`, '');
  }
  await mkdir('.data/step5', { recursive: true });
  const stem = `.data/step5/${basename(values.a, '.json')}`;
  await writeFile(`${stem}.md`, lines.join('\n'));
  await writeFile(`${stem}.json`, JSON.stringify({ a: summarise(rated.a.verdicts), routes: route, antonyms, ...(b ? { b: summarise(rated.b.verdicts) } : {}), ...(c ? { c: summarise(rated.c.verdicts) } : {}),
    unusable: Object.fromEntries(Object.entries(rated).map(([run, each]) => [run, each.unusable])) }, null, 2) + '\n');
  console.log(`Review ${stem}.md.`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
