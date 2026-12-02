import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { InterfaceLanguage } from '@vocabularium/contracts';
import type { CoreValue } from '../catalog/define.js';
import { contentModule, familyOf, folderOf } from '../catalog/index.js';
import { schemaOf } from '../catalog/shape.js';
import type { JsonSchema } from '../catalog/shape.js';
import type { FacetType, ParentType } from '../parents.js';

// The prompt composer (D11): builds a provider-neutral request from a module's
// prompt files in the catalog. A facet's prompt is a fragment; the composer
// joins the core's and the facets' fragments into one request per module and
// adds the rules every request carries (rules.md), which no facet repeats.
// Server-only: it reads the prompt files that ship beside the compiled catalog.

export type Request = Readonly<{
  name: string;
  instructions: string;
  input: Readonly<Record<string, unknown>>;
  schema: JsonSchema;
  maxTokens: number;
}>;

// Room for a module's core and every facet (0.7.0 golden set: 4096 cut some
// off). It stays until real token counts show a smaller budget is safe.
const MAX_TOKENS = 8192;

const texts = new Map<string, string>();
// A prompt file's text, without its final line break.
function read(path: string): string {
  const cached = texts.get(path);
  if (cached !== undefined) return cached;
  const text = readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\n$/, '');
  texts.set(path, text);
  return text;
}
const catalogFile = (path: string) => read(`../catalog/${path}`);
// A module's optional prompt file, or '' when it has none.
const optionalCatalogFile = (path: string) => existsSync(new URL(`../catalog/${path}`, import.meta.url)) ? catalogFile(path) : '';
// A facet's one prompt, which says when it applies, or the core's (D17).
export const facetPrompt = (parent: ParentType, facet: FacetType | 'core') =>
  catalogFile(`${folderOf(parent)}/facets/${facet}/${facet === 'core' ? 'core.prompt.md' : 'prompt.md'}`);

// The language a module writes in when its prompts name {{language}}: the
// account's interface language (D14, K36). The Expertise modules do; the
// Languages modules write in their own language and name none.
const LANGUAGE_NAMES: Readonly<Record<InterfaceLanguage, string>> = {
  en: 'English', ar: 'Arabic', 'zh-Hans': 'Simplified Chinese', fr: 'French', ru: 'Russian', es: 'Spanish'
};

