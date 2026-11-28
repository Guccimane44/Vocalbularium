# Step 4: Baseline the current model (German)

Scope agreed in the [master plan](README.md). Full plan written on 2026-11-28, once step 3b had its results.

Haiku 5.5, the model the product uses today, writes the whole German golden set with and without every reference, three samples per key. Each facet gets a fail and a weak rate, from whichever check is fit for it, with the spread between samples. Then the rule in the master plan decides whether the [picker is still needed](README.md#is-the-picker-still-needed): no picker, a fix for one or two facets, or the picker. The owner confirms that outcome before step 5.

## What we start from

- **Step 3b's prototype** ([results](03b-references.md#prototype-results-2026-11-28)), on the golden set's dev split, one sample. With references:
  - Etymology fails fell from 27 in 84 graded cards to about 8 in 124.
  - Declension fell from 10 of 45 to 3 of 44.
  - Synonyms and antonyms came only from their lists on 91% of cards.
  - 8 of 132 cards came back unusable.
- **What checks what** ([step 3](03-judge.md#whats-left-and-what-checks-it-instead), amended in step 3b):
  - **Closed facets** (article, declension, conjugation, comparison, case): the step 1 scorer, against the golden references.
  - **Etymology with an entry:** the judge given the entry, with the origins check beside it. The owner relies on the judge here (2026-11-28).
  - **Synonyms and antonyms with a list:** the list check, then the judge for fit.
  - **The rest:** the judge (meaning, German, examples, simple translation, grammar tip). The owner relies on it for how a card reads (2026-11-28).
- **The judge gives one verdict for all of a card's facets.** The rubric's *facets* criterion covers synonyms, antonyms and the grammar facets together, so a fail there doesn't say which facet failed. Per-facet rates need it to.
- **Tools:**
  - [`scripts/references-prototype.mjs`](../../../scripts/references-prototype.mjs) generates with references and runs the list and origins checks.
  - `golden:score` scores the closed facets.
  - `judge` with `--reference all`.
  - `.data/bench/bench.mjs` is the effort bench of 2026-11-24, not kept in the repository.

## The runs

| | Without references | With every reference |
| --- | --- | --- |
| Generator | Haiku 5.5 through Go, default effort | the same |
| Keys | all 225 golden items, dev and test | the same |
| Samples | 3 per key | 3 per key |
| Inflection | written by the model | filled by code from the entry the core names, as in the prototype |
| Cards | 675 | 675 |

- **The prompt is today's**, plus the prototype's reference wording when references are on. Nothing is tuned in this step, so the test split may be used. The report keeps dev and test apart, since the reference wording was written on dev.
- **The spread** is between the three samples. Each sample is a full pass over the set, so its per-facet rate is a run of its own. If a facet's rates differ by more than 5 points between samples, its numbers are reported as unsteady and a fourth and fifth sample are run for it.
- **Unusable cards** (an error, or a card generation refuses) count as a fail on every facet the card should have had, and are reported apart. The prototype's two causes are fixed first (task 2), since they are bugs in the prototype's own wording and code fill, not Haiku's.
- **Time and cost** per card: the provider's tokens and list cost, and the time from request to answer, lookups apart.

## Per-facet verdicts from the judge

The judge's *facets* criterion gains a field: for a fail or a weak, the facets at fault (`"facets": ["synonyms"]`), each one of the module's facet IDs. The verdict itself and the rubric don't change.

Since the instructions change, the judge is run once more on the calibration set's dev part, three runs, and must agree with its step 3 result within the spread (87% on dev). It must also name the labelled facet on at least 80% of the fails it catches. The held-out part isn't used: it was spent in step 3.

## Each facet's rate, and where it comes from

| Facet | Fail | Weak |
| --- | --- | --- |
| Article, declension, conjugation, comparison, case | the step 1 scorer | the scorer's weak (a left-out plural) |
| Etymology | the judge's etymology fail, or an origin the entry lacks (the origins check) | the judge's weak |
| Synonyms, antonyms | a word in none of the lists (when there is a list), or the judge's *facets* fail naming the facet | the judge's *facets* weak naming it |
| Meaning, examples, simple translation, grammar tip | the judge's criterion of that name | the same |
| German | the judge's *german* criterion, reported for the card as a whole | the same |

- **Without references,** etymology and the lists are judged as in step 3, from the judge's memory. Those rates are marked as the less trustworthy ones, since step 3 found the judge misses most invented etymologies.
- **The share of keys with no entry** is reported beside each assisted facet, with references on. With no entry, a card has no etymology, and that counts as right.

## The bar, and the decision

The master plan's bar for a setup is the gate's: no fail, and at most 10% weak. That is a rule for one gate run of a few dozen cards. Over 675 cards, no facet of any model will have no fail at all: Opus's own cards failed 0 of 54 in November, a smaller sample. So **for this step, a facet meets the bar when its fail rate is at most 2% and its weak rate at most 10%**, both on the test split with references on, with the sample spread inside 5 points. This is a default for the owner to confirm (open question 1).

Then the master plan's rule:
- **Every facet meets the bar:** no picker. Step 5 is skipped, step 6 dropped, and step 7 builds the references into generation.
- **One or two facets fall short:** step 7 fixes those facets by another way: a stronger model for that facet alone, a narrower facet, or prompt work. Step 5 then benchmarks only those facets.
- **Several fall short:** the picker as planned, steps 5 to 7.

The report names each facet's outcome. The owner confirms the decision before step 5.

## Tasks

1. **The bench script,** `scripts/bench.mjs`. It takes the model, the effort, the sample count, references on or off, and the split. It writes golden runs that `golden:score` and the judge read, with tokens, time and cost per card. It takes its generation and reference code from `references-prototype.mjs`, which then imports it.
2. **The prototype's two bugs.**
   - A facet the model is told to leave out comes back empty (an etymology with no origins), and generation refuses the card. The wording asks for no key at all, and the bench drops an empty assisted facet before generation's check.
   - Code must not fill a table with no columns (*sich freuen*).
   - Both are checked on the 12 keys that failed in the prototype.
3. **The judge's per-facet field** in `scripts/judge.mjs` and `judge.md`, with a test, and three calibration dev runs to check it.
4. **The per-facet report,** `scripts/bench-report.mjs`. It combines the scorer, the judge, the list and origins checks and the no-entry shares, by facet, configuration, split and sample. It also gives time and cost per card, and the decision by the rule above. `.data/bench/opus/compare.mjs` is its sketch.
5. **The runs:** 675 cards without references and 675 with, then the judge on all 1,350. The judge goes through the owner's Claude plan, which cut off two runs in step 3. So the 1,350 are judged in batches of about 300 cards, spread over the day, with any run cut off set aside and rerun.
6. **Results and the decision** written into this plan and the master plan, for the owner to confirm.
7. `npm run check` and `npm test`.

Tasks 1 to 3 can run in parallel; task 5 needs all three, and task 4 can be written while task 5 runs. One PR for tasks 1 to 4 and one for the results.

## Check

- Each per-facet number comes with its sample size, its split, and its spread between samples.
- The judge's per-facet field agrees with the calibration labels on at least 80% of caught fails, and the judge's agreement on dev is within its step 3 spread.
- Every card generated is counted: as judged, or as unusable with its error.
- The decision names the bar it used and each facet's outcome.

## What this step hands on

- Step 5 benchmarks Argon, Kimi and Qwen only on the facets that fall short, with the same bench and report.
- Step 7 gets the decision: no picker, a fix per facet, or the picker.

## Defaults taken

- **All 225 golden keys, both splits,** since nothing is tuned here.
- **Three samples** per key, with the spread taken between them instead of a second full baseline. The step's old check said "run the baseline twice", but three full samples already are three runs.
- **References on means every source,** with inflection filled by code. The prototype found code beat the model on declension, 3 fails of 44 against 5.
- **An unusable card fails** every facet it should have had.
- **The judge in batches of about 300 cards,** because of the plan's 5-hour limit.
- **The bar for this step:** a fail rate of at most 2% and a weak rate of at most 10% per facet, on the test split with references (open question 1).

## Open questions for the owner

1. **The bar.** No fail at all over 675 cards is out of reach for any model. Is "at most 2% fail and 10% weak per facet, on the test split with references" right, or do you want a different line?
2. **The grammar tip.** Step 3 found the judge misses 3 of 7 false grammar tips, and the plan had you checking a sample. Since you rely on the judge elsewhere, should the grammar tip's rate come from the judge alone, marked as the least trustworthy number? Or would you read a sample of about 20 tips, which needs knowing German grammar but not etymology?
