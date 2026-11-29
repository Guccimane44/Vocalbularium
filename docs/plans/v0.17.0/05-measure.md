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

- **`scripts/references-bench.mjs`** (`npm run references:bench`): runs A, B or C over the golden set through `runCard` with `referencedWriter`, the way generation runs, with `--samples`, `--part dev|test`, and `--resume <file>` to carry on a stopped run (the run file is written after every card). It writes a golden run file the scorer and the judge already read, with each card's route, reasons, model, whether its references had synonym and antonym lists, cost and time. It reuses the lookups and the cache of `scripts/golden-set.mjs`. The step 3b prototype stays as that step's record.
- **The judge's `facets` field:** the rubric line, the reply schema in `scripts/judge.mjs`, and its check on the calibration dev part.
- **`scripts/references-report.mjs`** (`npm run references:report`): joins the scorer's, the checks' and the judge's results into one table per facet and split: cards, fail, weak, the spread between samples, and whether it meets the bar; then the route table, and cost and time.

**Check:** each number comes with its sample size, its split and its spread. Every card generated is counted, as judged or as unusable with its error. Unit tests cover the report's arithmetic on a recorded run (`tests/references-report.test.mjs`); the bench and the judge spend usage and are not run in CI.

## Order

1. The judge's `facets` field, checked on the calibration dev part.
2. The bench and the report, tried on 10 keys.
3. Run C, then run A, then run B (B needs A's routed keys).
4. The judge on A and B, in batches.
5. The report, and a summary for the owner with each facet that falls short and the choice it needs.

## Open questions for the owner

1. **The bar:** at most 2% fail and 10% weak per facet on the test split, or a different line? Taken as the default until you say otherwise.
2. **The grammar tip** has no lookup and stays with Haiku. The judge misses some false tips (3 of 7 in step 3). Its rate comes from the judge alone, marked as the least trustworthy number: that's the default. Or would you read about 20 tips, which needs German grammar but no etymology?
