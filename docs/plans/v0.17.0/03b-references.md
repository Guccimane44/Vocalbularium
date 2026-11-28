# Step 3b: References (German)

Scope agreed in the [master plan](README.md) (owner, 2026-11-26). Full plan written on 2026-11-28, after the owner settled every source question.

The second pillar. Etymology, synonyms, antonyms and German inflection are written with a dictionary entry beside the request, as facts for the model to draw on. A reference is never copied into a card. This step builds the lookups for those facets and a prototype showing how much a reference helps, so the next steps can build them into generation and measure them ([master plan](README.md#routing-by-lookup)). Building the lookups into generation is step 4's work (step 7's until the master plan was rewritten on 2026-11-29); nothing here changes what a user's card gets.

## What we start from

- **Facets describe the selection** ([D374](../../decisions/d374-selection-facets.md)). The word to look up is always the selection, known before generation, so a card stays one request. For a foreign selection, the etymology is the selection's own, and synonyms and antonyms are in its own language. Grammar facets appear only on a German selection.
- **Etymology is checked against its entry, not for truth** (owner, 2026-11-27). Step 3 showed even Opus misses most invented histories from memory ([step 3](03-judge.md#held-out-results-2026-11-27)). So a card's etymology says what its Wiktionary entry says and adds nothing, and with no entry the card has no etymology.
- **Inflection becomes a reference** (owner, 2026-11-28). The step 1 scorer's fail rates for Haiku: declension 19%, conjugation 14%, article 13%.
- **Tools already built.** `scripts/wiktionary.mjs` (step 3) reads a German page's Herkunft through the MediaWiki API. `scripts/golden-draft.mjs` (step 1) reads a German page and its Flexion page and expands the inflection templates through Wiktionary itself (`action=expandtemplates`). Both are measuring scripts. The lookups below take their parsing, not their caching.
- **The golden set's inflection references were drafted from the German Wiktionary**, then checked against DWDS. 33 of the 150 words needed a decision against Wiktionary: several genders, several plurals, forms Wiktionary calls uncommon, or a form DWDS doesn't give as standard (`disputes` in `tests/golden/german/references.json`). So comparing a table from Wiktionary with the golden references mostly measures the parser and those decisions, not Wiktionary against an independent source.
- **D32** (German tables filled from an imported Wiktionary) was built only on the `claude/german-tables` branch. That branch is no longer in this repository or on GitHub, so nothing is reused from it.

## Sources (owner, 2026-11-26 to 28)

| Facet | German selection | Foreign selection | How it is read |
| --- | --- | --- | --- |
| Etymology | de.wiktionary: Herkunft | de.wiktionary or en.wiktionary, in the selection's language section: which comes first is decided by the coverage run | live, MediaWiki API |
| Synonyms | OpenThesaurus, plus de.wiktionary's Synonyme | de.wiktionary's Synonyme or en.wiktionary's Synonyms, as for etymology | OpenThesaurus from a local copy; Wiktionary live |
| Antonyms | de.wiktionary: Gegenwörter first, then OpenThesaurus's antonyms to fill gaps | de.wiktionary's Gegenwörter or en.wiktionary's Antonyms, as for etymology | as above |
| Article, declension, conjugation, comparison | de.wiktionary: the Übersicht templates and the Flexion page | none (D374) | live, templates expanded by Wiktionary |

Case (which case a preposition takes) is small and rarely wrong, so it stays unassisted.

**Why these sources.** The OpenThesaurus research (2026-11-28) looked up 60 common German words from the golden set:

| | Synonyms | Antonyms |
| --- | --- | --- |
| OpenThesaurus | 59 of 60 | 22 of 60 |
| German Wiktionary | 48 of 60 | 47 of 60 |
| Either | 59 of 60 | 50 of 60 |

The sample was picked by hand, not at random. The prototype measures coverage on the whole golden set. Both sources' lists are given to the model when both have one, since the page is fetched anyway.

**Not used.** Pfeifer's *Etymologisches Wörterbuch* on DWDS is better than Wiktionary, but DWDS's terms need explicit permission for automated queries and for reuse, and the owner decided not to ask the BBAW (2026-11-28). So no script fetches dwds.de, and a check against Pfeifer is done by a person in a browser. Until 2026-11-28 one script did: `golden:draft` read DWDS's grammar line for `--check` and its frequency API for new items. Task 1 stopped both: `--check` now reads entry pages a person saved from the browser, and a missing frequency class is listed for a person to fill.

## Terms, credit and privacy (owner, 2026-11-28)

- **No share-alike on cards.** A card states facts from a reference in its own words, so it is not put under the source's licence. This holds for synonym lists too, which repeat a source's words.
- **Credit on the card.** Each assisted facet shows its source. Synonyms from OpenThesaurus show a visible, followed link to <https://www.openthesaurus.de> (no `nofollow`), as its API page asks. A facet from Wiktionary links to the page it came from. The credit text is an interface string, in every interface language. This changes the card screen, so step 7 updates the screen reference and the screens check with it.
- **The OpenThesaurus copy keeps its licence.** It is used under CC BY-SA 4.0 (OpenThesaurus also offers the LGPL). It ships as its own data with its own licence and credit file. That file names Daniel Naber and openthesaurus.de, links CC BY-SA 4.0, and says what was changed ("converted to PostgreSQL tables and trimmed"). The form-to-base-form table comes from Morphy, also CC BY-SA 4.0, and is credited the same way if it is used.
- **The Wiktionary User-Agent** is `Vocabularium/<version> (https://github.com/Guccimane44/Vocalbularium)`. Wikimedia's User-Agent policy asks for a contact, and limits a client without one to 10 requests a minute, against 200 with one. No email or other personal details go in it.
- **What leaves the computer.** A lookup sends the selected word and that User-Agent, and nothing else: never the user's sentence, page or account. The code standards' privacy table gets a row saying so, enforced by a test that inspects every request a lookup makes.

## The lookups

One module per source under `src/server/references/`, each taking the selection and returning `{ status: 'found' | 'none' | 'failed', entries, source }`. `entries` is everything the source has for the selection, in order, and `source` says where it came from: the page URL and revision, or the OpenThesaurus copy's date. `failed` (a timeout, a 429, a server error) is kept apart from `none`, so step 7 can offer Retry on a facet whose lookup failed but not on one whose source has nothing. Like every provider call, a lookup never runs inside a database transaction or the ordered executor.

**Wiktionary** (`wiktionary.mjs`):

- **One request to each host per card,** in parallel: de.wiktionary for the selection's page, and its `Flexion:` page when the German entry is a verb or an adjective (`action=query` with several titles), and en.wiktionary for the selection's page. A third request expands the inflection templates (`action=expandtemplates`), as `golden-draft.mjs` does. So a card makes three or four requests, well under the 200 a minute.
- **Every entry on the page, with its heading.** A page can hold several words: der Kiefer and die Kiefer, Bank as a seat and as a bank, a German and an English *Bank*. Each entry carries its language, part of speech and gender, and its sections: etymology, synonyms, antonyms and inflection. Wiktionary's sense numbers ("[1]", "[2]") are kept, so the model can match a synonym to a sense.
- **For a foreign selection, both Wiktionaries** (owner, 2026-11-28). The German Wiktionary also has entries for foreign words, with their Herkunft already in German, so the model doesn't translate; the English one covers more words. Both pages are fetched anyway. Which one comes first, with the other as the fallback, is decided by the prototype's coverage run (part 1). From each, every language section except German, up to 6 sections and 1,500 characters of etymology each. The selection's language is known only once the core is written, so the request carries the candidates and the model uses the one for the language it names. Generation then drops an etymology whose entry's language is not the core's `language`.
- **Time limit:** 2 seconds per request by default (`VOCABULARIUM_REFERENCE_TIMEOUT_MS`). A timeout is `failed`.

**OpenThesaurus** (`openthesaurus.mjs`):

- **A local copy** (owner, 2026-11-28), because the API requires a contact in every request's User-Agent and sends bulk use to the download. The copy is the MySQL dump from <https://www.openthesaurus.de/export/openthesaurus_dump.tar.bz2>, pinned by its export date and SHA-256 in `src/server/references/openthesaurus.json`. The 2026-11-27 dump is 6.4 MB, and its SHA-256 is `02e58962…4790` (the full hash is in the research report).
- **Stored in PostgreSQL,** in tables a migration creates: senses, terms with their register level, antonym links, and the copy's date and hash. `npm run references:openthesaurus` downloads the pinned dump, checks its hash, trims it to those tables and loads them. The 2026-11-27 dump gives 50,275 senses, 203,872 terms and 2,951 antonym links: 79 MB in PostgreSQL with its indexes, loaded in about 5 seconds, and about 20 ms a lookup (measured 2026-11-28). If the tables are empty, the lookup returns `none` and the server says so once at start.
- **Matching:** the selection, then the selection with a parenthetical or "sich" removed ("nah (räumlich)", "(die) See"). Hidden senses are left out, and register levels (ugs., derb, vulgär) are kept as labels. Antonym links are read in both directions. Every sense comes back with its synonyms and any broader term or category, since there is no gloss and the order is not by frequency. The model picks the sense from the Context.
- **Updating the copy** is a deliberate change: a PR that changes the pinned date and hash, with the coverage numbers rerun.
- **Not a cache of generated content.** The code standards say no generated content is cached. The copy is source data, not generated, and so is the test-run cache below. Task 4 adds that note to the standard's row, so a reviewer doesn't flag either.

**The cache for test runs** (owner, 2026-11-28). Scripts that run many cards (the gate, the judge, the bench and the prototype) set `VOCABULARIUM_REFERENCE_CACHE` to a folder under `.data/references/`. Each response is then kept there under its host and title with the date it was fetched, so a rerun asks Wikimedia again only for what it lacks. The server never sets it: a user's card always looks up live. Unit tests use recorded pages under `tests/fixtures/references/` (a few, among them Bank, Kiefer, gehen, gut, *fridge* and 经济), with a credit file, and never reach the network.

## Reference, not copy

- **The request.** The entries go into the request as numbered facts with their headings. The model names the entry its card describes (a new `entry` field in the core, a number), and writes each assisted facet only from that entry: in the card's own plain German, adding nothing the entry lacks, keeping its doubts ("wohl", "unklar"). Synonyms and antonyms come only from the entries' lists, and only those that fit the card's meaning in its Context, never the whole list.
- **When no entry is found** (owner, 2026-11-26), etymology is not requested. Synonyms and antonyms are written by the model as today. Inflection is written by the model as today, and the step 1 scorer checks it.
- **Inflection, two ways, measured in the prototype:**
  - **(a) Written from the table.** The model writes the facet from the table, as the other facets do.
  - **(b) Filled by code.** The forms are data, so after the core returns, code fills the article, declension, conjugation and comparison from the table of the entry the core names, and the model doesn't write them at all. That saves tokens and leaves the model no room to miswrite a form. It needs rules for what Wiktionary marks: several genders or plurals, forms it calls uncommon, a verb with both auxiliaries. Those are the rules `golden-draft.mjs` already asks a person to decide. The prototype says whether code can decide them as the golden set's disputes did.
- **A content check** compares each written facet with its entry, and flags a run of 8 or more words copied as they stand. Synonyms and antonyms are exempt, since they are single words.
- **The rubric** (German's `rubric.md`): an assisted facet agrees with its entry. A fact the entry lacks fails, and so does a synonym or antonym absent from the entries' lists. With no entry, a card without an etymology is right. This replaces the step 2 ruling that an etymology left out fails. Step 7 makes the rubric change with the generation change, since cards without references are still judged by the current rubric until then.
- **The judge** gets the entries with the card (`npm run judge -- --reference all`), and checks agreement instead of truth. Agreement is a reading task, not a memory one, but it isn't measured yet. The prototype measures it on a sample the owner reads.

## Prototype

Before any lookup is built into generation, the prototype shows whether references help enough. It runs as a script (`scripts/references-prototype.mjs`). It composes the German module's request for a key as generation does, adds the references block and the facet instructions above, and sends it to Haiku 5.5 through Go, one sample per key. The prompt wording lives in the script until step 7 moves it into the catalog, so no shipped prompt changes. It uses the golden set's dev split (132 items) and the calibration set's dev cards. The golden test split and the calibration held-out part are kept for step 4.

1. **Coverage and speed.** For every golden and calibration key, each source's `found`, `none` or `failed`, per facet, with the time each request took (median and 95th percentile) and the requests per card. This gives the share of words with no entry, which sets how much the "without reference" case matters. Every foreign key is looked up in both de.wiktionary and en.wiktionary, recording for each whether it has an etymology, synonyms and antonyms. If de.wiktionary covers foreign words about as well (within 10 points on etymology), it comes first and en.wiktionary is the fallback; otherwise en.wiktionary comes first.
2. **Inflection.** Every dev item with a German noun, verb or adjective, both ways ((a) and (b)), scored against the golden references by the step 1 scorer. Because those references came from Wiktionary, every mismatch is listed with its cause: the parser, a dispute the code didn't decide as the golden set did, or a page changed since the draft.
3. **Etymology.** Every dev key, German and foreign. The judge, given the entries, rates whether each etymology agrees with its entry and adds nothing. The owner reads 20 of them, chosen at random and including at least 5 foreign ones, and marks each as agreeing or not.
4. **Synonyms and antonyms.** A script checks that every listed word is in the entries' lists. The judge checks that each fits the card's meaning. The calibration dev cards whose synonyms or antonyms are labelled fail are rerun (6 and 5 in step 3's dev report, before D374 changed some foreign cards' labels), and so are as many that passed.
5. **Reading.** The owner reads 10 whole cards for how they read to a learner.

**Worth building if:**

- inflection by the better of (a) and (b) matches the golden references on at least 98% of forms where Wiktionary has a table, with no mismatch the parser causes;
- at least 90% of etymologies agree with their entry, with no added fact, and the judge's call matches the owner's on at least 18 of the 20;
- no synonym or antonym is missing from the entries' lists, at least 90% of the former fails now pass, and no former pass now fails;
- the cards read well (the judge's German and Examples criteria, owner, 2026-11-28).

The second bar's "the judge's call matches the owner's on at least 18 of the 20" is replaced by the origins check (owner, 2026-11-28).

A bar that is missed is reported with its numbers. The owner then decides whether that facet stays assisted.

## Prototype results (2026-11-28)

Haiku 5.5 through Go, one sample per key, on the golden set's 132 dev items, twice: inflection filled by code from the entry the core names, and written by the model from the table. The judge is Opus 5.5 with every reference beside the card (`npm run judge -- german <run> --reference all`). Runs and reports are in `.data/golden/`, `.data/golden-score/`, `.data/judge/` and `.data/references-prototype/`.

**1. Coverage and speed** (226 German golden and calibration words: 138 German, 88 foreign)

| German words | Found |
| --- | --- |
| Etymology (de.wiktionary) | 121 of 138 (88%) |
| Synonyms: OpenThesaurus / de.wiktionary / either | 92% / 75% / 96% |
| Antonyms: de.wiktionary / OpenThesaurus / either | 62% / 23% / 66% |
| An inflection table | 123 of 138 (89%) |

- **Foreign words:** de.wiktionary has an etymology for 15 of 88 (17%), en.wiktionary for 58 (66%). By the rule above, **the English Wiktionary comes first** for a foreign selection, the German one second.
- **Decisions:** Wiktionary needs one (several genders or plurals, uncommon forms, two conjugations) for 36 of the 138 German words (26%).
- **Speed:** a whole lookup takes 1.0 s at the median and 2.1 s at the 95th percentile, with 4.3 requests a word. A request takes 220 ms at the median and 780 ms at the 95th.
- **The run found two bugs, both fixed:** a form like *war* whose page also has other languages' entries didn't follow its pointer to sein, and *#Fernweh* crashed the lookup. In that first run, one lookup timed out at 2 s (*bank*).

**2. Inflection** (dev items with a German noun, verb or adjective; the golden references' own scorer)

| Facet | Haiku, no references (step 1) | References, model writes | References, code fills |
| --- | --- | --- | --- |
| Article | 3 fail of 31 | 1 of 30 | 2 of 30 |
| Declension | 10 of 45 | 5 of 44 | 3 of 44 |
| Conjugation | 4 of 22 | 3 of 19 | 3 of 15 |
| Comparison | 1 of 14 | 0 of 14 | 1 of 14 |

- **Every code-filled fail is a word where Wiktionary needs a decision,** and code took its first alternative:
  - Keks and Stelldichein: a second plural.
  - *übersetzen* and *umfliegen*: separable or inseparable, and code took the wrong table.
  - verbleichen: its weak Präteritum.
  - haushoch and prima: a table the golden set rules out.
- **The model-filled fails** add the model's own copying slips, such as pronouns in schämen's cells and *verbleichte*.
- **The 98% bar is not met either way.** It can be met only if the decisions are made: by rules for alternatives (a plural or auxiliary DWDS marks as standard), and by the core naming which conjugation a separable verb takes.

**3. Etymology** (the judge, given the entries, on the code-filled run)

- **4 fail of 124 judged cards** (Haiku without references, step 1: 27 fails in 84 graded cards):
  - *started*: a wrong gloss.
  - Gott: Gothic written as a stage.
  - *Fernwhe*: an etymology with no entry.
  - した: the etymology of する.
- **20 weak:** most are faithful but thin. About 4 add a claim the entry lacks (*anfangen*, *schwimmen*, *serendipity*, Dirne), which this plan's rule counts as a fail. So about 116 of 124 (94%) agree with their entry and add nothing, above the 90% bar.
- **The judge decides agreement, not the owner** (owner, 2026-11-28: "I'm not an expert on etymology. I have to trust the judge"). Checking that a text says what its entry says is a reading task, not a memory one, so this is a fitter job for the judge than truth was in step 3. The 20-etymology sample is dropped.
- **A mechanical check beside it.** `npm run references:prototype -- origins <run>` checks that every language a card names in its origins appears in the entry it was written from, with German and English names and their prefixes matched (Urgermanisch, Proto-Germanic). The selection's own language is not required. It passes 88 of 91 cards. Of the 3 it flags, 2 are false alarms (Kaffee's entry says *aus den Niederlanden*; the second See entry refers to the first). The third is real: *zerbrechen*'s card adds an Old High German stage (*zibrëhhan*) its entry lacks, and the judge passed it, because the fact is true. **So the judge still leans on its memory,** and step 7 adds this check to the gate as a content check with the reference, beside the judge.

**4. Synonyms and antonyms**

- **Every listed word came from the entries' lists** on 91% of the cards that had a list for synonyms (83 of 91), and on 91% for antonyms (51 of 56). The bar of none outside a list is not met.
- **The misses are of two kinds:** inflected forms of a listed word (*schlechter* for besser, *niedriger* for höher), and words from memory (*sprint, dash, jog* for run).
- **The calibration cards whose synonyms or antonyms were labelled, regenerated (6 fails and 6 passes):**
  - Of the 6 former fails, 4 now pass. *übersetzen* still fails on its conjugation, and one card errored.
  - Of the 6 former passes, 4 still pass and 2 errored.
  - Every synonym and antonym came from a list.

**5. Reading:** left to the judge (owner, 2026-11-28: "Trust the judge"). Its German and Examples criteria cover how a card reads. On the code-filled run, it fails German on 12 of 124 judged cards and Examples on 10, without saying whether the references caused any of it; step 4 compares the same criteria with and without references.

**Errors.** 8 of the 132 code-filled cards and 3 of the 12 calibration cards came back unusable:
- 4 an etymology with empty origins, where the prompt said to leave it out;
- 3 answers that didn't fit the schema;
- 1 empty conjugation table from code (*sich freuen*).

Step 7's prompt has to say how to leave a facet out, and code must not fill an empty table.

**So far.** The references help most on etymology, from 27 fails in 84 graded cards to about 8 in 124 by the plan's rule, and help on inflection. They hold synonyms and antonyms to their lists on 9 cards in 10. Inflection and the lists miss their bars, for reasons step 7 can fix: decisions for alternatives, and a rule for inflected forms of a listed word. Whether the text reads well is left to the judge's German and Examples criteria, which step 4 compares with and without references.

## Tasks

1. **Stop the DWDS fetch.** `golden:draft --check` stops reading dwds.de. It prints the cells to compare by hand, with each word's DWDS link. The quality-gate page and the step 1 plan say so.
2. **The Wiktionary lookup**, `src/server/references/wiktionary.mjs`, with the parsing from `scripts/wiktionary.mjs` and `golden-draft.mjs`, the User-Agent, the time limit, the test-run cache and recorded fixtures. The two scripts then import it.
3. **The OpenThesaurus copy:** the migration, `npm run references:openthesaurus`, the pinned date and hash, the licence and credit file, and `openthesaurus.mjs`, with a small fixture for tests.
4. **The code standards:** the privacy row and its test (a lookup's requests carry only the selection and the User-Agent), and a note on the "no generated content is cached" row that reference data and the test-run cache are not generated content.
5. **The judge's references:** `--reference all` gives the judge every source's entries for the selection, in place of step 3's German-only etymology.
6. **The prototype script,** then the runs above, the report, and the owner's 20 etymologies and 10 cards.
7. **Results** written into this plan, and the master plan updated with what comes next.
8. `npm run check`, `npm test`, and the database tests for the migration.

Tasks 1 to 4 can run in parallel; tasks 5 and 6 need 2 and 3. One PR for tasks 1 to 5 (the lookups, no change to generation) and one for the prototype and its results.

## Check

- Each lookup returns `found`, `none` or `failed` for a recorded page in its tests, and no test reaches the network.
- The privacy test fails if a lookup sends anything but the selection and the User-Agent.
- The OpenThesaurus tables load from the pinned dump, and the import refuses a dump whose hash differs.
- No script fetches dwds.de: a search of `scripts/` and `src/` for the host finds only links shown to a person.
- The prototype's report gives each number above, and this plan records whether each bar was met.

## What this step hands on

Since the master plan was rewritten on 2026-11-29 ([routing by lookup](README.md#routing-by-lookup)):

- [Step 4](04-generation.md) builds the lookups into generation: the request, the `entry` field, inflection filled by code with rules for alternatives, the gate's checks with the reference, Retry on a failed lookup, the credit on the card, and the routing to Argon when a needed lookup finds nothing.
- [Step 5](05-measure.md) measures Haiku with every reference on the whole golden set, and Haiku against Argon on the cards whose lookups miss.

## Defaults taken

- **The OpenThesaurus copy lives in PostgreSQL,** loaded by a script from the pinned dump, and is not committed to git. The server already runs PostgreSQL, so no second database engine is added, and the data stays out of the repository. A read-only SQLite file through `node:sqlite` would also work.
- **Both sources' lists are given** for German synonyms and antonyms when both have one.
- **Wiktionary facets link to their page** as their credit.
- **2 seconds per request,** up to 6 language sections and 1,500 characters each from a Wiktionary page, and 8 words for a copied run.
- **One sample per key** in the prototype. Step 5 measures the spread.
- **The owner reads 20 etymologies and 10 cards.**

## Owner answers

- 2026-11-26: references are looked up live; with no entry, there is no etymology.
- 2026-11-27: facets describe the selection (D374); etymology is checked against its entry, not for truth.
- 2026-11-28: the owner relies on the judge for whether an etymology agrees with its entry, with the origins check beside it, and for how the cards read.
- 2026-11-28: inflection becomes a reference, and the picker is built only if the next measurement needs it (replaced on 2026-11-29 by routing by lookup). The Wiktionary User-Agent names the repository as its contact. There is a cache for test runs only. No letter to the BBAW. No share-alike on cards, with a visible link as credit. OpenThesaurus is a local copy, not the API. For a foreign selection, both Wiktionaries are measured and the coverage run decides which comes first. A card on a foreign selection hides the headings of the facets it leaves out; step 7 does it in the same `screens-changed` PR as the credit links.
