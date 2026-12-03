# Step 9: Roll out module by module

Scope agreed in the [master plan](README.md). Written in full on 2026-12-01, after step 8 (PR 392).

German went first through every step. Then English and Chinese, then Expertise (Computer Science, Mathematics, Chemistry), then Creativity. Each module repeats steps 1, 2, 3b (for its own sources, since references are per language), 4, 5 and 8. Step 3 is shared, though the judge is measured again on each module's held-out cards, and so is the routing code built in step 4; each module states which of its lookups route. Later modules go faster, because the tooling and the judge exist.

## December 2026: English and Chinese, without Go

Go's monthly usage ran out on 2026-12-01, and the owner is away until January. The owner's choices for the month (2026-12-01):

- **Build and measure on the Claude plan.** Cards are written by Haiku through headless Claude Code (`scripts/claude-code.mjs`, the judge's adapter), and judged by Opus as before. Argon is on Go only, so every Argon run (the routed cards, Haiku against Argon) waits for January, and so does anything that needs the owner to read cards.
- **Sources:** Wiktionary, plus a bundled local copy per language: [Open English WordNet](https://github.com/globalwordnet/english-wordnet) (2025 edition; CC BY 4.0 over the Princeton WordNet licence, credited to both) for English, and [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) (CC BY-SA 4.0) for Chinese. Each copy is kept like the OpenThesaurus copy: a migration, a load script with the pinned date and hash, its own licence and credit file, and a visible credit link on the card.
- **One PR per step, stacked,** each green and documented, for the owner to merge in order.

Haiku through Claude Code is the same model as on Go, given the same system prompt and request, so its rates stand for Haiku's. Its cost does not: the plan reports no price per call, so cost is counted from tokens at Go's list price.

## English

Facets with a reference: etymology (the English Wiktionary), synonyms and antonyms (WordNet, and the English Wiktionary's lists), forms (the English Wiktionary's inflection line, and WordNet's exceptions such as mice and went). Examples, pronunciation, simple translation and the grammar tip stay as they are.

1. **Golden set** (step 1): `catalog/languages/english/golden/plan.ts` from each facet's failure points, with reference answers for forms, the one closed facet. Keys drawn from the owner's captures where they exist, then irregular forms, homographs, phrasal verbs, idioms, British and American spellings, foreign words, and messy captures. Built 2026-12-01: 71 failure points, 232 items (140 knowledge, 62 reading, 30 simulated captures reused from German's draws) and 135 Forms references, checked against WordNet by `npm run golden:wordnet`. No owner captures were at hand in the cloud run, and the plan has no frequency bands until the owner chooses an English frequency source.
2. **Calibration set** (step 2): English cards graded per criterion, with real defects, weak cases and a held-out part. Claude grades them; the owner's review is listed for January. Built 2026-12-02: 121 cards graded per criterion from 53 golden items (49 held out; 48 pass, 56 fail, 15 weak), beside the 35 earlier cards graded as a whole. With no token, Claude wrote every card by hand and every fault is planted, so the set does not yet measure an Opus judge independently; Haiku's cards replace them in January. Its minimums are German's, with etymology counted under facets, and `tests/judge.test.mjs` checks them. The 21 messy captures get no cards until Haiku and Opus can write them.
3. **The judge** (step 3) measured on English's held-out cards, with every reference.
4. **References** (step 3b): the English Wiktionary lookup already exists; add the WordNet copy (migration, `npm run references:wordnet`, `wordnet.mjs`, fixture), and the forms from the English Wiktionary's inflection line. A coverage run says how often each lookup finds an entry. The WordNet copy was built 2026-12-02: migration `0022`, `npm run references:wordnet` (the 2025 file, pinned by size and SHA-256 in `src/server/references/wordnet.json`), `wordnet.mjs` and its licence and credit file, with a fixture in `tests/fixtures/references/wordnet-mini.xml`. It finds 139 of the golden set's 140 words (5 by way of their lemma), synonyms for 121, and antonyms for 45, or 53 with a satellite adjective's head; *put up with* is not in WordNet. The forms from the English Wiktionary and the coverage run with Wiktionary wait until the cloud run can reach en.wiktionary.org.
5. **Generation** (step 4): the reference service looks up per module instead of for German alone (`REFERENCE_MODULES`, `forSelection`), English's `references.prompt.md`, forms filled by code where the entry has them, credit links, and English's routing reasons. Its lookups route as German's do: no synonym list, or no forms for a word that inflects. Built 2026-12-02, except forms filled by code: the service looks up per module (`forSelection(mainKey, module)`), an English card reads the English Wiktionary and WordNet, English's `references.prompt.md` tells the model to take its irregular forms and its lists from WordNet's senses, the record credits Open English WordNet beside Wiktionary, and English routes on `no-forms` and `no-synonym-list`. WordNet lists irregular forms without saying which slot each fills (*went* and *gone* for *go*), so filling the forms by code waits for the English Wiktionary's inflection line, or a rule that places WordNet's forms, measured on the golden set's 135 Forms references.
6. **Measure** (step 5) on the Claude plan, one sample: per-facet rates with references against English as built today, and how many cards would route. The runner was built 2026-12-02: `GOLDEN_MODEL=claude-code/claude-haiku-5-5` makes `npm run references:bench` and `npm run smoke:generation` write through Claude Code, never Go, and `npm run references:bench -- a --module english` counts the cards that would route instead of sending them to Argon. The runs themselves wait for the token.
7. **Verify** (step 8): the gate, run on the Claude plan; the browser journey waits for Go.

## Chinese

Chinese has no synonyms facet. Facets with a reference: pinyin (CC-CEDICT's readings, tone-marked by code), etymology (the English Wiktionary's Chinese sections, which give a word's origin and its characters' glyph origins). The same seven parts as English, with Chinese's own routing: a word CC-CEDICT does not list, or a Wiktionary lookup that fails, routes.

1. **Golden set** (step 1): `catalog/languages/chinese/golden/plan.ts` from each facet's failure points, with reference answers for Pinyin, the one closed facet, scored as a reading. Built 2026-12-03: 62 failure points, 237 items (138 knowledge, 69 reading, 30 simulated captures reused from German's draws) and 94 Pinyin references, among them homographs read by meaning (东西, 地道, 大意), polyphones in a Context (行, 长, 还, 重), the neutral tone, 一 and 不, erhua, ü, place names and sentences. The 54 inputs of the old `parents.json` moved in, so that file runs no module. CC-CEDICT and Wiktionary were out of reach of the cloud run, so the references are checked by hand only; `npm run golden:cedict -- --write` checks them once the copy is loaded. The plan has no frequency bands until the owner chooses a Chinese frequency source.
2. **Calibration set** (step 2): Chinese cards graded per criterion, with real defects, weak cases and a held-out part. Built 2026-12-03: 159 cards graded per criterion from 68 golden items (32 held out; 68 pass, 77 fail, 14 weak), beside the 29 earlier cards graded as a whole. As for English, Claude wrote every card by hand and every fault is planted, so the set does not yet measure an Opus judge independently; Haiku's cards replace them in January. Chinese's rubric grades each facet as a criterion of its own, Pinyin among them: etymology takes German's etymology minimums, and every other criterion German's minimums of one, which `tests/judge.test.mjs` checks. The messy captures get no cards until Haiku and Opus can write them.

## Left for January

- Every Argon run, and Haiku against Argon on the routed cards, for both modules.
- The browser journeys with `--provider live`.
- The owner's review of each calibration set, and decisions the measurements raise.
- From step 8: the 5 German replies generation rejected, run again with their raw replies kept, and the Argon audit.
- Expertise and Creativity.

## Check

For each module: every new facet has its failure points filled in the golden set; the gate's offline tests pass; per-facet rates with references are at or below the module as built today, the spread of one sample aside; and each PR says what was measured and what waits for Go.
