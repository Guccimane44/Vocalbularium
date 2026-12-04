# Step 5: Measure (German)

Scope agreed in the [master plan](README.md) (rewritten 2026-11-29). Written in full on 2026-11-29, after step 4 merged (PRs 387 to 389).

Two questions, answered with step 4's generation as built:

1. **Do cards with references meet the bar?** The whole German golden set runs through generation as built, three samples per key. Most cards go to Haiku with references; the cards whose lookups miss go to Argon.
2. **Does Argon earn its place?** The cards whose needed lookups miss also run on Haiku, three samples each, with the same references. Their per-facet rates, cost and time are compared. If Argon isn't clearly better on them, the fallback is set to Haiku and the routing stays only for the lookups.

## The runs

| Run | Cards | Model | Purpose |
| --- | --- | --- | --- |
| A. As built | 225 keys × 3 samples = 675 | routed: Haiku, or Argon where a lookup misses | question 1, the share routed, cost and time |
| B. Routed on Haiku | the keys run A routed, × 3 (about 100 to 150 cards) | Haiku, routing off, references on | question 2, and whether Haiku's antonyms fail without a list |
| C. Baseline | 225 keys × 1 sample | Haiku, references off | cost and time against Haiku alone; the step 1 scorer's rates before references |

Run A and run B use the same references for a key: the bench looks each key up once and keeps the answer under `.data/references`, so a Wiktionary edit between runs can't move a card from one route to the other. Run C makes no lookup.

**Generation spends Go usage only.** About 900 Haiku cards and about 450 Argon cards in all, by step 3b's coverage (15% of German keys and about half of the foreign ones routed). The bench prints the running cost from the service's count after each key, so a run can be stopped and resumed by key.

## How each facet is rated

Each facet's rate comes from the check fit for it ([step 3](03-judge.md#whats-left-and-what-checks-it-instead), amended in step 3b):

| Facet | Check |
| --- | --- |
| article, declension, conjugation, comparison, case | the step 1 scorer (`npm run golden:score`) against the golden set's expected forms |
| etymology | the content checks with the references (`origins-in-entry`, `no-copied-run`), then the judge given the entry |
| synonyms, antonyms | the list check (`listed-words`), then the judge |
| meaning, German, examples, simple translation, grammar tip | the judge |

**The judge names the facets at fault.** Its *facets* criterion gains a field, `facets`, listing the facets it marks weak or fail, so every judged facet gets a rate of its own. The field is checked first on the calibration dev part: for each labelled card, the facets the judge names must include the labelled faulty one. If it names the right facet on at least 90% of the labelled weak and failed cards, the field is used; otherwise the rubric is fixed and checked again before any rate depends on it.

**Checked on 2026-11-29** (Opus 5.5 through Claude Code, the 123 dev cards, every reference beside each card, one run): of the 11 labelled facet faults on cards whose facets criterion the judge flagged, it named 10 (91%), so the field is used. It missed Ufer's synonyms beside its antonyms. One labelled card, Weltschmerz's article and declension, it passed altogether: a missed fail, which the scorer rates anyway. It also named 9 synonyms or antonyms its labels pass (6 of 30 synonym lists, 3 of 7 antonym lists). Every one was a word in none of the reference lists, which the reference note tells it to flag. Those calibration cards were not written from the lists, so the names follow the rule. The run's agreement, 54%, is not a calibration: with every reference beside it, the judge fails 84 old cards whose etymology the entry has and the card left out, as the step 4 rubric says it should.

**The judge runs through the owner's Claude plan,** in batches of about 300 cards, because of its 5-hour limit. Run A is three batches (one per sample), run B one, run C none (the scorer alone). A batch cut off by the limit is moved to `.data/judge/broken` and run again, as in step 3.

## The bar

A facet meets the bar when, **on the test split**:

- no more than **2% of its cards fail**, and no more than **10% are weak**;
- the spread between the three samples is within **5 points** for each of those rates.

