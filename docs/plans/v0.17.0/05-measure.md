# Step 5: Measure (German)

Scope agreed in the [master plan](README.md) (rewritten 2026-11-29). The full plan is written when this step starts.

Two questions, answered with step 4's generation as built:

1. **Do cards with references meet the bar?** The whole golden set (225 keys, dev and test) runs through generation as built, three samples per key. Most cards go to Haiku with references; the cards whose lookups miss go to Argon.
2. **Does Argon earn its place?** The cards whose needed lookups miss run on Haiku and on Argon alike, three samples each. Their per-facet rates, cost and time are compared. If Argon isn't clearly better on them, the fallback is set to Haiku and the routing stays only for the lookups.

**Each facet's rate comes from the check fit for it** ([step 3](03-judge.md#whats-left-and-what-checks-it-instead), amended in step 3b):
- the step 1 scorer for article, declension, conjugation, comparison and case;
- the judge given the entry, with the origins check, for etymology;
- the list check, then the judge, for synonyms and antonyms;
- the judge for meaning, German, examples, simple translation and the grammar tip.

The judge's *facets* criterion gains a field naming the facets at fault, checked on the calibration dev part first, so synonyms and antonyms get rates of their own. The judge goes through the owner's Claude plan, in batches of about 300 cards because of its 5-hour limit.

**The bar,** for the owner to confirm: no fail at all can't be met over hundreds of cards by any model. So a facet meets the bar at no more than 2% fail and 10% weak, on the test split, with the spread between samples inside 5 points.

**What happens to a facet that falls short:**
- a facet with a reference: a better rule for its reference;
- the grammar tip or another facet with none: prompt work, or a narrower facet.

Each is a decision for the owner.

**Also measured:**
- whether Haiku's antonyms fail without a list, which decides whether antonyms should route too;
- the share of cards routed to Argon;
- cost and time per card, against Haiku alone without references.

**Build here:** the bench script and the per-facet report, from [`scripts/references-prototype.mjs`](../../../scripts/references-prototype.mjs).

**Check:** each number comes with its sample size, its split and its spread; every card generated is counted, as judged or as unusable with its error.

## Open questions for the owner

1. **The bar:** at most 2% fail and 10% weak per facet, or a different line?
2. **The grammar tip** has no lookup and stays with Haiku. The judge misses some false tips (3 of 7 in step 3). Should its rate come from the judge alone, marked as the least trustworthy number? Or would you read about 20 tips, which needs German grammar but no etymology?
