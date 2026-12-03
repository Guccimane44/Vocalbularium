// @ts-check
// The v0.17.0 step 5 bench (docs/plans/v0.17.0/05-measure.md#the-runs): a
// module's golden cards (German unless --module names English or Chinese) written the way
// generation writes them, in one of three runs.
//   a: as built, from the references, by Argon where a needed lookup misses (D385);
//   b: the keys run A routed, on the default model, with the same references;
//   c: the default model without references, the baseline.
// It spends OpenCode Go usage, or with GOLDEN_MODEL=claude-code/<model> the
// owner's Claude plan (step 9). That never calls Go, so run A has no fallback
// there: a card that would route is written by the same model, and the run
// counts it. Wiktionary's answers are kept under .data/references/, so run B
// gets the answers run A had; OpenThesaurus, WordNet and CC-CEDICT are read
// from DATABASE_URL's copies. The run file is written after every card, and
// --resume <file> carries on where one stopped.
// Usage: npm run references:bench -- a [--module german|english|chinese] [--samples 3] [--part dev|test] [--limit <n>] [--ids <id,id>] [--resume <file>]
//        npm run references:bench -- b --routed <run A file> [--samples 3]
//        npm run references:bench -- c [--samples 1]
// The run file goes to .data/golden/, where npm run golden:score and npm run judge read it.
// @ts-nocheck: the golden set's untyped JSON, as scripts/golden-set.mjs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { OpenCodeProvider } from '../src/server/opencode.mjs';
import { createReferences, REFERENCE_MODULES } from '../src/server/references/index.mjs';
import { goldenWriter } from './claude-code.mjs';
import { goldenSets, moduleSet } from './golden-sets.mjs';
import { runCard } from './golden-card.mjs';
import { meter } from './meter.mjs';

const RUNS = ['a', 'b', 'c'];

/** The keys run A sent to the fallback, by golden item id. @param {{ results: any[] }} run */
export function routedIds(run) {
  return [...new Set(run.results.filter(result => result.references?.reasons?.length).map(result => result.id))];
}

/** The cards a run wrote that would have routed, by the reasons generation would route them for. @param {{ results: any[] }} run */
export function routeCount(run) {
  /** @type {Record<string, number>} */
  const reasons = {};
  const routed = run.results.filter(result => result.references?.reasons?.length);
  for (const result of routed) for (const reason of result.references.reasons) reasons[reason] = (reasons[reason] ?? 0) + 1;
  return { cards: routed.length, of: run.results.length, keys: routedIds(run).length, reasons };
}

