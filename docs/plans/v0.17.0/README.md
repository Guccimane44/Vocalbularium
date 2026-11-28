# v0.17.0 master plan: better cards from references, with a stronger model where they are missing

Each step has its own plan in this folder. A step's plan is written in full when the step starts; until then its file holds the scope agreed here.

**Rewritten on 2026-11-29** (owner): the model picker gave way to routing by lookup. Steps 1 to 3b are done and stay as they were. Steps 4 to 7 (a per-facet baseline, a three-model benchmark, a difficulty table and the picker) became two steps: build the references and the routing into generation, then measure them. Steps 8 and 9 keep their numbers. The old steps' scope is in this file's history.

## Why

Generation quality depends on which facets a card has. Some facets need knowledge a small model lacks: etymology, German inflection forms, synonyms of the right sense, and the grammar tip's claims. The goal is to write every facet well at the lowest cost.

**References do most of it** ([step 3b](03b-references.md#prototype-results-2026-11-28)). Etymology, synonyms, antonyms and German inflection are written from a dictionary entry beside the request, never copied into the card. In the prototype, Haiku with references cut etymology fails from 27 in 84 graded cards to about 8 in 124, and declension fails from 10 of 45 to 3 of 44.

**A stronger model covers what references miss** (owner, 2026-11-29). When a lookup the card needs finds nothing, the card goes to Gemini 4 Argon on Go instead of Haiku. That is one fallback, decided by a fact known before the request, instead of a difficulty for every facet.

## How a card is made

1. **The word to look up is the selection** ([D374](../../decisions/d374-selection-facets.md)), whatever its language, so it is known before generation.
2. **Look up references:** the German and the English Wiktionary live, and OpenThesaurus from its local copy ([step 3b](03b-references.md#the-lookups)). Each lookup finds an entry, none, or fails.
3. **Choose the model** by [the routing rule](#routing-by-lookup).
4. **Generate, in one request:** the references go into the request as numbered facts, the core names the entry it describes, and the German forms are filled by code from that entry's table.
5. **Check:** the gate's content checks with the references (the origins check, no word-for-word copy, no synonym outside its lists), then the judge given the entries.

**Reference, not copy.** The prompt says to take facts from the entry and write the card's own plain German, adding nothing the entry lacks. The judge checks agreement with the entry, not truth (owner, 2026-11-27).

**Live lookups** (owner, 2026-11-26). Each card looks its selection up in Wiktionary at generation time, with a short time limit, so the cards always use the current entry. OpenThesaurus is the exception: its API requires a contact in every request, so it is a local copy, pinned by date and hash (owner, 2026-11-28). The selected word and a User-Agent naming the repository, never the user's sentence, go to Wiktionary; the privacy rules in the code standards say so.

**When no entry is found,** etymology is left out (owner, 2026-11-26): a confident invented history is the fault references solve, and a stronger model invents them too (Argon failed 10 of 22 graded etymologies in step 1).

## Routing by lookup

Owner, 2026-11-29: "if there is a lookup then it is great. If there is no such a lookup, we use stronger model." Argon is the stronger model.

**The rule.** A card goes to Argon when a lookup it needs found nothing, or failed:

| Selection | Needed lookups | Share missing (step 3b coverage) |
| --- | --- | --- |
| German noun, verb or adjective | its inflection table, and a synonym list in OpenThesaurus or the German Wiktionary | table 11%, synonyms 4% |
| German, another part of speech | a synonym list | 4% |
| Foreign | a synonym list in the English or German Wiktionary | about 51% |

- **Etymology does not route.** With no entry, there is no etymology on any model.
- **Antonyms do not route** for now: a third of German words have no antonym list, and sending those cards to Argon for one small facet would cost more than it gains. Step 5 checks whether Haiku's antonyms fail without a list.
- **Facets with no lookup** (meaning, examples, simple translation, the grammar tip) stay with whichever model the card goes to. Step 5 shows whether Haiku meets the bar on them.
- **What the part of speech is** comes from the Wiktionary entries before generation: a German entry that is a noun, verb or adjective needs a table.
- **A facet's Retry** looks the selection up again and routes by the same rule.

**Settled already** (owner, 2026-11-24): no tier cap for users or decks (they get a fixed allowance), no Zen models, and no link to the deferred deck-level effort setting.

## What we know already

- **Reasoning effort is not the lever** (2026-11-24). Haiku 5.5 at medium, high and xhigh, against default, on German, Computer Science and Joke (84 cards each, 1 sample). Medium matched default on time and tokens. High cost about 40% more and was no better. Xhigh doubled time and cost, and cut off 4 German cards before they finished. Results: `.data/bench/results.md`.
- **A stronger model is** (2026-11-24). On the German golden set, the Opus 5.5 judge scored Opus 5.5 cards 45 pass, 9 weak, 0 fail, and Haiku cards 22 pass, 23 weak, 9 fail. Haiku's fails were guessed etymologies (Ufer, Fernweh, wegen), wrong Präteritum forms (run, 把, get up) and a garbled word.
- **Which facets are hard** (step 1's scorer and step 2's graded cards, 2026-11-26, one run each):
  - Etymology is hardest for every model: 27 fails in Haiku's 84 graded cards, and 10 in Argon's 22. Opus as judge missed 15 of 16 dev etymology fails over three runs, and still 11 after step 3's rubric fixes; a Wiktionary entry beside the card helped only a little ([step 3](03-judge.md#dev-results-so-far-2026-11-26-and-27)).
  - Inflection is hard for Haiku and much less so for Argon. The step 1 scorer's fail rates: declension 19% for Haiku and 6% for Argon, conjugation 14% and 3%, article 13% and 5%.
  - The grammar tip is in between: 11 fails for Haiku, mostly false claims, and 2 for Argon.
  - Meaning, examples, simple translation, pronunciation, comparison and case have few fails. Synonyms are often weak, rarely wrong.

  The graded-card counts show where faults occur, not how often, because those cards were chosen partly for their faults. Only the scorer's numbers are rates.
- **Sources for references** (2026-11-26):
  - **Etymology:** Wiktionary for now (CC BY-SA, through the MediaWiki API): free to use with credit, but less reliable than Pfeifer. Pfeifer's Etymologisches Wörterbuch, read on DWDS, is better, but its rights lie with the BBAW, and DWDS's terms allow automated queries or any reuse only with explicit permission. DWDS has no etymology API.
  - **Synonyms:** OpenThesaurus, under LGPL or CC BY-SA 4.0, free to reuse with a link to openthesaurus.de, with its own downloads. On 60 common German words (2026-11-28) it had synonyms for 59, the German Wiktionary for 48.
  - **Antonyms:** the German Wiktionary had antonyms for 47 of the 60 words, OpenThesaurus for 22.
- **Go's strongest models**, on the Artificial Analysis Intelligence Index (ModelGrep, November 2026): Gemini 4 Argon 50.4, Kimi K3.1 Pro 46.5, Qwen4 Max 42.9, then Haiku 5.5 at 36.5. Opus 5.5 scores 59.1.

## Decisions taken (owner)

1. **No Zen** (2026-11-24). Opus 5.5 is reached through Claude (headless Claude Code), not through OpenCode Zen. Generator candidates stay on Go.
2. **The judge is stronger than the generator** (2026-11-24). Opus 5.5 is the default judge. Since every generator candidate is a Go model, none is stronger than the judge, and Opus never judges its own product cards.
3. **The quality bar is the judge's verdict** (2026-11-24). The headless Opus judge gives each card pass, weak or fail against the module's rubric, and a setup meets the bar when its cards meet the gate's existing thresholds: no fail, and at most 10% weak.
4. **No tier cap for users or decks** (2026-11-24). Users get a fixed allowance; the picker's cost is ours to manage.
5. **The older v0.17 plan is deferred** (2026-11-24, [incrementv17.md](../incrementv17.md)): no deck-level effort setting, no reflection, no language expansion in this release.
6. **Argon is the audit model** (2026-11-25). Gemini 4 Argon replaces GPT-6 Luna as the second judge, which only informs.
7. **Two pillars** (2026-11-26). The model picker and references. Etymology, synonyms and antonyms use references as an aid; a reference is never copied into a card. The picker gave way to routing by lookup (decision 16).
8. **The judge signs in with the owner's Claude plan** (2026-11-26), through `claude setup-token`.
9. **Live lookups** (2026-11-26). References are looked up at generation time, not kept as local data; OpenThesaurus, whose API needs a contact, is the one local copy (2026-11-28).
10. **When no entry is found** (2026-11-26). Synonyms and antonyms are written by the model their "without reference" difficulty calls for; etymology is left out.
11. **Wiktionary for etymology** (2026-11-26; 2026-11-28: no letter to the BBAW, so Pfeifer is not used and no script fetches DWDS).
12. **Facets describe the selection** (2026-11-27, [D374](../../decisions/d374-selection-facets.md)), in every language module. The "grammar word" is gone; grammar facets appear only when the selection is in the module's language; Pronunciation leaves the language modules.
13. **Etymology is checked against its entry, not for truth** (2026-11-27). Step 3 showed even Opus cannot verify an etymology from memory.
14. **The picker only on evidence** (2026-11-28). Inflection becomes a reference. Replaced by decision 16.
15. **Sources and terms for references** (2026-11-28, [step 3b](03b-references.md#terms-credit-and-privacy-owner-2026-11-28)). The Wiktionary User-Agent names the repository as its contact; a cache for test runs only; OpenThesaurus as a local copy; no share-alike on cards, which credit their source with a visible link.
16. **Routing by lookup, with Argon as the one stronger model** (2026-11-29, [above](#routing-by-lookup)). A card whose needed lookups found something goes to Haiku; one whose lookups found nothing goes to Gemini 4 Argon. The picker, its difficulty table and the three-model benchmark are dropped, and the master plan's steps 4 to 7 become two.

## German first

Every step runs on the German module first, through to working references and routing for German. Other modules then repeat the per-module steps (step 9).

## The loop

golden set → look up references → generate → score closed facets against references, judge the open ones → verify new findings → grow the calibration set and the failure points

## Steps

Step 3b was added on 2026-11-26 without renumbering. On 2026-11-29 steps 4 to 7 were replaced by two steps; steps 8 and 9 keep their numbers, which other plans name, and 6 and 7 are retired.

| Step | Plan | Ends with |
| --- | --- | --- |
| 1 | [Rework the golden set](01-golden-set.md) | A German golden set built from each facet's failure points, with reference answers for the facets that have one right answer, and a test that makes every new facet grow the set |
| 2 | [Rework the calibration set](02-calibration-set.md) | German cards with verified verdicts, real defects, weak cases and a held-out part, reviewed by the owner |
| 3 | [Measure the judge](03-judge.md) | A per-facet report of the headless Opus judge on German's held-out cards, and the facets its verdicts do not cover |
| 3b | [References](03b-references.md) | A source for each assisted facet (etymology, synonyms, antonyms, German inflection) with its licence settled, the lookup, and a prototype showing how much a reference helps |
| 4 | [References and routing in generation](04-generation.md) | A decision record, then the lookups, the references in the request, inflection filled by code, the routing rule, the credit links on the card, Retry, and the gate's checks with references, with tests |
| 5 | [Measure](05-measure.md) | Haiku's per-facet rates with references on the whole golden set, and Haiku against Argon on the cards whose lookups miss, with cost and time; whether Argon earns its place |
| 8 | [Verify end to end](08-verify.md) | The gate and a real capture routed each way, with and without a reference found |
| 9 | [Roll out module by module](09-rollout.md) | English and Chinese, then Expertise, then Creativity, each with its own sources |

## Tooling to build along the way

Build these as scripts, not one-off runs. Each step's plan says which one it builds.

- A golden-set coverage report, and a scorer that checks the closed facets (article, declension, conjugation, comparison, case) against reference answers (step 1).
- Calibration cards graded per criterion, with missed fails counted per criterion, a structure test, and a review file for the messy cards (step 2).
- Calibration that reports held-out agreement and pass/weak agreement, a judge adapter for headless Claude Code, and output files named so that parallel runs cannot overwrite each other (step 3).
- A lookup per source that finds a selection's entries (Wiktionary live with a time limit, OpenThesaurus from its local copy), a cache for test runs, and a prototype script (step 3b).
- A bench script that runs the golden set through generation as built, or on one model, with tokens, time and cost per card, and a per-facet report across runs (`.data/bench/opus/compare.mjs` is the sketch) (step 5).
