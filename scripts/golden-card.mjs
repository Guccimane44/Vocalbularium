// @ts-nocheck: the golden set's untyped JSON, as scripts/golden-set.mjs.
// One golden input on one module, as the golden set (scripts/golden-set.mjs)
// and the silver set (scripts/silver-set.mjs) both run it: the card, its flags
// against the input's expectation, and the catalog's content checks.
import { generateComponent } from '@vocabularium/domain/modules';
import { facetsOf } from '@vocabularium/domain/parents';
import { filledFacets } from '@vocabularium/domain/content';
import { checkCard } from '@vocabularium/domain/checks';
import { checkTools } from './check-tools.mjs';
import { appliesTo } from '@vocabularium/domain/parents';
import { referencedWriter } from '../src/server/references/writer.mjs';

// A transient service error (such as a rate limit) is tried once more after a
// pause, so the review shows the prompt's results rather than the service's.
export async function steady(call) {
  try { return await call(); }
  catch (error) {
    if (error.code !== 'provider_response') throw error;
    await new Promise(resolve => setTimeout(resolve, 10000));
    return call();
  }
}

// The flags a card's top line records, against the input's expectation (D17,
// K50): `kind` and a German `gramRole` for Languages, `relevance` and `hasFormula`, `hasCode` or `hasEquation` for Expertise,
// `language` for Pronunciation and Creativity (D24, D30); and whether a Languages card gave a meaning in
// this Context (D29).
export function flagsOf(header) {
  if (header.kind === 'pronunciation' || header.kind === 'creativity') return { language: header.language };
  return header.kind === 'expertise' ? { relevance: header.relevance, ...(header.hasFormula ? { hasFormula: header.hasFormula } : {}), ...(header.hasCode ? { hasCode: header.hasCode } : {}), ...(header.hasEquation ? { hasEquation: header.hasEquation } : {}) }
    : { kind: header.kind, ...(header.gramRole ? { gramRole: header.gramRole.toLowerCase() } : {}) };
}
// And, where the input names them, whether a facet is shown on a module's card,
// such as Chinese Grammar teacher only for a Chinese key (0.16.4).
export function unexpected(type, flags, expect = {}, context, shown = []) {
  const wanted = { ...(expect.kind ? { kind: expect.kind } : {}), ...(expect.relevance ? { relevance: expect.relevance } : {}),
    ...(expect.hasFormula ? { hasFormula: expect.hasFormula } : {}), ...(expect.hasCode ? { hasCode: expect.hasCode } : {}), ...(expect.hasEquation ? { hasEquation: expect.hasEquation } : {}),
    ...(expect.language ? { language: expect.language } : {}),
    ...(expect.gramRole?.[type] ? { gramRole: expect.gramRole[type] } : {}),
    // A Languages word's meaning in this Context (D29): never without a Context.
    ...('contextual' in flags ? { contextual: expect.contextual ?? (context ? undefined : false) } : {}) };
  const facets = Object.entries(expect.facets?.[type] ?? {}).filter(([facet, wantedShown]) => shown.includes(facet) !== wantedShown)
    .map(([facet, wantedShown]) => `${facet}: ${wantedShown ? 'not shown, expected shown' : 'shown, expected left out'}`);
  return [...Object.entries(wanted).filter(([flag, value]) => value !== undefined && flags[flag] !== value).map(([flag, value]) => `${flag}: ${flags[flag] ?? 'none'}, expected ${value}`), ...facets];
}

// The result the golden set records for one input on one module: the card and
// what was found wrong with it, or the error that stopped it.
// What the reference checks read from a card's references (D385): the
// etymology of the entry its core named, and every word of its lists, WordNet's
// senses included for an English card.
function checkReferences(references, entry) {
  const entries = references.request.references;
  const thesaurus = references.request.thesaurus ?? [];
  const wordnet = (references.request.wordnet ?? []).flatMap(each => each.senses);
  const words = list => list.flatMap(each => each.words);
  return { ...(entry > 0 && entries[entry - 1]?.etymology ? { etymology: entries[entry - 1].etymology } : {}),
    synonyms: [...entries.flatMap(each => words(each.synonyms ?? [])), ...thesaurus.flatMap(sense => sense.words), ...wordnet.flatMap(sense => sense.synonyms ?? [])],
    antonyms: [...entries.flatMap(each => words(each.antonyms ?? [])), ...thesaurus.flatMap(sense => sense.antonyms ?? []), ...wordnet.flatMap(sense => sense.antonyms ?? [])] };
}

// With `references` (the service generation is given) the card is written as
// generation writes it (D385): from its references, by the fallback when a
// lookup it needs found nothing, its forms from the entry's table.
export async function runCard({ provider, input, type, language, sample, sessionId, references = null, fallback = null }) {
  const module = { id: `golden-${type}`, type, facets: facetsOf(type) };
  // Kept so a failed output can be read in the review, not only its error.
  let raw = null;
  const mismatches = [];
  const found = references ? await references.forSelection(input.key, type) : null;
  let current = null;
  const written = referencedWriter({ references: found, asked: module.facets, provider, fallback,
    send: (writer, extra) => steady(() => writer.generate({ ...current, context: input.context, language, ...extra, sessionId })) });
  try {
    // One request writes the card (D17): the model's JSON (D09), and the markdown per facet it is stored as.
    const content = await generateComponent({ mainKey: input.key, module, onMismatch: ({ facet }) => mismatches.push(facet),
      generate: async request => { current = request; return (raw = await written.generate(request)); } });
    const flags = { ...flagsOf(content.header), ...(content.header.kind === 'word' || content.header.kind === 'sentence' ? { contextual: Boolean(raw?.core?.contextual) } : {}) };
    // The catalog's content checks on the card as the model wrote it (0.16.0), its
    // dropped facets aside: a facet its flags rule out never reaches the user (D17).
    const shown = filledFacets(type, content);
    const given = found ? checkReferences(found, written.state.entry) : undefined;
    const { failures, skipped } = await checkCard(type, { ...raw, facets: Object.fromEntries(Object.entries(raw.facets ?? {}).filter(([facet]) => shown.includes(facet))), ...(given ? { references: given } : {}) }, checkTools);
    // The structural check step 3 asked for (D385): an etymology asked for and left out although its entry has one.
    // Other facets may be left out where the word has none (no antonyms for Weter).
    const missing = given?.etymology && module.facets.includes('etymology') && !shown.includes('etymology') && appliesTo(type, 'etymology', raw.core);
    const checks = [...failures, ...(missing ? [{ part: 'etymology', check: 'requested-facet-present', message: 'asked for, its entry has an etymology, and the card left it out' }] : [])];
    const routed = found ? { model: written.state.wrote.model ?? null, reasons: written.state.routed.reasons, lookups: found.status, entry: written.state.entry, filled: written.state.filled,
      lists: { synonyms: given.synonyms.length > 0, antonyms: given.antonyms.length > 0 } } : undefined;
    return { ...input, sample, parent: type, flags, unexpected: unexpected(type, flags, input.expect, input.context, shown), mismatches, checks, skipped, json: raw, content, facets: shown, ...(routed ? { references: routed } : {}) };
  } catch (error) {
    return { ...input, sample, parent: type, error: error.message, ...(raw ? { content: raw } : {}) };
  }
}
