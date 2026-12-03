import { sql } from 'drizzle-orm';
import { pgTable, text, integer, bigint, bigserial, primaryKey, check, index, unique, uniqueIndex, foreignKey, customType } from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

// The local owner-testing account is deliberately a singleton. This is not a
// multi-tenant authorization schema. Stable text IDs preserve the wire contract.
export const decks = pgTable('decks', {
  id: text().primaryKey(), name: text().notNull(), ordinal: bigserial({ mode: 'number' }).notNull(),
  view: text().notNull().default('default'),
  // Null keeps the colour derived from the deck's ID (D06).
  colour: text()
}, table => [check('deck_view', sql`${table.view} in ('default')`),
  check('deck_colour', sql`${table.colour} in ('meaning', 'usage', 'roots', 'connections', 'sound', 'notes')`)]);
export const account = pgTable('account', {
  id: integer().primaryKey(), default_deck_id: text().notNull().references(() => decks.id),
  // The interface language (D14); English until the user chooses another.
  language: text().notNull().default('en')
}, table => [check('singleton_account', sql`${table.id} = 1`),
  check('account_language', sql`${table.language} in ('en', 'ar', 'es', 'fr', 'ru', 'zh-Hans')`)]);
export const installations = pgTable('installations', {
  id: text().primaryKey(), epoch: bigint({ mode: 'number' }).notNull(), session_id: text().notNull()
}, table => [check('session_epoch', sql`${table.epoch} > 0`)]);
export const receipts = pgTable('receipts', {
  sequence: bigserial({ mode: 'number' }).primaryKey(), operation_id: text().notNull(),
  fingerprint: text().notNull(), result: text().notNull()
}, table => [unique('receipt_operation').on(table.operation_id)]);
export const credentials = pgTable('credentials', {
  username: text().primaryKey(), salt: text().notNull(), password_hash: text().notNull(),
  account_id: integer().notNull().references(() => account.id)
});
export const loginTokens = pgTable('login_tokens', {
  hash: text().primaryKey(), expires_at: bigint({ mode: 'number' }).notNull(),
  account_id: integer().notNull().references(() => account.id)
}, table => [index('tokens_expiry').on(table.expires_at)]);

// Deck → page → component (Q72).
export const deckModules = pgTable('deck_modules', {
  id: text().primaryKey(), deck_id: text().notNull().references(() => decks.id, { onDelete: 'cascade' }),
  position: integer().notNull(), type: text().notNull(),
  // A parent module's facets in the parent's order (D08); empty for every other module.
  facets: text().array().notNull().default(sql`'{}'::text[]`)
}, table => [unique('deck_module_position').on(table.deck_id, table.position),
  check('deck_module_limit', sql`${table.position} between 0 and 11`),
  // Input modules (D02): one main key and at most one Context per deck.
  uniqueIndex('deck_modules_single_main_key').on(table.deck_id).where(sql`${table.type} = 'main-key'`),
  uniqueIndex('deck_modules_single_context').on(table.deck_id).where(sql`${table.type} = 'context'`)]);
export const pages = pgTable('pages', {
  id: text().primaryKey(), deck_id: text().notNull().references(() => decks.id, { onDelete: 'cascade' }),
  // Capture origin; null for manual pages. The main key itself is a component.
  selected_text: text(), created_at: text().notNull(),
  main_key_sort_key: bytea().notNull().default(sql`'\\x'::bytea`)
}, table => [
  index('pages_deck_created_desc_id').on(table.deck_id, sql`${table.created_at} COLLATE "C" DESC`, sql`${table.id} COLLATE "C" ASC`),
  index('pages_deck_created_asc_id').on(table.deck_id, sql`${table.created_at} COLLATE "C" ASC`, sql`${table.id} COLLATE "C" ASC`),
  index('pages_deck_main_key_asc_id').on(table.deck_id, table.main_key_sort_key, sql`${table.id} COLLATE "C" ASC`),
  index('pages_deck_main_key_desc_id').on(table.deck_id, sql`${table.main_key_sort_key} DESC`, sql`${table.id} COLLATE "C" ASC`),
  index('pages_recent_captures').on(sql`${table.created_at} COLLATE "C" DESC`, sql`${table.id} COLLATE "C" ASC`).where(sql`${table.selected_text} IS NOT NULL`)
]);
// One generation run: the attempts one request started. Since D17 a run
// shares no reading of the main key (migration 0017 drops the interpretation).
export const generationRuns = pgTable('generation_runs', {
  id: text().primaryKey(), page_id: text().notNull().references(() => pages.id, { onDelete: 'cascade' }),
  // Run order.
  ordinal: bigserial({ mode: 'number' }).notNull()
}, table => [index('generation_runs_page').on(table.page_id)]);
// Page-owned modules (D02): every component belongs to one of its page's module
// instances. The instance IDs are the page's own; the deck's are only a template.
export const components = pgTable('components', {
  page_id: text().notNull().references(() => pages.id, { onDelete: 'cascade' }),
  id: text().notNull(), module_instance_id: text().notNull(), module_type: text().notNull(),
  position: integer().notNull(), content: text().notNull(), status: text(), attempt_id: text(),
  facets: text().array().notNull().default(sql`'{}'::text[]`),
  // The generation record (D11): per generated part (the core and each facet),
  // the model and prompt version that produced it, as JSON. Empty before 0.8.0.
  generation: text()
}, table => [primaryKey({ columns: [table.page_id, table.id] }), index('components_attempt').on(table.attempt_id),
  uniqueIndex('components_module_instance').on(table.page_id, table.module_instance_id),
  uniqueIndex('components_single_main_key_module').on(table.page_id).where(sql`${table.module_type} = 'main-key'`),
  uniqueIndex('components_single_context_module').on(table.page_id).where(sql`${table.module_type} = 'context'`),
  // At most twelve modules per page, with the main key always first.
  check('component_limit', sql`${table.position} between 0 and 11`),
  check('component_main_key_first', sql`(${table.module_type} = 'main-key') = (${table.position} = 0)`),
  check('component_status', sql`${table.status} in ('loading', 'completed', 'failed')`)]);
