# Step 8: Verify end to end (German)

Scope agreed in the [master plan](README.md). Written in full on 2026-12-01, after step 5 merged (PRs 390 and 391).

Step 5 measured the cards through the bench. This step checks the same generation where a user meets it: the gate as a release runs it, and the real extension and API in a browser.

## What is checked

1. **The gate** (`npm run gate -- german`) on generation as built: its offline tests, the golden set with references and the fallback, its content checks, and the judge. Its per-facet rates are compared with step 5's last run (one sample, 2026-12-01).
2. **A capture routed each way**, in the real extension and API (`npm run drive -- launch --provider live`), by the journey [references-routes.mjs](../../../.agents/skills/vocabularium-drive/journeys/references-routes.mjs):
   - a German word whose lookups find its entries (Bank) is written by Haiku, records its sources, and shows its credit line;
   - a foreign word with no synonym list (shuttle) is written by Argon and shows no German grammar heading;
   - a word captured while Wiktionary fails (Kiefer) is written by Argon and credits no Wiktionary page;
   - its Retry, once Wiktionary answers again, is written by Haiku and shows its credit lines.

**Check:** quality at or above step 5's last run on every facet, the spread of one sample aside; cost per card no higher than step 5 measured ($0.0039); the journey passes.

## Build

- **`npm run drive -- launch --provider live`:** the drive generates as the server does, on Go with references and the fallback, instead of the catalog samples. The OpenThesaurus tables are copied from `DATABASE_URL`'s database, read only. `npm run drive -- lookups fail|work` makes the session's Wiktionary requests fail, to drive a failed lookup without touching the product's code.
- **The journey** and its [feature file](../../../.agents/skills/vocabularium-drive/features/references.md).

## The gate's judge

The gate runs its judge only when the judge's latest calibration agrees on 90% of the cards and misses no recorded fail. The Opus judge given every reference agrees on 54% ([step 5](05-measure.md#how-each-facet-is-rated)), because step 4's rubric fails old cards for etymology their entries have. So the gate reports its judge step as not calibrated, and the cards are judged as in step 5 (`npm run judge -- german <run> --reference all`), then rated by `npm run references:report`. Recalibrating the judge on cards written from references is left to step 9's first module.

## Results

**The browser** (2026-12-01, commit on this branch, `--provider live`): the journey passes.

| Capture | Model | Sources recorded | On screen |
| --- | --- | --- | --- |
| Bank | claude-haiku-5-5 | article: de.wiktionary.org/wiki/Bank | Source: Wiktionary under Article |
| shuttle | gemini-4-argon | none | Examples, Synonyms, Antonyms; no grammar heading |
| Kiefer, Wiktionary failing | gemini-4-argon | synonyms: openthesaurus.de | no Wiktionary credit |
| Kiefer, Retry | claude-haiku-5-5 | article and synonyms: de.wiktionary.org/wiki/Kiefer, openthesaurus.de | Source: Wiktionary; Source: Wiktionary · OpenThesaurus |

**Found on the way:** Bank captured with no Context got no synonyms. Its seat sense has no Wiktionary list, only OpenThesaurus's ("Sitzbank, Parkbank"), and the rule told the writer to take words "from that entry's lists for the sense this Context means". The rule now says either list is enough, and without a Context the core's first meaning counts. On Bank, three samples each: with the money sentence, 3 of 3 cards have synonyms; with the seat sentence, 2 of 3; with no Context, 1 of 3. Kiefer without a Context, 3 of 3.

**The gate:** pending.