// The Expertise family's writing guide for a language (D15, K41): five
// sections in English, with examples in the language. The first four join
// the request; Length is the unit a {{length:N}} placeholder is restated in.
export const GUIDE_SECTIONS = ['Register', 'Terms', 'As it is', 'Punctuation and spacing', 'Length'] as const;
export function writingGuide(language: InterfaceLanguage): Readonly<Record<typeof GUIDE_SECTIONS[number], string>> {
  const sections = Object.fromEntries(catalogFile(`expertise/writing/${language}.md`).split(/^## /m).slice(1)
    .map(section => { const [heading, ...body] = section.split('\n'); return [heading.trim(), body.join('\n').trim()]; }));
  const headings = Object.keys(sections);
  if (headings.join('|') !== GUIDE_SECTIONS.join('|')) throw new Error(`The ${language} writing guide has the sections ${headings.join(', ')}.`);
  return sections as Record<typeof GUIDE_SECTIONS[number], string>;
}
// A length of N words in the guide's unit: `{n}` is N, `{1.6n}` N times 1.6.
const lengthIn = (unit: string, words: number) =>
  unit.replace(/\{(\d+(?:\.\d+)?)?n\}/g, (_, factor: string | undefined) => String(Math.round(words * Number(factor ?? 1))));

// The instructions for a module: its core (or, for a facet's own Retry, the
// core already written), its facets asked for, then the shared rules and, for
// an Expertise module, the writing guide of the language it writes in (D15).
// With `withPrevious`, the core's Retry keeps the reading of the core it had (D28).
// What the facets rely on from the core (`facets.prompt.md`, optional) follows
// the core's prompt, or the Retry prompt when a facet is written alone, so a
// facet request carries it without the core's whole prompt.
export function moduleInstructions(parent: ParentType, asked: readonly FacetType[], withCore = false, language: InterfaceLanguage = 'en', withPrevious = false, withReferences = false): string {
  const facets = live(parent, asked);
  const folder = folderOf(parent);
  const forFacets = optionalCatalogFile(`${folder}/facets/core/facets.prompt.md`);
  const withFacets = (text: string) => forFacets ? `${text} ${forFacets}` : text;
  const core = withCore ? withFacets(catalogFile(`${folder}/facets/core/retry.prompt.md`))
    : withPrevious ? `${withFacets(facetPrompt(parent, 'core'))}\n${catalogFile(`${folder}/facets/core/reading.prompt.md`)}` : withFacets(facetPrompt(parent, 'core'));
  const sections = facets.map(facet => `- ${facetPrompt(parent, facet)}`);
  const guide = familyOf(parent) === 'expertise' ? writingGuide(language) : null;
  // A module's rules for the dictionary entries beside the request (D385,
  // v0.17.0 step 4), only when the request carries them.
  const references = withReferences ? optionalCatalogFile(`${folder}/references.prompt.md`) : '';
  return [core,
    sections.length ? `In "facets", write only these keys, each left out when it does not apply:\n${sections.join('\n')}` : 'Write "facets" as an empty object.',
    ...(references ? [references] : []),
    read('./rules.md').replace('{{module}}', catalogFile(`${folder}/module.prompt.md`)),
    ...(guide ? [GUIDE_SECTIONS.slice(0, 4).map(heading => guide[heading]).join(' ')] : [])].join('\n')
    .replaceAll('{{language}}', LANGUAGE_NAMES[language] ?? 'English')
    .replace(/\{\{length:(\d+)\}\}/g, (_, words: string) => {
      if (!guide) throw new Error(`${parent} states a length without a writing guide.`);
      return lengthIn(guide.Length, Number(words));
    });
}

// The JSON schema of the result: the core (unless a facet's own Retry supplies
// it) and the facets asked for, each optional.
export function moduleSchema(parent: ParentType, asked: readonly FacetType[], withCore = false, withReferences = false): JsonSchema {
  const facets = live(parent, asked);
  const module = contentModule(parent);
  const facetSchema = schemaOf(Object.fromEntries(facets.map(facet => [facet, module.facets.find(each => each.id === facet)!.shape.schema])), []);
  if (withCore) return schemaOf({ facets: facetSchema });
  // With references, the core names the entry it describes (D385): read by
  // generation, then dropped before the module's shapes check the core.
  const core = withReferences ? withReferenceFields(module.core.shape.schema, parent === 'german') : module.core.shape.schema;
  return schemaOf({ core, facets: facetSchema });
}

// The core's schema with "entry", the number of the reference entry the card
// describes (0 for none), and for German "separable", whether a verb is the
// separable one where its entry has both.
function withReferenceFields(schema: JsonSchema, separable: boolean): JsonSchema {
  const object = schema as JsonSchema & { properties?: Record<string, JsonSchema> };
  return { ...object, properties: { ...(object.properties ?? {}), entry: { type: 'integer' }, ...(separable ? { separable: { type: 'boolean' } } : {}) } } as JsonSchema;
}

// A retired facet a deck still lists is never asked for.
const live = (parent: ParentType, facets: readonly FacetType[]) =>
  facets.filter(facet => !contentModule(parent).facets.find(each => each.id === facet)?.retired);

// One generation attempt for a module instance: its core and the facets that
// apply, or with `core`, a facet's own Retry written for that core. With
// `previous`, the core's Retry writes the core again, keeping its reading (D28).
// A card's Retry sends neither: it composes as a first attempt.
export function composeModule({ module, selectedText, context, facets, core, previous, language, references }: {
  module: Readonly<{ id: string; type: string }>;
  selectedText: string;
  context?: string;
  facets: readonly FacetType[];
  core?: CoreValue;
  // The core the card had, as saved, for the core's Retry (D28).
  previous?: CoreValue;
  // The account's interface language, which the Expertise modules write in.
  language?: InterfaceLanguage;
  // The dictionary entries for the selection (D385): data, like the selection.
  references?: Readonly<Record<string, unknown>>;
}): Request {
  const parent = module.type as ParentType;
  return {
    name: 'vocabulary_parent_module',
    instructions: moduleInstructions(parent, facets, Boolean(core), language, Boolean(previous && !core), Boolean(references)),
    input: { selectedText, ...(context ? { context } : {}), ...(core ? { core } : previous ? { previous } : {}), ...(references ? references : {}), instanceId: module.id },
    schema: moduleSchema(parent, facets, Boolean(core), Boolean(references)),
    maxTokens: MAX_TOKENS
  };
}

// The prompt version (D11): a fingerprint of a request's instructions and
// schema, so it changes whenever a prompt file, the rules or a shape does, and
// never with the selection.
export function promptVersion(request: Pick<Request, 'instructions' | 'schema'>): string {
  return createHash('sha256').update(`${request.instructions}\n${JSON.stringify(request.schema)}`).digest('hex').slice(0, 16);
}
