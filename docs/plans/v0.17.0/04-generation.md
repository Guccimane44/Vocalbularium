# Step 4: References and routing in generation (German)

Scope agreed in the [master plan](README.md) (rewritten 2026-11-29). The full plan is written when this step starts.

Step 3b's lookups and prototype go into the product's generation, with the routing rule: Haiku when a card's needed lookups found something, Gemini 4 Argon when they did not ([master plan](README.md#routing-by-lookup)).

**A decision record first.** It replaces D11's one pinned model with two: Haiku by default, Argon as the fallback. It settles:
- the routing rule and the lookups it reads;
- what a lookup that fails or times out does: it counts as not found, so the card goes to Argon, and the facet's Retry looks it up again;
- what happens when Argon fails or times out: the card falls back to Haiku, with a diagnostic event;
- that the fallback model is a server setting, so step 5 can turn it to Haiku (no fallback) if Argon doesn't earn its place.

**Then build, from step 3b's findings:**
- **The lookups in generation,** before the request and outside any transaction. The selection is looked up live in Wiktionary, and German synonyms in the OpenThesaurus copy.
- **The request:** the references as numbered facts, the core's `entry` field, and the wording from the prototype, moved into the German module's prompt files.
- **Leaving a facet out:** an assisted facet with no entry has no key at all, never an empty value (the prototype's 4 unusable cards).
- **German forms filled by code** from the table of the entry the core names, with rules for Wiktionary's alternatives:
  - take the plural, the genitive and the auxiliary DWDS-style standard forms the golden set's disputes chose;
  - the core names which conjugation a verb with separable and inseparable forms takes (*übersetzen*, *umfliegen*);
  - no table without columns.
- **The gate's content checks with the reference:** the origins check, no word-for-word run of 8 words or more, no synonym or antonym outside its lists (an inflected form of a listed word allowed), and a requested facet left out.
- **The routing rule,** the per-model token limit, and the fallback setting.
- **On the card:** each assisted facet's credit link (OpenThesaurus's visible, followed link; Wiktionary's to its page), and a foreign card hiding the headings of facets it leaves out (owner, 2026-11-28). This is one PR labelled `screens-changed`, with the screen reference.
- **Retry:** a facet's Retry looks up again, routes again, and is offered for a failed lookup but not for an empty one.
- **The rubric:** an assisted facet agrees with its entry; with no entry, a card without an etymology is right.
- **The OpenThesaurus copy on the owner's database:** the migration and `npm run references:openthesaurus`, run by the owner with the API stopped.

**Check:**
- Unit tests for the routing rule, the fallback, Retry and the lookup's time limit.
- `tests/generation.test.mjs` and `tests/generation-recovery.test.mjs` pass.
- The prototype's 12 unusable keys generate.
