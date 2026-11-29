import Type from 'typebox';
import { BrowserSessionSchema, OperationIdSchema } from './base.js';

// Deck → page → component (Q72) with page-owned modules (D02, 0.5.0). Pages own
// their module instances; the deck configuration is only the template for page creation.

export const ViewDefinitionSchema = Type.Object({
  module: Type.Literal('default')
}, { additionalProperties: false });
// Q13 block document. The main key, Context and Text hold plain text, stored
// as one paragraph block so the text round-trips byte for byte.
export const ParagraphBlockSchema = Type.Object({
  type: Type.Literal('paragraph'),
  text: Type.String()
}, { additionalProperties: false });

// The provider's result for a parent module is checked against the shapes its
// module defines in the catalog (D11); only what is stored is a contract.
const Filled = Type.String({ minLength: 1, maxLength: 2000 });

// A parent module's stored content (D09, amended): the core's top line, kept
// structured and never edited, then the core and each facet with content as
// one markdown text. A facet without content has no entry.
const Markdown = Type.String({ maxLength: 8000 });
// A facet's ID, as its module's catalog folder names it.
const FacetIdSchema = Type.String({ pattern: '^[a-z][a-z0-9-]{0,39}$' });
// The most facets a parent holds; the facet window stops a pick beyond it (0.16.4).
export const MAX_FACETS = 12;
// Since D17 a Languages card's top line carries its own reading: word or
// sentence, the key's language and, for a German word, its grammatical role;
// an Expertise card's carries the key and its case, which is not shown; a
// Pronunciation card's, the key and its language (D24); a Creativity card's,
// the key and the language it writes in (D30).
export const ParentHeaderSchema = Type.Union([
  // The language is blank on a card written by hand until a Retry fills it (D10, amended a fourth time).
  Type.Object({ kind: Type.Literal('word'), language: Type.String(), key: Filled, romanization: Type.Optional(Filled), gramRole: Type.Optional(Filled) }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal('sentence'), language: Type.String(), key: Filled, romanization: Type.Optional(Filled) }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal('expertise'), key: Filled, relevance: Type.Union([Type.Literal('subject'), Type.Literal('neighbouring'), Type.Literal('unrelated')]),
    hasFormula: Type.Optional(Type.Union([Type.Literal('yes'), Type.Literal('no')])), hasCode: Type.Optional(Type.Union([Type.Literal('yes'), Type.Literal('no')])),
    // Chemistry's Equation facet follows it (D30).
    hasEquation: Type.Optional(Type.Union([Type.Literal('yes'), Type.Literal('no')])) }, { additionalProperties: false }),
  // A Pronunciation card's (D24): the key's language as an ISO 639-1 code, or
  // `other`, blank until generated, and the key.
  Type.Object({ kind: Type.Literal('pronunciation'), language: Type.String({ maxLength: 8 }), key: Filled }, { additionalProperties: false }),
  // A Creativity card's (D30): the language it writes in, the key's, as an ISO
  // 639-1 code or `other`, blank until generated, and the key.
  Type.Object({ kind: Type.Literal('creativity'), language: Type.String({ maxLength: 8 }), key: Filled }, { additionalProperties: false })
]);
export const ParentBlockSchema = Type.Object({
  type: Type.Literal('parent'),
  header: ParentHeaderSchema,
  core: Markdown,
  // Keyed by facet ID (D25): the module catalog, not this contract, decides
  // which facets a parent has.
  facets: Type.Record(FacetIdSchema, Markdown, { maxProperties: MAX_FACETS, additionalProperties: false })
}, { additionalProperties: false });

export const BlockDocumentSchema = Type.Object({
  version: Type.Literal(1),
  blocks: Type.Array(Type.Union([ParagraphBlockSchema, ParentBlockSchema]))
}, { additionalProperties: false });

export const ComponentStatusSchema = Type.Union([
  Type.Literal('loading'), Type.Literal('completed'), Type.Literal('failed')
]);
// Every module counts: main key, Context, Text, and content modules.
export const MAX_MODULES = 12;

