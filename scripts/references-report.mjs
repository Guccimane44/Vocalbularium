// @ts-check
// The v0.17.0 step 5 report (docs/plans/v0.17.0/05-measure.md#how-each-facet-is-rated):
// one verdict per card and part from the check fit for it, then per part and
// split the cards, fails, weak ones, the spread between samples and whether it
// meets the bar; then the routes, and cost and time.
// Usage: npm run references:report -- --a <run A> [--judge-a <judge run>]... [--b <run B> --judge-b <judge run>...] [--c <run C>]
//   Each run's scorer file is read from .data/golden-score/<run>.json (npm run golden:score -- german <run> first).
// @ts-nocheck: the run, scorer and judge files' untyped JSON.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { moduleSet } from './golden-sets.mjs';

/** The facets the step 1 scorer rates against the golden set's forms. */
export const SCORED = ['article', 'declension', 'conjugation', 'comparison', 'case'];
/** The parts the judge rates, by the criterion that covers each. */
const JUDGED = { meaning: 'sense', german: 'german', examples: 'examples', 'simple-translation': 'simple-translation', 'grammar-teacher': 'grammar-teacher', etymology: 'etymology' };
/** Facets the judge rates under its facets criterion, by the facets it names. */
const NAMED = ['synonyms', 'antonyms'];
/** Parts that a content check alone can fail, besides the judge. */
const CHECKED = { meaning: 'core', examples: 'examples', 'simple-translation': 'simple-translation', 'grammar-teacher': 'grammar-teacher', etymology: 'etymology', synonyms: 'synonyms', antonyms: 'antonyms' };
/** Weak and fail rates above these, or samples further apart, miss the bar (owner's default, open question 1). */
export const BAR = { fail: 2, weak: 10, spread: 5 };
/** The least trustworthy rate: the judge alone, which missed 3 of 7 false tips in step 3. */
const UNTRUSTED = new Set(['grammar-teacher']);

/** @typedef {{ id: string, sample: number, split: string, part: string, verdict: 'pass' | 'weak' | 'fail', by: string }} Verdict */

/** A card's id and sample, as the run, scorer and judge files all name it. @param {{ id: string, sample?: number }} each */
const keyOf = each => `${each.id}#${each.sample ?? 1}`;

/**
 * Every card's verdict on every part it can be rated on, and the cards that
 * could not be: a failed generation, or (for the judged parts) a card the judge
 * could not score.
 * @param {{ results: any[] }} run @param {{ scores: any[] } | null} score @param {any[] | null} judged the judge files' results, null when none
 * @returns {{ verdicts: Verdict[], unusable: { id: string, sample: number, error: string }[] }}
 */