/** The cards still to write: every input × sample, less those the resumed file has. @param {any[]} inputs @param {number} samples @param {any[]} done */
export function remaining(inputs, samples, done = []) {
  const have = new Set(done.map(result => `${result.id}#${result.sample}`));
  return inputs.flatMap(input => Array.from({ length: samples }, (_, index) => ({ input, sample: index + 1 }))).filter(({ input, sample }) => !have.has(`${input.id}#${sample}`));
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    module: { type: 'string' }, samples: { type: 'string' }, part: { type: 'string' }, limit: { type: 'string' }, resume: { type: 'string' }, routed: { type: 'string' }, ids: { type: 'string' } } });
  const [run] = positionals;
  if (!RUNS.includes(run)) throw new Error('Name a run: a, b or c (docs/plans/v0.17.0/05-measure.md).');
  const resumed = values.resume ? JSON.parse(await readFile(values.resume, 'utf8')) : null;
  // A run file from before --module is German's.
  const module = values.module ?? resumed?.module ?? 'german';
  if (!REFERENCE_MODULES.has(module)) throw new Error(`--module is one with references: ${[...REFERENCE_MODULES].join(' or ')}.`);
  if (resumed && (resumed.module ?? 'german') !== module) throw new Error(`${values.resume} is ${resumed.module ?? 'german'}'s run, not ${module}'s.`);
  const { provider, model, service, viaClaude } = goldenWriter(process.env);
  if (resumed && resumed.model !== model) throw new Error(`${values.resume} was written by ${resumed.model}; set GOLDEN_MODEL=${resumed.model} to carry it on.`);
  // Through Claude Code run A writes its routed cards on the same model, so run B would only write them again.
  if (run === 'b' && viaClaude) throw new Error('Through Claude Code, run A already writes the routed cards on its own model: score run A\'s routed cards instead of running B.');
  if (values.part && !['dev', 'test'].includes(values.part)) throw new Error('--part is dev or test.');
  if (run === 'b' && !values.routed && !values.resume) throw new Error('Run B needs --routed <run A file>.');
  const samples = Number(values.samples ?? (run === 'c' ? 1 : 3));
  if (!Number.isInteger(samples) || samples < 1) throw new Error('--samples is a whole number from 1.');

  // The runners' inputs leave out an item's split; the report and --part need it.
  const splits = new Map(moduleSet(module).items.map(item => [item.id, item.split]));
  let inputs = (goldenSets().find(set => set.modules.includes(module))?.inputs ?? []).map(input => ({ ...input, split: splits.get(input.id) }));
  if (values.part) inputs = inputs.filter(input => input.split === values.part);
  if (run === 'b') {
    const ids = new Set(resumed?.routed ?? routedIds(JSON.parse(await readFile(values.routed, 'utf8'))));
    inputs = inputs.filter(input => ids.has(input.id));
  }
  // Some keys again, such as those a change to the forms rules touches.
  if (values.ids) { const ids = new Set(values.ids.split(',')); inputs = inputs.filter(input => ids.has(input.id)); }
  if (values.limit) inputs = inputs.slice(0, Number(values.limit));

  const fallbackModel = process.env.OPENCODE_FALLBACK_MODEL ?? 'gemini-4-argon';
  const fallback = run === 'a' && !viaClaude && fallbackModel !== provider.model ? new OpenCodeProvider({ model: fallbackModel }) : null;
  const database = run !== 'c' && process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 }) : null;
  if (run !== 'c' && !database) console.warn(`No DATABASE_URL: ${({ english: 'WordNet', chinese: 'CC-CEDICT' })[module] ?? 'OpenThesaurus'} finds nothing, so more cards route.`);
  const references = run === 'c' ? null : createReferences({ database, cache: process.env.VOCABULARIUM_REFERENCE_CACHE ?? '.data/references' });
  const costs = [meter(provider), ...(fallback ? [meter(fallback)] : [])];
  const spent = () => costs.reduce((sum, each) => sum + each.spent(), 0);

  const date = resumed?.date ?? new Date().toISOString();
  const file = values.resume ?? `.data/golden/${date.replace(/[:.]/g, '-')}-bench-${run}${values.part ? `-${values.part}` : ''}${values.ids ? '-ids' : ''}-${module}.json`;
  const evidence = resumed ?? { date, provider: service, model, module, bench: run, references: run !== 'c', fallback: fallback?.model ?? null,
    language: 'en', samples, part: values.part ?? null, ...(run === 'b' ? { routed: inputs.map(input => input.id), from: values.routed } : {}), results: [] };
  await mkdir('.data/golden', { recursive: true });
  const todo = remaining(inputs, samples, evidence.results);
  console.log(`Run ${run}: ${todo.length} cards to write (${evidence.results.length} already in ${file}).`);
  for (const [index, { input, sample }] of todo.entries()) {
    const [before, started] = [spent(), performance.now()];
    const result = await runCard({ provider, input, type: module, language: 'en', sample, sessionId: randomUUID(), references, fallback });
    evidence.results.push({ ...result, cost: spent() - before, ms: Math.round(performance.now() - started) });
    await writeFile(file, JSON.stringify(evidence, null, 2) + '\n');
    const total = evidence.results.reduce((sum, each) => sum + (each.cost ?? 0), 0);
    console.log(`${index + 1}/${todo.length} ${input.id} #${sample}: ${result.error ? `failed: ${result.error}` : result.references?.model ?? provider.model} · $${total.toFixed(3)} so far`);
  }
  await database?.end();
  const routes = routeCount(evidence);
  const routing = run === 'a' && !evidence.fallback ? ` ${routes.cards} of them (${routes.keys} keys) would route to ${fallbackModel}, written here by ${model}: ${Object.entries(routes.reasons).map(([reason, count]) => `${count} ${reason}`).join(', ') || 'none'}.` : '';
  console.log(`Run ${run} finished: ${evidence.results.length} cards, ${evidence.results.filter(each => each.error).length} failed.${routing} Next: npm run golden:score -- ${module} ${file}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