// A parent module's facets (D08): in a deck, in the parent's order; on a page,
// in the card's own order, which the user may change (D26). Other modules have none.
export const FacetListSchema = Type.Array(Type.String({ minLength: 1 }), { maxItems: MAX_FACETS });
export const ModuleInstanceSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  type: Type.String({ minLength: 1 }),
  facets: Type.Optional(FacetListSchema)
}, { additionalProperties: false });
// A deck's colour is one of the six module family colours (D06). A deck the
// user has not coloured has none and shows the colour derived from its ID.
export const DeckColourSchema = Type.Union([
  Type.Literal('meaning'), Type.Literal('usage'), Type.Literal('roots'),
  Type.Literal('connections'), Type.Literal('sound'), Type.Literal('notes')
]);
export const DeckConfigurationSchema = Type.Object({
  id: Type.Optional(Type.String({ minLength: 1 })),
  name: Type.String({ minLength: 1 }),
  colour: Type.Optional(Type.Union([DeckColourSchema, Type.Null()])),
  // The main key module first; Context replaces the earlier captureContext setting.
  modules: Type.Array(ModuleInstanceSchema, { minItems: 1, maxItems: MAX_MODULES }),
  view: ViewDefinitionSchema
}, { additionalProperties: false });
export const DeckConfigurationSnapshotSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  modules: Type.Array(ModuleInstanceSchema, { minItems: 1, maxItems: MAX_MODULES })
}, { additionalProperties: false });

// Each component belongs to one of its page's module instances. Instance IDs
// are the page's own, never the deck's.
export const ComponentSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  moduleInstanceId: Type.String({ minLength: 1 }),
  moduleType: Type.String({ minLength: 1 }),
  facets: Type.Optional(FacetListSchema),
  // Facets added since the parent's last attempt; they wait for the next Retry.
  waitingFacets: Type.Optional(FacetListSchema),
  // The facet the current attempt regenerates on its own (0.7.3), and the
  // facet whose own Retry last failed; the rest of the content stays meanwhile.
  retryingFacet: Type.Optional(Type.String({ minLength: 1 })),
  failedFacet: Type.Optional(Type.String({ minLength: 1 })),
  content: BlockDocumentSchema,
  // The pages each facet was written from (D385), by facet ID, for its credit
  // link: a Wiktionary page, or https://www.openthesaurus.de. Absent without any.
  sources: Type.Optional(Type.Record(Type.String({ minLength: 1 }), Type.Array(Type.String({ minLength: 1 }), { minItems: 1 }))),
  // Null when the component has never had a generation attempt.
  status: Type.Union([ComponentStatusSchema, Type.Null()]),
  attemptId: Type.Union([Type.String({ minLength: 1 }), Type.Null()])
}, { additionalProperties: false });
export const PageSchema = Type.Object({
  id: Type.String({ minLength: 1 }),
  deckId: Type.String({ minLength: 1 }),
  // Capture origin; null for manually created pages.
  selectedText: Type.Union([Type.String(), Type.Null()]),
  createdAt: Type.String({ minLength: 1 }),
  // In page order; the main key is always first.
  components: Type.Array(ComponentSchema, { minItems: 1, maxItems: MAX_MODULES }),
  status: Type.Union([ComponentStatusSchema, Type.Null()])
}, { additionalProperties: false });

