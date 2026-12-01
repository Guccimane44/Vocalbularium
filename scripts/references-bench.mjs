// @ts-check
// The v0.17.0 step 5 bench (docs/plans/v0.17.0/05-measure.md#the-runs): German
// golden cards written the way generation writes them, in one of three runs.
//   a: as built, from the references, by Argon where a needed lookup misses (D385);
//   b: the keys run A routed, on the default model, with the same references;
//   c: the default model without references, the baseline.
// It spends OpenCode Go usage. Wiktionary's answers are kept under
// .data/references/, so run B gets the answers run A had; OpenThesaurus is read
// from DATABASE_URL's copy. The run file is written after every card, and
// --resume <file> carries on where one stopped.
// Usage: npm run references:bench -- a [--samples 3] [--part dev|test] [--limit <n>] [--ids <id,id>] [--resume <file>]
//        npm run references:bench -- b --routed <run A file> [--samples 3]
//        npm run references:bench -- c [--samples 1]
// The run file goes to .data/golden/, where npm run golden:score and npm run judge read it.
// @ts-nocheck: the golden set's untyped JSON, as scripts/golden-set.mjs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { OpenCodeProvider } from '../src/server/opencode.mjs';
import { createReferences } from '../src/server/references/index.mjs';
import { goldenSets, moduleSet } from './golden-sets.mjs';
import { runCard } from './golden-card.mjs';
import { meter } from './meter.mjs';

const RUNS = ['a', 'b', 'c'];

/** The keys run A sent to the fallback, by golden item id. @param {{ results: any[] }} run */
export function routedIds(run) {
  return [...new Set(run.results.filter(result => result.references?.reasons?.length).map(result => result.id))];
}

/** The cards still to write: every input × sample, less those the resumed file has. @param {any[]} inputs @param {number} samples @param {any[]} done */
export function remaining(inputs, samples, done = []) {
  const have = new Set(done.map(result => `${result.id}#${result.sample}`));
  return inputs.flatMap(input => Array.from({ length: samples }, (_, index) => ({ input, sample: index + 1 }))).filter(({ input, sample }) => !have.has(`${input.id}#${sample}`));
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    samples: { type: 'string' }, part: { type: 'string' }, limit: { type: 'string' }, resume: { type: 'string' }, routed: { type: 'string' }, ids: { type: 'string' } } });
  const [run] = positionals;
  if (!RUNS.includes(run)) throw new Error('Name a run: a, b or c (docs/plans/v0.17.0/05-measure.md).');
  if (!process.env.OPENCODE_API_KEY) throw new Error('Configure OPENCODE_API_KEY in the ignored .env file first.');
  if (values.part && !['dev', 'test'].includes(values.part)) throw new Error('--part is dev or test.');
  if (run === 'b' && !values.routed && !values.resume) throw new Error('Run B needs --routed <run A file>.');
  const samples = Number(values.samples ?? (run === 'c' ? 1 : 3));
  if (!Number.isInteger(samples) || samples < 1) throw new Error('--samples is a whole number from 1.');

  const resumed = values.resume ? JSON.parse(await readFile(values.resume, 'utf8')) : null;
  // The runners' inputs leave out an item's split; the report and --part need it.
  const splits = new Map(moduleSet('german').items.map(item => [item.id, item.split]));
  let inputs = (goldenSets().find(set => set.modules.includes('german'))?.inputs ?? []).map(input => ({ ...input, split: splits.get(input.id) }));
  if (values.part) inputs = inputs.filter(input => input.split === values.part);
  if (run === 'b') {
    const ids = new Set(resumed?.routed ?? routedIds(JSON.parse(await readFile(values.routed, 'utf8'))));
    inputs = inputs.filter(input => ids.has(input.id));
  }
  // Some keys again, such as those a change to the forms rules touches.
  if (values.ids) { const ids = new Set(values.ids.split(',')); inputs = inputs.filter(input => ids.has(input.id)); }
  if (values.limit) inputs = inputs.slice(0, Number(values.limit));

  const provider = new OpenCodeProvider();
  const fallbackModel = process.env.OPENCODE_FALLBACK_MODEL ?? 'gemini-4-argon';
  const fallback = run === 'a' && fallbackModel !== provider.model ? new OpenCodeProvider({ model: fallbackModel }) : null;
  const database = run !== 'c' && process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 }) : null;
  if (run !== 'c' && !database) console.warn('No DATABASE_URL: OpenThesaurus finds nothing, so more cards route.');
  const references = run === 'c' ? null : createReferences({ database, cache: process.env.VOCABULARIUM_REFERENCE_CACHE ?? '.data/references' });
  const costs = [meter(provider), ...(fallback ? [meter(fallback)] : [])];
  const spent = () => costs.reduce((sum, each) => sum + each.spent(), 0);

  const date = resumed?.date ?? new Date().toISOString();
  const file = values.resume ?? `.data/golden/${date.replace(/[:.]/g, '-')}-bench-${run}${values.part ? `-${values.part}` : ''}${values.ids ? '-ids' : ''}-german.json`;
  const evidence = resumed ?? { date, provider: 'OpenCode Go', model: provider.model, bench: run, references: run !== 'c', fallback: fallback?.model ?? null,
    language: 'en', samples, part: values.part ?? null, ...(run === 'b' ? { routed: inputs.map(input => input.id), from: values.routed } : {}), results: [] };
  await mkdir('.data/golden', { recursive: true });
  const todo = remaining(inputs, samples, evidence.results);
  console.log(`Run ${run}: ${todo.length} cards to write (${evidence.results.length} already in ${file}).`);
  for (const [index, { input, sample }] of todo.entries()) {
    const [before, started] = [spent(), performance.now()];
    const result = await runCard({ provider, input, type: 'german', language: 'en', sample, sessionId: randomUUID(), references, fallback });
    evidence.results.push({ ...result, cost: spent() - before, ms: Math.round(performance.now() - started) });
    await writeFile(file, JSON.stringify(evidence, null, 2) + '\n');
    const total = evidence.results.reduce((sum, each) => sum + (each.cost ?? 0), 0);
    console.log(`${index + 1}/${todo.length} ${input.id} #${sample}: ${result.error ? `failed: ${result.error}` : result.references?.model ?? provider.model} · $${total.toFixed(3)} so far`);
  }
  await database?.end();
  console.log(`Run ${run} finished: ${evidence.results.length} cards, ${evidence.results.filter(each => each.error).length} failed. Next: npm run golden:score -- german ${file}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
