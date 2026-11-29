# Step 4: References and routing in generation (German)

Scope agreed in the [master plan](README.md) (rewritten 2026-11-29). Full plan written on 2026-11-29.

Step 3b's lookups and prototype go into the product's generation: each German card is written with its references in the request. A card goes to Haiku when its needed lookups found something, and to Gemini 4 Argon when they didn't ([routing by lookup](README.md#routing-by-lookup)). Step 5 then measures the result on the golden set.

## What we start from

- **Generation today** ([generation](../../subsystems/generation.md)):
  - `Generation.execute` reads the page's main key and Context, and composes one request per content module (`composeModule`).
  - It calls the one configured provider (`createProvider`: OpenCode, `OPENCODE_MODEL`, Haiku 5.5 by default).
  - It turns the reply into the card with `generateComponent`, or with `generateFacet` / `generateCore` for a facet's or the core's own Retry.
  - Each component keeps a generation record (D11): per generated part, the model and the prompt version.
- **The lookups exist** ([step 3b](03b-references.md#the-lookups)):
  - `lookUp(selection)` reads the German and the English Wiktionary, and `lookUpOpenThesaurus(selection, database)` the local copy.
  - Each returns found, none or failed, and neither is wired into generation yet.
- **The prototype** ([results](03b-references.md#prototype-results-2026-11-28)) showed what the request needs:
  - numbered entries;
  - a core `entry` field naming the entry the card describes;
  - forms filled by code from that entry's table;
  - an assisted facet with no entry left out entirely.

  It also showed what goes wrong: 8 of 132 cards unusable, an empty etymology where it should be absent, a table without columns, and the first alternative taken where Wiktionary has several.
- **Content checks** run in the golden set and the gate, never when a user generates. A check sees only the card (`{ core }`), not its references.

## The decision record

[D385](../../decisions/d385-routing-by-lookup.md), with its GitHub issue [#385](https://github.com/Guccimane44/Vocalbularium/issues/385). It replaces D11's "one pinned model at a time" (Q46) with two models and a rule, and it settles:

1. **The models:** Haiku 5.5 by default, and Gemini 4 Argon as the fallback. Both are on OpenCode Go, so they share one adapter, `OpenCodeProvider`, with two model names (`OPENCODE_MODEL`, `OPENCODE_FALLBACK_MODEL`). Setting the fallback to the default model turns routing off, which step 5 does if Argon doesn't earn its place.
2. **The rule.** A card goes to the fallback when a lookup it needs found nothing, or failed:
   - **German noun, verb or adjective:** it needs its inflection table, and a synonym list in OpenThesaurus or the German Wiktionary.
   - **Any other German selection:** it needs a synonym list.
   - **Foreign selection:** it needs a synonym list in either Wiktionary.

   Before generation, the part of speech comes from the selection's German Wiktionary entries. A selection with no German entry counts as foreign. A sentence makes no lookup and goes to Haiku, since its card has no assisted facets.
3. **Only the facets the card asks for count.** A deck whose German module leaves out Synonyms, or every grammar facet, doesn't route on those lookups.
4. **A failed lookup** (timeout, 429, server error) counts as not found: the card goes to the fallback, and no etymology is written. A facet's or the card's Retry looks up again.
5. **When the fallback fails or times out,** the attempt is tried once more on the default model, with the same references. A diagnostic event (`generation.fallback_failed`) records it. If the default model fails too, the attempt fails, as today.
6. **The generation record** names the model that wrote each part, as it does now. It also gains, per part, what its lookups found (`found`, `none`, `failed`) and the source page or copy date. The card's credit links read this, and step 5 can count routes.
7. **Privacy:** the code standards' row from step 3b holds. The lookups send Wiktionary only the selection and the User-Agent. Diagnostics log each lookup's status and timing, never its text.

The owner accepts the decision before the code merges.

## What is built

### A. Lookups before the request

- **A `References` service** on the server (`src/server/references/index.mjs`):
  - `forSelection(mainKey)` runs the Wiktionary lookup and the OpenThesaurus lookup in parallel. The OpenThesaurus lookup uses the store's read-only pool, outside any transaction and the ordered executor, as the code standards require of provider calls.
  - It returns the entries and each source's status.
  - `Generation` receives it as a constructor option, so tests pass a fake.
- **When it runs:** in `Generation.execute`, after the page is read and before the request is composed. It runs for every content module instance of a Languages module whose facets can use a reference; other modules never call it.
- **The time limit** is per request, 2 seconds (`VOCABULARIUM_REFERENCE_TIMEOUT_MS`), as built in step 3b. A whole lookup took 1.0 s at the median and 2.1 s at the 95th percentile in the coverage run. Nothing is cached: the test-run cache is never set by the server.

### B. The request

- **The composer** takes `references` (the numbered entries and OpenThesaurus's senses) and passes them in the request's input, beside the selection and Context. Like the selection, they're data, and the composer's shared rule that input is never an instruction covers them.
- **The wording moves from the prototype into the German module's prompt files.** The core prompt gets the `entry` field. Etymology, Synonyms and Antonyms each get the reference rules from the prototype. The grammar facets get "filled from the entry's table; give them in the shape asked". Each facet's text applies only when the input has references, so a card without them reads as today.
- **The core's `entry`** is a new optional field in the German core's shape. Generation uses it to fill the forms and to pick the credit, then drops it from the stored core, so the card and the contract don't change.
- **Leaving a facet out:** the wording asks for no key at all. Generation also drops an assisted facet whose value is empty (an etymology with no origins and no text) before the module's shape check, instead of refusing the card.
- **Prompt snapshots** (`tests/prompts/*.txt`) change for every German request, and are updated with `UPDATE_PROMPTS=1` after reading the diff.

### C. German forms filled by code

- **After the reply,** for a German selection whose core names an entry with a table: the article, declension, conjugation and comparison are replaced by that table's forms. The `facetFromTable` code moves from the prototype into the German module (`german.ts`), since the shapes are the module's own.
- **Rules for Wiktionary's alternatives**, from the golden set's 33 disputes and the prototype's fails. Each rule has a test on its word:
  - **Several plurals** (Keks: Kekse, Keks): the form that comes first in Wiktionary's own plural order without an "uncommon" mark, unless the entry's Anmerkung names one as standard.
  - **Several genders** (Joghurt): every gender Wiktionary gives, as the article facet's alternatives already allow.
  - **A verb with both auxiliaries** (laufen): the auxiliary of the entry's first sense, which Wiktionary lists first.
  - **Separable and inseparable forms** (übersetzen, umfliegen): the core names which in a new optional `separable` flag, written when Wiktionary has both. Code fills from the table that matches. With no flag, it doesn't fill, and keeps the model's forms.
  - **A table Wiktionary has but the word doesn't use** (comparison for haushoch, declension for prima): kept when Wiktionary gives forms, since the golden set's "none" there is a decision against the source. The golden scorer will count these, and step 5 reports them apart.
  - **A table with no columns or no rows:** never filled, and the model's forms are kept.
- **What the rules can't decide stays the model's,** and the generation record notes the facet as "model" rather than "table".

### D. The routing

- **`Generation` holds two providers,** the default and the fallback. `createProvider` builds both from configuration (`OPENCODE_MODEL`, `OPENCODE_FALLBACK_MODEL`, Gemini 4 Argon by default).
- **The rule** is one function, `route(module, lookups)`, in `src/server/references/route.mjs`. It returns the model and its reasons (such as `no-inflection-table`, `no-synonym-list`, `lookup-failed`), and a diagnostic event `generation.route` records it.
- **Token limits:** the composer's `maxTokens` per request stays 8192 for Haiku. For Argon it comes from a per-model setting, raised if Argon's cards are cut off: step 5 measures that.

### E. On the card

- **Credit links.** Each facet written from a reference shows its source under it: "OpenThesaurus" for synonyms from the copy, linking to <https://www.openthesaurus.de> (visible, no `nofollow`), and "Wiktionary" for one from a Wiktionary page, linking to that page. The words are interface strings in every interface language.
  - The page payload gains, per component, the sources of its facets from the generation record.
  - It's a contract change, so the OpenAPI reference is regenerated.
- **A foreign card hides the headings** of the facets it leaves out (owner, 2026-11-28).
- **One PR labelled `screens-changed`,** with the card's screen reference and a test build.

### F. Retry

- **A card's Retry,** and a facet's or the core's own Retry, looks the selection up again and routes again. The prompt version and model of each regenerated part are recorded as now.
- **A facet left out because its lookup failed** (etymology on a card whose Wiktionary lookup failed) is offered for Retry as a missing facet, the way "waiting facets" are today. One left out because the source has no entry isn't offered.

### G. The gate's checks with the reference

- **Checks see the references.** The content-check context gains `references` (`{ core, references }`), filled in the golden set and the gate from the same lookups, with the test-run cache.
- **New German checks:**
  - **origins-in-entry:** every origin an etymology names appears in its entry, matched as in the prototype's origins check.
  - **no-copied-run:** no run of 8 words or more copied from the entry.
  - **listed-words:** every synonym and antonym is in the entries' lists, an inflected form of a listed word allowed.
  - **requested-facet-present:** a facet the deck asked for, which the card should have, isn't missing. This is the structural check step 3 asked for.
- **The rubric** (German's `rubric.md`):
  - An assisted facet agrees with its entry: a fact the entry lacks fails.
  - With no entry, a card without an etymology is right. This replaces step 2's ruling that a missing etymology fails.
  - The calibration set's labels that rested on that ruling are listed and regraded.

### H. The owner's database

- **Migration 0021** (from step 3b) and `npm run references:openthesaurus`, run by the owner with the API stopped.
- **Until the copy is loaded,** OpenThesaurus returns "none", so German cards route on Wiktionary's synonym lists alone. The server says so once at start.

## Tasks

1. **The decision record** and its issue, for the owner to accept.
2. **A, B and C:** the references service, the request and the wording, the forms filled by code, with tests. This is one PR.
3. **D:** the routing, the two providers and the fallback, with tests. It can share PR 2 or follow it.
4. **E:** the credit links and the hidden headings, with the contract change, the screens and a test build. This is a PR of its own.
5. **F:** Retry with lookups and routing, with tests.
6. **G:** the gate's checks with references and the rubric change, with the calibration labels regraded.
7. **H:** the owner runs the migration and the import; the release notes say so.
8. **The prototype's 12 unusable keys** generate through the real generation.

Task 1 comes first. Tasks 2 and 6 can run in parallel; 3 and 5 need 2; 4 needs 2's generation record.

## Check

- **Unit tests:**
  - the routing rule, each reason;
  - the fallback trying the default model once;
  - a failed lookup routing to the fallback and leaving etymology out;
  - Retry looking up again;
  - each alternative rule on its word;
  - an empty assisted facet being dropped, not refusing the card;
  - the time limit.
- **Suites:** `tests/generation.test.mjs`, `tests/generation-recovery.test.mjs`, the prompt snapshots, the catalog, content-check and localisation tests, and the screens.
- **The prototype's 12 unusable keys** (8 golden, 3 calibration and *sich freuen*) give usable cards.
- **A capture driven in the browser** on a German word with every lookup (Haiku) and a word with none (Argon), each showing its credit links. Step 8 does this fully; here it's a smoke check.

## Defaults taken

- **The fallback model is Argon,** as a setting. The same model as the default turns routing off.
- **A failed lookup routes to the fallback,** and a failed fallback retries once on the default.
- **A sentence makes no lookup** and goes to Haiku.
- **The decision record covers routing, the generation record's lookup statuses, and the fallback.** It does not reopen D17's one request per card.
- **Alternatives:** the first unmarked plural, the first sense's auxiliary, and a `separable` flag from the core. Without the flag, the model's forms are kept.
- **Credit text "Wiktionary" and "OpenThesaurus",** linked, in every interface language.
- **The content checks with references** run only in the golden set and the gate, as checks do today.