const OpenRequest = { additionalProperties: true } as const;
export const PageCapturePayloadSchema = Type.Object({
  session: BrowserSessionSchema,
  mainKey: Type.String({ minLength: 1 }),
  context: Type.Optional(Type.String()),
  snapshot: DeckConfigurationSnapshotSchema
}, OpenRequest);
export const PageCaptureRequestSchema = Type.Object({
  operationId: OperationIdSchema,
  payload: PageCapturePayloadSchema,
  recoverySession: Type.Optional(BrowserSessionSchema)
}, OpenRequest);
export const DeckConfigurationSaveRequestSchema = Type.Object({
  operationId: OperationIdSchema,
  payload: Type.Object({ deck: DeckConfigurationSchema }, OpenRequest)
}, OpenRequest);
// Manual creation copies the deck's modules; the user's Context and Text values
// are keyed by the deck instance they fill.
export const InitialContentSchema = Type.Object({
  moduleInstanceId: Type.String({ minLength: 1 }),
  content: BlockDocumentSchema
}, OpenRequest);
export const PageCreatePayloadSchema = Type.Object({
  deckId: Type.String({ minLength: 1 }),
  mainKey: Type.String({ minLength: 1 }),
  initial: Type.Optional(Type.Array(InitialContentSchema, { maxItems: MAX_MODULES }))
}, OpenRequest);
export const PageCreateRequestSchema = Type.Object({
  operationId: OperationIdSchema,
  payload: PageCreatePayloadSchema
}, OpenRequest);
export const ComponentChangeSchema = Type.Object({
  componentId: Type.String({ minLength: 1 }),
  content: BlockDocumentSchema,
  // A facet edited on its own (D10, 0.7.5): only that facet's text is taken
  // from `content`, over the component as stored.
  facet: Type.Optional(Type.String({ minLength: 1 })),
  // The core edited on its own (0.16.2, D10 amended): only the core's text is
  // taken from `content`, over the component as stored.
  core: Type.Optional(Type.Literal(true))
}, OpenRequest);
export const PageSavePayloadSchema = Type.Object({
  pageId: Type.String({ minLength: 1 }),
  changes: Type.Array(ComponentChangeSchema)
}, OpenRequest);
export const PageSaveRequestSchema = Type.Object({
  operationId: OperationIdSchema,
  payload: PageSavePayloadSchema
}, OpenRequest);

// Shaping: each step is one ordered operation, saved immediately.
// Positions count from 0, where the main key always stays.
const Position = Type.Integer({ minimum: 1, maximum: MAX_MODULES - 1 });
export const ModuleAddPayloadSchema = Type.Object({
  pageId: Type.String({ minLength: 1 }),
  type: Type.String({ minLength: 1 }),
  position: Type.Optional(Position)
}, OpenRequest);
export const ComponentDeletePayloadSchema = Type.Object({
  pageId: Type.String({ minLength: 1 }),
  componentId: Type.String({ minLength: 1 })
}, OpenRequest);
export const ComponentMovePayloadSchema = Type.Object({
  pageId: Type.String({ minLength: 1 }),
  componentId: Type.String({ minLength: 1 }),
  position: Position
}, OpenRequest);
// Facets (D08) join or leave one parent component; a facet lands only on a
// parent of its own type.
export const FacetChangePayloadSchema = Type.Object({
  pageId: Type.String({ minLength: 1 }),
  componentId: Type.String({ minLength: 1 }),
  // The facet's parent type: German Examples and Chinese Examples are different facets.
  parent: Type.String({ minLength: 1 }),
  facet: Type.String({ minLength: 1 })
}, OpenRequest);
// A facet moves among its card's facets (D26); the position counts from 0.
export const FacetMovePayloadSchema = Type.Object({
  pageId: Type.String({ minLength: 1 }),
  componentId: Type.String({ minLength: 1 }),
  parent: Type.String({ minLength: 1 }),
  facet: Type.String({ minLength: 1 }),
  position: Type.Integer({ minimum: 0, maximum: MAX_FACETS - 1 })
}, OpenRequest);
export const FacetMoveRequestSchema = Type.Object({ operationId: OperationIdSchema, payload: FacetMovePayloadSchema }, OpenRequest);
export const FacetAddRequestSchema = Type.Object({ operationId: OperationIdSchema, payload: FacetChangePayloadSchema }, OpenRequest);
export const FacetDeleteRequestSchema = Type.Object({ operationId: OperationIdSchema, payload: FacetChangePayloadSchema }, OpenRequest);
export const ModuleAddRequestSchema = Type.Object({ operationId: OperationIdSchema, payload: ModuleAddPayloadSchema }, OpenRequest);
export const ComponentDeleteRequestSchema = Type.Object({ operationId: OperationIdSchema, payload: ComponentDeletePayloadSchema }, OpenRequest);
export const ComponentMoveRequestSchema = Type.Object({ operationId: OperationIdSchema, payload: ComponentMovePayloadSchema }, OpenRequest);