export const componentAttempts = pgTable('component_attempts', {
  id: text().primaryKey(), page_id: text().notNull(), component_id: text().notNull(),
  run_id: text().notNull().references(() => generationRuns.id, { onDelete: 'cascade' }),
  installation_id: text().notNull().references(() => installations.id), session_id: text().notNull(),
  epoch: bigint({ mode: 'number' }).notNull(), module: text().notNull(), state: text().notNull().default('loading'), result: text()
}, table => [foreignKey({ columns: [table.page_id, table.component_id], foreignColumns: [components.page_id, components.id] }).onDelete('cascade'),
  index('component_attempts_session_state').on(table.installation_id, table.session_id, table.state),
  index('component_attempts_page_state').on(table.page_id, table.state), index('component_attempts_run').on(table.run_id),
  check('component_attempt_state', sql`${table.state} in ('loading', 'completed', 'failed')`)]);
// Spoken parts' audio (D24, 0.14.0): one clip per spoken line of a component's
// part (the core or a facet), with its own state, deleted with its component.
// The text and language are kept so a clip can be spoken again; never cached.
// The token changes whenever the clip waits anew, so a job started for an
// earlier version of it cannot store its audio.
export const componentAudio = pgTable('component_audio', {
  page_id: text().notNull(), component_id: text().notNull(), part: text().notNull(), line: integer().notNull(),
  text: text().notNull(), language: text().notNull(), token: text().notNull(), state: text().notNull().default('waiting'), error: text(),
  mime: text(), duration_ms: integer(), bytes: bytea(), created_at: text().notNull()
}, table => [primaryKey({ columns: [table.page_id, table.component_id, table.part, table.line] }),
  foreignKey({ columns: [table.page_id, table.component_id], foreignColumns: [components.page_id, components.id] }).onDelete('cascade'),
  index('component_audio_state').on(table.state),
  check('component_audio_line', sql`${table.line} >= 0`),
  check('component_audio_state', sql`${table.state} in ('waiting', 'generating', 'ready', 'failed')`),
  // A ready clip has its audio; no other state has any.
  check('component_audio_ready', sql`(${table.state} = 'ready') = (${table.bytes} IS NOT NULL AND ${table.mime} IS NOT NULL AND ${table.duration_ms} IS NOT NULL)`)]);
// One-time conversions of stored content (D10, amended a fourth time), each
// recorded by name once applied, so `npm run db:migrate` runs it only once.
export const dataMigrations = pgTable('data_migrations', {
  name: text().primaryKey()
});
// A problem the user reported from the account menu (D336). It keeps what it is
// about as it was, so it outlives the page; a daily agent files it as a GitHub
// issue, with only the text, the screen and the module type, and records its number.
export const reports = pgTable('reports', {
  id: text().primaryKey(), created_at: text().notNull(), text: text().notNull(), screen: text().notNull(),
  page_id: text(), component_id: text(), module_type: text(),
  // The builds of the API and of the extension, as JSON.
  builds: text().notNull(),
  // The page and its components as they were, as JSON; null off a page.
  page: text(),
  // The diagnostic events of the 15 minutes before saving, as JSON; null when the user unticked them.
  logs: text(),
  issue: integer()
}, table => [index('reports_unfiled').on(table.created_at).where(sql`${table.issue} IS NULL`),
  check('report_text', sql`length(${table.text}) between 1 and 2000`)]);