export function verdictsOf(run, score, judged) {
  /** @type {Verdict[]} */
  const verdicts = [];
  const unusable = [];
  const judgement = new Map((judged ?? []).map(each => [keyOf(each), each]));
  const scored = new Map();
  for (const each of score?.scores ?? []) scored.set(`${keyOf(each)}|${each.facet}`, each);
  for (const result of run.results) {
    if (result.parent && result.parent !== 'german') continue;
    const base = { id: result.id, sample: result.sample ?? 1, split: result.split };
    if (result.error || !result.json?.core) { unusable.push({ ...base, error: result.error ?? 'no card' }); continue; }
    for (const facet of SCORED) {
      const each = scored.get(`${keyOf(base)}|${facet}`);
      if (each && each.verdict !== 'unscored') verdicts.push({ ...base, part: facet, verdict: each.verdict, by: 'scorer' });
    }
    if (!judged) continue;
    const judge = judgement.get(keyOf(base));
    if (!judge || judge.verdict === 'error') { unusable.push({ ...base, error: `not judged${judge?.error ? `: ${judge.error}` : ''}` }); continue; }
    const shown = new Set(result.facets ?? []);
    const failedCheck = part => (result.checks ?? []).some(check => check.part === CHECKED[part]);
    const criterion = id => judge.scores.find(each => each.criterion === id);
    for (const [part, id] of Object.entries(JUDGED)) {
      // meaning and German concern every card; a facet, only the cards that show it, or whose check says it is missing.
      const always = part === 'meaning' || part === 'german';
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
 * Which model wrote each card and why, and its cost and time, by route.
 * @param {{ model: string, results: any[] }} run
 */
export function routes(run) {
  const cards = run.results.filter(result => !result.parent || result.parent === 'german');
  const routed = result => Boolean(result.references?.reasons?.length);
  const foreign = result => result.json?.core?.language && result.json.core.language !== 'Deutsch';
  const reasons = {};
  for (const result of cards) for (const reason of result.references?.reasons ?? []) reasons[reason] = (reasons[reason] ?? 0) + 1;
  const mean = (list, field) => list.length ? list.reduce((sum, each) => sum + (each[field] ?? 0), 0) / list.length : 0;
  const by = list => ({ cards: list.length, cost: mean(list, 'cost'), ms: Math.round(mean(list, 'ms')) });
  return {
    cards: cards.length,
    routed: cards.filter(routed).length,
    german: { cards: cards.filter(each => !foreign(each)).length, routed: cards.filter(each => !foreign(each) && routed(each)).length },
    foreign: { cards: cards.filter(foreign).length, routed: cards.filter(each => foreign(each) && routed(each)).length },
    reasons,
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
    'judge-a': { type: 'string', multiple: true }, 'judge-b': { type: 'string', multiple: true } } });
  if (!values.a) throw new Error('Name run A: --a <.data/golden/…-bench-a-german.json>.');
  // A run written before the bench kept each card's split takes it from the golden set.
  const splits = new Map(moduleSet('german').items.map(item => [item.id, item.split]));
  const read = async file => { const run = JSON.parse(await readFile(file, 'utf8')); for (const result of run.results ?? []) result.split ??= splits.get(result.id); return run; };
  const scoreOf = async file => read(`.data/golden-score/${basename(file, '.json')}.json`).catch(() => { throw new Error(`No scorer file for ${file}; run npm run golden:score -- german ${file} first.`); });
  const judgedOf = async files => files?.length ? (await Promise.all(files.map(read))).flatMap(each => each.results) : null;
  const a = await read(values.a);
  const rated = { a: verdictsOf(a, await scoreOf(values.a), await judgedOf(values['judge-a'])) };
  const b = values.b ? await read(values.b) : null;
  if (b) rated.b = verdictsOf(b, await scoreOf(values.b), await judgedOf(values['judge-b']));
  const c = values.c ? await read(values.c) : null;
  if (c) rated.c = verdictsOf(c, await scoreOf(values.c), null);
  const route = routes(a);
  const unusable = list => list.length ? list.map(each => `- ${each.id} #${each.sample}: ${each.error}`).join('\n') : 'None.';
  const lines = [`# Step 5 report`, '', `Run A: ${basename(values.a)} · ${a.model}, fallback ${a.fallback ?? 'none'} · ${a.samples} samples`, '',
    `The bar (owner's default, open question 1): at most ${BAR.fail}% fail and ${BAR.weak}% weak on the test split, samples within ${BAR.spread} points.`, '',
    '## Run A: as built', '', table(summarise(rated.a.verdicts)), '', `**Unusable cards:** ${rated.a.unusable.length}`, '', unusable(rated.a.unusable), '',
    '## Routes (run A)', '',
    `${route.routed} of ${route.cards} cards (${percent(route.routed, route.cards)}%) went to the fallback: German ${route.german.routed} of ${route.german.cards}, foreign ${route.foreign.routed} of ${route.foreign.cards}.`, '',
    `Reasons: ${Object.entries(route.reasons).map(([reason, count]) => `${reason} ${count}`).join(', ') || 'none'}.`, '',
    '| Model | Cards | Cost per card | Time per card |', '| --- | ---: | ---: | ---: |',
    ...Object.entries(route.models).map(([model, each]) => `| ${model} | ${each.cards} | $${each.cost.toFixed(4)} | ${(each.ms / 1000).toFixed(1)} s |`),
    `| all | ${route.all.cards} | $${route.all.cost.toFixed(4)} | ${(route.all.ms / 1000).toFixed(1)} s |`, ''];
  // Antonyms without a list: the default model's antonyms, on cards with and without an antonym list.
  const lists = new Map(a.results.map(result => [keyOf(result), result.references]));
  const plain = rated.a.verdicts.filter(each => each.part === 'antonyms' && (lists.get(keyOf(each))?.model ?? a.model) === a.model);
  const antonyms = summarise(plain.map(each => ({ ...each, split: lists.get(keyOf(each))?.lists?.antonyms ? 'with a list' : 'without a list' })));
  lines.push('## Antonyms with and without a list (run A, default model)', '', table(antonyms), '');
  if (b) {
    const ids = new Set(b.results.map(result => result.id));
    const pick = (verdicts, model) => summarise(verdicts.filter(each => ids.has(each.id)).map(each => ({ ...each, split: model })));
    lines.push('## Argon against Haiku on the routed keys', '', `Run B: ${basename(values.b)} · ${ids.size} keys · ${b.samples} samples`, '',
      table([...pick(rated.a.verdicts, `A, ${a.fallback}`), ...pick(rated.b.verdicts, `B, ${b.model}`)].sort((x, y) => x.part.localeCompare(y.part))), '',
      `**Unusable cards in run B:** ${rated.b.unusable.length}`, '', unusable(rated.b.unusable), '');
    const rb = routes(b);
    lines.push(`Run B cost per card $${rb.all.cost.toFixed(4)}, time ${(rb.all.ms / 1000).toFixed(1)} s.`, '');
  }
  if (c) {
    const rc = routes(c);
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