export const PageDeleteRequestSchema = Type.Object({
  operationId: OperationIdSchema,
  payload: Type.Object({ pageId: Type.String({ minLength: 1 }) }, OpenRequest)
}, OpenRequest);
export const GenerationTargetSchema = Type.Union([
  Type.Object({ scope: Type.Literal('missing') }, OpenRequest),
  Type.Object({ scope: Type.Literal('page') }, OpenRequest),
  Type.Object({ scope: Type.Literal('component'), componentId: Type.String({ minLength: 1 }) }, OpenRequest),
  // One facet of a parent component (0.7.3): its section alone, the rest kept.
  Type.Object({ scope: Type.Literal('facet'), componentId: Type.String({ minLength: 1 }), facet: Type.String({ minLength: 1 }) }, OpenRequest),
  // A parent component's core alone (D28, 0.16.3): its reading and flags kept, every facet as it is.
  Type.Object({ scope: Type.Literal('core'), componentId: Type.String({ minLength: 1 }) }, OpenRequest)
]);
export const PageGeneratePayloadSchema = Type.Object({
  pageId: Type.String({ minLength: 1 }),
  target: GenerationTargetSchema,
  session: BrowserSessionSchema,
  // Retries replace content, so they carry the digest of what the user confirmed.
  confirmation: Type.Optional(Type.String({ minLength: 1 }))
}, OpenRequest);
export const PageGenerateRequestSchema = Type.Object({
  operationId: OperationIdSchema,
  payload: PageGeneratePayloadSchema
}, OpenRequest);

export type ModuleInstance = Type.Static<typeof ModuleInstanceSchema>;
export type DeckColour = Type.Static<typeof DeckColourSchema>;
export type DeckConfiguration = Type.Static<typeof DeckConfigurationSchema>;
export type DeckConfigurationSnapshot = Type.Static<typeof DeckConfigurationSnapshotSchema>;
export type Component = Type.Static<typeof ComponentSchema>;
export type Page = Type.Static<typeof PageSchema>;
export type GenerationTarget = Type.Static<typeof GenerationTargetSchema>;
export type PageCreateRequest = Type.Static<typeof PageCreateRequestSchema>;
export type PageSaveRequest = Type.Static<typeof PageSaveRequestSchema>;
export type ModuleAddRequest = Type.Static<typeof ModuleAddRequestSchema>;
export type ComponentDeleteRequest = Type.Static<typeof ComponentDeleteRequestSchema>;
export type ComponentMoveRequest = Type.Static<typeof ComponentMoveRequestSchema>;
export type FacetChangePayload = Type.Static<typeof FacetChangePayloadSchema>;
export type FacetAddRequest = Type.Static<typeof FacetAddRequestSchema>;
export type FacetMoveRequest = Type.Static<typeof FacetMoveRequestSchema>;
export type FacetDeleteRequest = Type.Static<typeof FacetDeleteRequestSchema>;
export type BlockDocument = Type.Static<typeof BlockDocumentSchema>;
export type ParagraphBlock = Type.Static<typeof ParagraphBlockSchema>;
export type ParentBlock = Type.Static<typeof ParentBlockSchema>;
export type ParentHeader = Type.Static<typeof ParentHeaderSchema>;
export type ComponentStatus = Type.Static<typeof ComponentStatusSchema>;
export type ViewDefinition = Type.Static<typeof ViewDefinitionSchema>;
export type PageDeleteRequest = Type.Static<typeof PageDeleteRequestSchema>;
export type PageGenerateRequest = Type.Static<typeof PageGenerateRequestSchema>;
export type PageCaptureRequest = Type.Static<typeof PageCaptureRequestSchema>;
export type DeckConfigurationSaveRequest = Type.Static<typeof DeckConfigurationSaveRequestSchema>;