// OpenThesaurus (v0.17.0 step 3b), the one reference kept on this computer:
// its API requires a contact in every request, so a pinned copy of its dump is
// loaded by `npm run references:openthesaurus`. It is source data under CC BY-SA
// 4.0 (credited in src/server/references/openthesaurus-LICENSE.md), not
// generated content. One row per sense, one per word in a sense, one per antonym link.
export const openthesaurusSenses = pgTable('openthesaurus_senses', {
  id: bigint({ mode: 'number' }).primaryKey(),
  // Subject labels and broader senses' first words, as JSON arrays of text.
  categories: text().notNull(), broader: text().notNull()
});
export const openthesaurusTerms = pgTable('openthesaurus_terms', {
  id: bigint({ mode: 'number' }).primaryKey(),
  sense_id: bigint({ mode: 'number' }).notNull().references(() => openthesaurusSenses.id, { onDelete: 'cascade' }),
  word: text().notNull(),
  // "nah (räumlich)" and "sich freuen" are found as nah and freuen.
  bare: text().notNull(),
  // umgangssprachlich, derb, gehoben… or null.
  level: text()
}, table => [index('openthesaurus_terms_word').on(table.word), index('openthesaurus_terms_bare').on(table.bare), index('openthesaurus_terms_sense').on(table.sense_id)]);
export const openthesaurusAntonyms = pgTable('openthesaurus_antonyms', {
  term_id: bigint({ mode: 'number' }).notNull().references(() => openthesaurusTerms.id, { onDelete: 'cascade' }),
  antonym_id: bigint({ mode: 'number' }).notNull().references(() => openthesaurusTerms.id, { onDelete: 'cascade' })
}, table => [primaryKey({ columns: [table.term_id, table.antonym_id] })]);
// The copy loaded: its export date and the SHA-256 of the dump it came from.
export const openthesaurusCopy = pgTable('openthesaurus_copy', {
  id: integer().primaryKey(), exported: text().notNull(), sha256: text().notNull(), loaded_at: text().notNull()
}, table => [check('openthesaurus_copy_singleton', sql`${table.id} = 1`)]);

// Open English WordNet (v0.17.0 step 9), English's local reference beside the
// English Wiktionary: synonyms, antonyms, a gloss per sense and the irregular
// forms. A pinned copy of its 2025 release is loaded by
// `npm run references:wordnet`. It is source data under CC BY 4.0 over the
// Princeton WordNet licence (credited in src/server/references/wordnet-LICENSE.md),
// not generated content. One row per synset, one per sense of a word, one per irregular form.
export const wordnetSynsets = pgTable('wordnet_synsets', {
  // oewn-02332897-n; part of speech n, v, a, s (an adjective satellite) or r.
  id: text().primaryKey(), pos: text().notNull(),
  definition: text().notNull(), example: text(),
  // The synset's words, and its broader synsets' first words, as JSON arrays of text.
  words: text().notNull(), broader: text().notNull()
});
export const wordnetSenses = pgTable('wordnet_senses', {
  id: text().primaryKey(),
  synset_id: text().notNull().references(() => wordnetSynsets.id, { onDelete: 'cascade' }),
  // The word as WordNet writes it, and lower-cased for a capitalised capture.
  lemma: text().notNull(), key: text().notNull(),
  // The entry's part of speech, and the sense's place in it (WordNet lists the commonest sense first).
  pos: text().notNull(), rank: integer().notNull(),
  // The words WordNet marks as this sense's antonyms, and for an adjective
  // satellite with none, its head adjective's (dry for arid), as JSON arrays of text.
  antonyms: text().notNull(), indirect: text().notNull()
}, table => [index('wordnet_senses_lemma').on(table.lemma), index('wordnet_senses_key').on(table.key)]);
export const wordnetForms = pgTable('wordnet_forms', {
  // An irregular form (mice, went, better) and the entry it belongs to.
  form: text().notNull(), lemma: text().notNull(), pos: text().notNull()
}, table => [primaryKey({ columns: [table.form, table.lemma, table.pos] }), index('wordnet_forms_lemma').on(table.lemma)]);
// The copy loaded: its edition and the SHA-256 of the file it came from.
export const wordnetCopy = pgTable('wordnet_copy', {
  id: integer().primaryKey(), edition: text().notNull(), sha256: text().notNull(), loaded_at: text().notNull()
}, table => [check('wordnet_copy_singleton', sql`${table.id} = 1`)]);

// CC-CEDICT (v0.17.0 step 9), Chinese's local reference beside the English
// Wiktionary: each headword's readings and English glosses. A pinned copy of
// MDBG's export is loaded by `npm run references:cedict`. It is source data
// under CC BY-SA 4.0 (credited in src/server/references/cedict-LICENSE.md),
// not generated content. One row per entry, in the export's order.
export const cedictEntries = pgTable('cedict_entries', {
  // The entry's line among the export's entries, so a word's entries keep their order.
  id: integer().primaryKey(),
  // 銀行 and 银行: a selection is found by either.
  traditional: text().notNull(), simplified: text().notNull(),
  // The reading as the export writes it, in numbered pinyin per syllable: yin2 hang2, nu:3 er2.
  pinyin: text().notNull(),
  // The English glosses, as a JSON array of text.
  definitions: text().notNull()
}, table => [index('cedict_entries_simplified').on(table.simplified), index('cedict_entries_traditional').on(table.traditional)]);
// The copy loaded: the export's date and the SHA-256 of the file it came from.
export const cedictCopy = pgTable('cedict_copy', {
  id: integer().primaryKey(), exported: text().notNull(), sha256: text().notNull(), loaded_at: text().notNull()
}, table => [check('cedict_copy_singleton', sql`${table.id} = 1`)]);
