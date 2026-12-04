// Runs the content modules' golden sets (D08, D11, C8) against the live
// provider and writes the outputs for the owner's review, every set that
// scripts/golden-sets.mjs reads from tests/golden. It calls the provider
// directly, without the API, database or extension, and spends provider usage:
// OpenCode Go's, or with GOLDEN_MODEL=claude-code/<model> the owner's Claude plan
// (scripts/claude-code.mjs), which never calls Go and so writes routed cards itself.
// Usage: npm run smoke:generation -- [module] [language] [samples], such as
// `computer-science zh-Hans 3`: the language is the preference the Expertise
// modules write in (English by default), and each input runs `samples` times.
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { OpenCodeProvider } from '../src/server/opencode.mjs';
import { goldenWriter } from './claude-code.mjs';
import { createReferences } from '../src/server/references/index.mjs';
import { PARENTS } from '@vocabularium/domain/parents';
import { goldenSets } from './golden-sets.mjs';
import { runCard } from './golden-card.mjs';
import { meter } from './meter.mjs';
import { INTERFACE_LANGUAGES } from '@vocabularium/contracts';

const [only, language = 'en', count = '1'] = process.argv.slice(2);
if (!INTERFACE_LANGUAGES.includes(language)) throw new Error(`Unknown language ${language}; use one of ${INTERFACE_LANGUAGES.join(', ')}.`);
const samples = Number(count);
if (!Number.isInteger(samples) || samples < 1) throw new Error('Samples must be a whole number of at least 1.');
const sets = goldenSets().map(set => ({ types: set.modules.filter(type => !only || type === only), inputs: set.inputs })).filter(set => set.types.length);
const { provider, model, service, viaClaude } = goldenWriter(process.env);
// German, English and Chinese cards are written as generation writes them (D385): from their references, by the
// fallback when a needed lookup finds nothing. Wiktionary's answers are kept under .data/references/ for reruns;
// OpenThesaurus, WordNet and CC-CEDICT are read from DATABASE_URL's copies. VOCABULARIUM_REFERENCES=off writes them without.
const withReferences = (process.env.VOCABULARIUM_REFERENCES ?? 'on') !== 'off';
const database = withReferences && process.env.DATABASE_URL ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 }) : null;
const references = withReferences ? createReferences({ database, cache: process.env.VOCABULARIUM_REFERENCE_CACHE ?? '.data/references' }) : null;
const fallbackModel = process.env.OPENCODE_FALLBACK_MODEL ?? 'gemini-4-argon';
// Argon is on Go only: through Claude Code a card that would route is written by the same model, its reasons kept.
const fallback = withReferences && !viaClaude && fallbackModel !== provider.model ? new OpenCodeProvider({ model: fallbackModel }) : null;
// The fallback's calls count too: a routed card costs what Argon spent on it.
const meters = [meter(provider), ...(fallback ? [meter(fallback)] : [])];
const spent = () => meters.reduce((sum, each) => sum + each.spent(), 0);
// A run of one module names it, so the step 5 report reads a gate's run by that module's rubric.
const evidence = { date: new Date().toISOString(), provider: service, model, ...(only ? { module: only } : {}), ...(references ? { references: true, fallback: fallback?.model ?? null } : {}), language, samples, results: [] };
for (const { types, inputs } of sets) for (const input of inputs) for (let sample = 1; sample <= samples; sample++) {
  const sessionId = randomUUID();
  for (const type of types) {
    // Each card's cost, from the service's count, and its time, retries included (M7).
    const [before, started] = [spent(), performance.now()];
    const result = await runCard({ provider, input, type, language, sample, sessionId, references, fallback });
    evidence.results.push({ ...result, cost: spent() - before, ms: Math.round(performance.now() - started) });
  }
}
await database?.end();
const json = value => `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``;
// The stored markdown, the core then each facet under its label, as the card shows it.
const markdown = content => ['```markdown', content.core, ...Object.entries(content.facets).flatMap(([facet, text]) => ['', `## ${facet}`, text]), '```'].join('\n');
// The language and module keep runs started in the same millisecond apart.
const stamp = `${evidence.date.replace(/[:.]/g, '-')}-${language}${only ? `-${only}` : ''}`;
await mkdir('.data/golden', { recursive: true });
await writeFile(`.data/golden/${stamp}.json`, JSON.stringify(evidence, null, 2) + '\n');
const review = [`# Golden set ${evidence.date}`, '', `Model: ${evidence.model} · Language: ${language}${samples > 1 ? ` · ${samples} samples per input` : ''}`, '',
  ...evidence.results.flatMap(result => [`## ${result.parent ? `${PARENTS[result.parent].label}: ` : ''}${result.key}${samples > 1 ? ` (${result.sample})` : ''}`, '',
    `${result.why}${result.context ? ` · Context: ${result.context}` : ''}${result.flags ? ` · flags ${JSON.stringify(result.flags)}` : ''}`, '',
    ...(result.unexpected?.length ? [`**Unexpected flags:** ${result.unexpected.join('; ')}`, ''] : []),
    ...(result.mismatches?.length ? [`**Facets the flags rule out, dropped:** ${result.mismatches.join(', ')}`, ''] : []),
    ...(result.references?.reasons?.length ? [`**Routes:** ${result.references.reasons.join(', ')}${evidence.fallback ? `, written by ${result.references.model}` : ', written here by the same model'}`, ''] : []),
    ...(result.checks?.length ? [`**Checks failed:** ${result.checks.map(check => `${check.part}.${check.check}: ${check.message}`).join('; ')}`, ''] : []),
    result.error ? `**Failed:** ${result.error}${result.content ? `\n\n${json(result.content)}` : ''}` : `Facets shown: ${result.facets.join(', ') || 'none'}\n\n${markdown(result.content)}\n\n${json(result.json)}`, ''])].join('\n');
await writeFile(`.data/golden/${stamp}.md`, review);
const failed = evidence.results.filter(result => result.error).length;
const flagged = evidence.results.filter(result => result.unexpected?.length).length;
const dropped = evidence.results.reduce((sum, result) => sum + (result.mismatches?.length ?? 0), 0);
const checked = evidence.results.filter(result => result.checks?.length).length;
const wouldRoute = viaClaude ? evidence.results.filter(result => result.references?.reasons?.length).length : 0;
console.log(`Golden set finished: ${evidence.results.length - failed} outputs, ${failed} failures, ${flagged} with unexpected flags, ${checked} failing a content check, ${dropped} facets dropped${viaClaude && references ? `, ${wouldRoute} that would route to ${fallbackModel}` : ''}. Review .data/golden/${stamp}.md.`);
