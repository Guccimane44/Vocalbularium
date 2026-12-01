# References and routing

How to drive this feature with `npm run drive`. How a card is looked up and routed is in [generation](../../../../docs/subsystems/generation.md) and [D385](../../../../docs/decisions/d385-routing-by-lookup.md); the credit line is in the [page](../../../../docs/screens/page.md) screen reference.

## Driving it with drive

- Launch with `--provider live`: the samples make no lookup and name no model. It spends Go usage, a few tenths of a cent a card.
- Capture a word, wait for its German component's `status` to be `completed`, then read its `generation` column: each part's `model`, and the `sources` of a part written from an entry. The column is JSON stored as text.
- A German word whose lookups find a table and a synonym list (Bank, Kiefer) goes to the default model; a foreign word with no synonym list (shuttle) goes to the fallback.
- `npm run drive -- lookups fail` makes every Wiktionary request of the session's API fail, so a capture routes as `lookup-failed`; `lookups work` undoes it. Retry from the card's actions then looks the word up again.
- Journey: [references-routes.mjs](../journeys/references-routes.mjs).

## Gotchas

- A hash route keeps the previous page's cards until the new page renders: wait for the page's own `h1.main-key` before reading its card, or a check reads the last page's.
- Captures from the drive's web page carry no sentence, so a card has no Context. Without one, a sense whose only list is OpenThesaurus's (Bank's seat) often gets no synonyms.
- An earlier journey's pages stay in the session's database: pick the newest page for a key by `created_at`.