No fail at all can't be met over hundreds of cards by any model, so this replaces decision 3's "no fail" for this measurement. It is a default taken for the owner to confirm (open question 1). The dev split is reported beside it, but only the test split decides.

**The grammar tip's rate comes from the judge alone,** marked as the least trustworthy number in the report: the judge missed 3 of 7 false tips in step 3. Also a default taken (open question 2).

## What happens to a facet that falls short

- A facet with a reference: a better rule for its reference (in `references.prompt.md`, or in `forms.mjs` for the forms).
- The grammar tip or another facet with no reference: prompt work, or a narrower facet.

Each is a decision for the owner, taken from the report. None is built in this step.

## Also measured

- **Antonyms without a list:** run B's antonym rate on the keys with no antonym list, against Haiku's antonym rate on the keys with one. If it is worse by more than the bar's weak margin, antonyms join the routing rule (a change to D385, for the owner).
- **The share routed,** by reason (`no-inflection-table`, `no-synonym-list`, `lookup-failed`), for German and foreign keys.
- **Cost and time per card,** by route, against run C.
- **Fallbacks that failed** and were tried again on Haiku (`generation.fallback_failed`).

## Build

- **`scripts/references-bench.mjs`** (`npm run references:bench`): runs A, B or C over the golden set through `runCard` with `referencedWriter`, the way generation runs, with `--samples`, `--part dev|test`, and `--resume <file>` to carry on a stopped run (the run file is written after every card). It writes a golden run file the scorer and the judge already read, with each card's route, reasons, model, whether its references had synonym and antonym lists, cost and time. It reuses the lookups and the cache of `scripts/golden-set.mjs`. Since step 9 it takes `--module english` or `--module chinese` (German by default; the run file ends in the module's name), and `GOLDEN_MODEL=claude-code/<model>` writes through Claude Code on the owner's plan: run A then has no fallback, so it writes the routed cards on the same model and counts them by reason, and run B is refused as a repeat of them. The step 3b prototype stays as that step's record.
- **The judge's `facets` field:** the rubric line, the reply schema in `scripts/judge.mjs`, and its check on the calibration dev part.
- **`scripts/references-report.mjs`** (`npm run references:report`): joins the scorer's, the checks' and the judge's results into one table per facet and split: cards, fail, weak, the spread between samples, and whether it meets the bar; then the route table, and cost and time. Since step 9 it reads run A's module, and every run given must be the same module's:
  - **What rates each part** comes from the module's golden plan and rubric. The scorer rates the plan's closed facets: German's grammar facets, English's forms, and Chinese's Pinyin. The judge rates each facet that has a criterion of its own, and the meaning and the module's language on every card. Under the facets criterion, the judge rates each other facet it names, except pronunciation. Where the scorer rates a card's facet, the judge's verdict on it is not counted, so Chinese Pinyin is rated once.
  - **The lookups table** counts, per key, how often each source found an entry, found none, or failed. Sentences make no lookup and are counted apart.
  - **Through Claude Code** the routes table says how many cards *would* route, since the same model wrote them.
  - Run C takes `--judge-c`, so the baseline's judged parts can be compared too.
  - The antonyms table appears only for a module with antonyms.

**Check:** each number comes with its sample size, its split and its spread. Every card generated is counted, as judged or as unusable with its error. Unit tests cover the report's arithmetic on a recorded run (`tests/references-report.test.mjs`); the bench and the judge spend usage and are not run in CI.

## Order

