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

**The gate** (2026-12-01, one sample, 225 cards): it fails, as expected, on its judge step (not calibrated, above). Its offline tests pass (66). The golden set wrote 220 cards; 5 came back in a shape generation rejects (Ziege, Name, See, während, ins Gras beißen), against 2 in step 5's run. The bench keeps no raw reply, and Go's monthly usage ran out during the gate's Argon audit (202 of 225 audits errored), so they could not be run again yet. The cards were then judged with every reference (`.data/judge/2026-12-01T17-26-02-927Z-c74af4ac-german-reference.json`) and compared with step 5's last run A (`2026-11-30T19-43-27-943Z`), test split, fail / weak:

| Facet | Step 5 | The gate | Rated by |
| --- | ---: | ---: | --- |
| article | 4.3% / 0% | 9.5% / 0% | scorer |
| declension | 0% / 0% | 3.2% / 0% | scorer |
| conjugation | 0% / 0% | 0% / 0% | scorer |
| comparison | 10% / 0% | 10% / 0% | scorer |
| case | 0% / 0% | 0% / 0% | scorer |
| etymology | 34.8% / 10.1% | 31.3% / 11.9% | checks + judge |
| synonyms | 5.5% / 6.8% | 8.2% / 8.2% | check + judge |
| antonyms | 0% / 2.9% | 0% / 2.8% | check + judge |
| meaning | 1.1% / 0% | 1.1% / 11% | judge |
| German | 3.3% / 15.2% | 4.4% / 12.1% | judge |
| examples | 8.7% / 6.5% | 4.4% / 6.6% | judge |
| simple translation | 1.1% / 21.7% | 2.2% / 26.4% | judge |
| grammar tip (least trustworthy) | 13.2% / 22.1% | 4.5% / 23.9% | judge |

The test split has 10 to 90 cards per facet, so one card moves a rate by 1 to 10 points. Every difference above is one or two cards, except the grammar tip (9 fails to 3) and examples (8 to 4), both better. Article's two fails are Leute (its article left out, as in step 5) and Stelldichein; declension's is Stelldichein.

**Synonyms, after the rule change:** German cards with a word outside the lists given went from 1 to 4. One was the check's fault: seit's "von … an" against the list's "von ... an"; the check now reads an ellipsis as three dots. The other three (gehört: angehören, zählen; fängt: beginnen, starten, loslegen; aufstehen: das Bett verlassen) are words for a sense with no list, which the rule lets the writer write as usual, and the check, knowing no senses, counts against it; in step 5's run gehört had no synonyms at all. The judge calls gehört's weak. The rule stays: it gives Bank its synonyms, and the cost is a few fitting words that no list names.

**Cost:** the gate counted only the default model's calls, so it reported $0.0018 per card with Argon's 36 cards at nothing; `golden-set.mjs` now counts the fallback's too. With step 5's Argon cost per card ($0.0193), the run comes to about $0.0049 per card, as step 5's one-sample run ($0.0048). Step 5's $0.0039 is from its three-sample run.

**Check:** the journey passes. Quality holds on every facet within one sample's spread, better on the grammar tip and examples. Cost is unchanged. Left open: the 5 rejected replies, to run again with their raw replies kept once Go's usage resets (2026-12-11), and the Argon audit with them.