1. The judge's `facets` field, checked on the calibration dev part.
2. The bench and the report, tried on 10 keys.
3. Run C, then run A, then run B (B needs A's routed keys).
4. The judge on A and B, in batches.
5. The report, and a summary for the owner with each facet that falls short and the choice it needs.

## Results (2026-11-30)

Run A: 675 cards, 6 unusable (invalid result); run B: 120 cards on the 40 keys A routed, 3 unusable; run C: 225 cards, 6 unusable. Judged by Opus 5.5 through Claude Code with every reference; the scorer for the forms. The full report is `.data/step5/2026-11-29T12-55-13-340Z-bench-a-german.md`.

**No facet meets the bar on the test split.** Run A, test split, fail / weak:

| Facet | Fail | Weak | Rated by |
| --- | ---: | ---: | --- |
| article | 18.8% | 0% | scorer |
| declension | 13.1% | 0% | scorer |
| conjugation | 2.6% | 0% | scorer |
| comparison | 20% | 0% | scorer |
| case | 5.6% | 0% | scorer |
| etymology | 31.8% | 13.9% | checks + judge |
| synonyms | 10.6% | 4.8% | check + judge |
| antonyms | 4.1% | 1% | check + judge |
| meaning | 2.9% | 7.2% | judge |
| German | 5.4% | 11.5% | judge |
| examples | 5.4% | 11.9% | judge |
| simple translation | 1.4% | 21.2% | judge |
| grammar tip (least trustworthy) | 11% | 24.4% | judge |

**The forms got worse with references, from a few keys.** Run C, without references, failed article 8.7%, declension 3% and comparison 0% on the test split. Run A's form fails come from about a dozen keys that fail in every sample, where the lookup filled a form the golden set rejects:

- `forms.mjs` takes the plural that differs from the singular, so a zero plural with a colloquial second one becomes "die Mädchens", "die Fräuleins".
- Wiktionary's variant first: "die Chaiselonguen", the weak "verbleichte".
- The wrong entry of a homonym: "das Band" for "der Band" (a book).
- A table for a word with none: indeclinable lila and prima, not comparable tot, ocker, haushoch.
- Reflexive verbs: "ich schäme mich" against the golden "schäme mich" is the scorer's format, not a fault; "schnäuze" without "mich" is a fault.

**Fixed, and measured again (2026-11-30).** `forms.mjs` now checks the model's forms against the table instead of overruling them: a cell keeps the model's form when Wiktionary lists it; of several genders or conjugations, the one the model agrees with most; a facet the model left out stays out, and Wiktionary's "none" or "–" takes one away; a reflexive verb Wiktionary conjugates bare keeps the model's forms. The scorer reads a cell without its row's own pronoun. The 115 keys with forms ran again as built, three samples (345 cards, $0.78, 3 unusable):

| Facet | Test fail | Test spread | Dev fail | Before (test) | Run C (test) | Meets the bar |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| article | 3 of 69 (4.3%) | 0 | 0 of 92 | 18.8% | 8.7% | **no** |
| declension | 1 of 99 (1%) | 3 | 2 of 132 (1.5%) | 13.1% | 3% | yes |
| conjugation | 0 of 39 | 0 | 0 of 57 | 2.6% | 15.4% | yes |
| comparison | 0 of 30 | 0 | 1 of 40 (2.5%) | 20% | 0% | yes |

What fails now:

- **Leute**, all three samples: the model leaves out the article of a plural-only noun, as it did before the fix and in run C. A prompt matter, not a table one; it alone keeps article over the bar.
- **Fräulein**, one sample: the model wrote "den Fräuleins", which Wiktionary lists, so it was kept.
- **viel** (two samples) and **illuster** (one), dev: the model left out a declension or comparison the word has, which the table used to fill. "A facet the model left out stays out" costs these 3 and saves 9 (lila, prima, tot); Wiktionary's data can't tell the two kinds apart.

Case (prepositions) has no table and was not run again: 5.6% on the test split, from durch, anhand and aufgrund naming a second case.

**Etymology, fixed and measured again (2026-11-30).** Run A's etymology fails had four causes: a change of meaning or a stage the entry lacks, written because the facet asks how the word came to its meaning; a compared cognate made an origin; a place name's etymology left out as a proper name's; and lookups that found no entry or the wrong word ("Ufer," "#Fernweh", "Wollen" finding das Wollen, "gehört" finding only hören, "schon" finding schonen). The reference rule now names the change of meaning and compared forms and allows one sentence; a place name has an etymology where its entry gives one; a capture is cleaned before its lookup; a capitalised capture also reads the lower-case page; a form's page follows each of its lemmas, and only when every German section on it is a form. Run A ran again with all of it, one sample (225 cards, 1 unusable), judged as before:

| Etymology, per card | Before (3 samples) | After (1 sample) |
| --- | ---: | ---: |
| the judge fails it | 13.8% | 6.7% |
| the judge calls it weak | 13.5% | 15.6% |
| left out although its entry has one (`requested-facet-present`) | 2.5% | 0.9% |
| an origin its entry lacks (`origins-in-entry`) | 3.9% | 4.9% |
| a run of 8 words copied from its entry (`no-copied-run`) | 13.8% | 16.4% |

The facet's fail rate is unchanged (33.3% on the test split) because **the copy check now fails most of them.** The runs it finds are mostly the stock phrases of German etymology ("das Wort ist seit dem 8. Jahrhundert belegt", "aus dem Adjektiv fern und dem Substantiv weh"), and the rule to say only what the entry says draws the writer nearer its wording. Generation does not act on the check, so cards as built keep these runs. Whether such phrases count as copying under D385 is the owner's decision. **The owner took etymology as good enough on 2026-11-30**, the judge not being perfect either: the copy check and its limit stay as they are.

**The grammar tip, fixed and measured again (2026-12-01).** Nearly all its fails were false forms (Tische "mit Umlaut", "du flichst", schwimmen with haben, Realpolitik "ohne Plural") that the card's own tables had right: the model wrote the tip without the table the code fills the forms from afterwards. Each German entry in the request now carries its principal forms (genitive and plural; present, past and Perfekt; comparison), a cell showing only when Wiktionary gives one form for it, else "mehrere Formen" (shown both forms, the model wrote die Mädchens and verbleichte, which forms.mjs then kept). A tip's point about a form says only what those forms show. Run A again, one sample, dev and test together:

| Grammar tip | Fail | Weak |
| --- | ---: | ---: |
| before | 14.8% | 30.2% |
| forms shown, both forms of a cell | 9.5% | 15.5% |
| forms shown, one form a cell (as built) | 9.0% | 22.8% |

The forms as built: article 2%, declension 1%, conjugation 0%, comparison 4%, case 0% fail, from Leute, Stelldichein and tot alone. The weak rate moves between single samples; the fail rate held in both runs.

Still left out: German words whose entry on the German Wiktionary has no etymology (schon, mit); the English Wiktionary's German section has one, which the lookup does not read. Typos and fragments (Weter, ngsamkeit) have no entry to look up before the card is written.

**Argon earns its place.** On the routed keys, Argon (run A) against Haiku with the same references (run B), fail rates: meaning 2.5% against 10.3%, etymology 16.3% against 25.5%, examples 0.8% against 4.5%, synonyms 5.9% against 12.5%, simple translation 0% against 2.6%. About 40 keys, so the spreads are wide, but every judged facet but German favours Argon. The fallback stays.

**Cost and time:** $0.0039 and 10.7 s per card as built (Haiku $0.0016, Argon $0.0150), against $0.0015 and 8.9 s for Haiku without references. 120 of 675 cards (17.8%) were routed: 111 for no synonym list, 9 for no inflection table; 60 of 515 German cards and 60 of 160 foreign ones. Argon wrote 118 of them; 2 fell back to Haiku.

**Antonyms without a list:** 14 cards on Haiku, 14.3% fail and 42.9% weak, against 5.8% and 1.2% with a list. Too few cards to change D385 on; most keys without a list already route for having no synonym list.

## Open questions for the owner

1. **The bar:** at most 2% fail and 10% weak per facet on the test split, or a different line? Taken as the default until you say otherwise.
2. **The grammar tip** has no lookup and stays with Haiku. The judge misses some false tips (3 of 7 in step 3). Its rate comes from the judge alone, marked as the least trustworthy number: that's the default. Or would you read about 20 tips, which needs German grammar but no etymology?
