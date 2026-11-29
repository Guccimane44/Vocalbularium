# D385: Route by lookup, with Argon as the fallback model

- **Opened:** 2026-11-29
- **Status:** accepted (owner, 2026-11-29, in chat: "Accept D385"); applied in part: the lookups, the request, the forms and the routing in generation the credit links on the card, Retry, the golden set and the gate's checks with references, and the German rubric (v0.17.0 step 4, parts A to G)
- **Notion:** pending (no access to the decision log from this session)
- **Source:** the owner in a Claude Code chat, 29 November 2026, issue [#385](https://github.com/Guccimane44/Vocalbularium/issues/385): "if there is a look up then it is great. but if there is no such a lookup, we use stronger model … and we use argon as that stronger option", then "yes, rewrite the master plan". The [v0.17.0 master plan](../plans/v0.17.0/README.md#routing-by-lookup) and the [step 4 plan](../plans/v0.17.0/04-generation.md).
- **Affected docs:** [generation](../subsystems/generation.md) (the provider section and the generation record), [module catalog](../subsystems/module-catalog.md) (the German core's `entry` and `separable` fields, the reference rules in its prompts), [quality gate](../subsystems/quality-gate.md) (content checks with references, the German rubric), the [page](../screens/page.md) screen (credit links, a foreign card's hidden headings), the [code standards](../code-standards.md) (the reference lookups' privacy row), [D11](d11.md) and [D36](d36.md) (one pinned model), [scope](../product/scope.md)
- **Open items:** whether Argon earns its place, measured in v0.17.0 step 5; until then the fallback is on.

## Context

v0.17.0 step 3b built dictionary lookups for a German card: the German and the English Wiktionary live, and OpenThesaurus from a local copy ([step 3b](../plans/v0.17.0/03b-references.md)). In its prototype, Haiku 5.5 with the references in the request cut etymology fails from 27 in 84 graded cards to about 8 in 124, and declension fails from 10 of 45 to 3 of 44. The planned model picker would have given every facet a difficulty and sent each card to the cheapest model for its hardest facet. Most of what made a facet hard is now covered by a reference. What remains is a card whose references are missing.

[D11](d11.md) (with Q46) and [D36](d36.md) keep one pinned model at a time, with no automatic fallback.

## Decision

**A card goes to the default model when the lookups it needs found something, and to the fallback model when they found nothing or failed.**

- **The models.** Claude Haiku 5.5 stays the default (`OPENCODE_MODEL`). Gemini 4 Argon is the fallback (`OPENCODE_FALLBACK_MODEL`). Both go through OpenCode Go, the one adapter. If the fallback is set to the default model, routing is off.
- **The lookups a card needs** (German module):

  | Selection | Needed |
  | --- | --- |
  | A German noun, verb or adjective | its inflection table in the German Wiktionary, and a synonym list in OpenThesaurus or the German Wiktionary |
  | Any other German word | a synonym list |
  | A foreign word | a synonym list in the English or the German Wiktionary |
  | A sentence | nothing: it makes no lookup and goes to the default model |

  Only the facets the deck's module asks for count: without Synonyms, the synonym list is not needed; without any grammar facet, the table is not. Before generation, the part of speech comes from the selection's German Wiktionary entries, and a selection with no German entry counts as foreign.
- **What does not route.** Etymology does not: with no entry, a card has no etymology on either model. Antonyms do not, until step 5 shows whether the default model's antonyms fail without a list.
- **A failed lookup** (a timeout, a 429, a server error) counts as not found, so the card goes to the fallback and has no etymology. Retry looks the selection up again.
- **When the fallback fails or times out,** the attempt is tried once more on the default model with the same references, and a diagnostic event records it. If that fails too, the attempt fails, as today.
- **The generation record** keeps the model that wrote each part, as now. It also records, per part, what its lookups found (`found`, `none` or `failed`) and the page or copy it came from. The card's credit links read it.
- **One request per card** ([D17](d17-one-request.md)) is unchanged. Every lookup runs before the request.
- **Privacy** is unchanged from step 3b: a lookup sends Wiktionary only the selected word and a User-Agent naming the repository, and OpenThesaurus is read locally. Diagnostics log each lookup's status, not its text.

This amends D11's and D36's "one pinned model at a time" and D36's "no automatic fallback" for the German module. Other modules keep one model until v0.17.0 step 9 gives them lookups of their own.

## Why

- **A reference does most of the work** of a stronger model on the facets that need knowledge: etymology, forms and synonyms ([step 3b results](../plans/v0.17.0/03b-references.md#prototype-results-2026-11-28)).
- **Whether a lookup found something is known before the request,** so the rule needs no difficulty table and no measurement per facet to work. It is one function, testable on its own.
- **Argon is Go's strongest model** (Artificial Analysis Intelligence Index 50.4 against Haiku's 36.5). It was much better than Haiku on German inflection in step 1 (declension fails 6% against 19%), which is where a missing table hurts.
- **One fallback is cheaper to build and to explain** than a picker. Its cost is measured in step 5: about 15% of German words and about half of foreign ones would go to Argon, by step 3b's coverage.

## Consequences

- **Two models to configure and to watch.** The fallback can be switched off by one setting.
- **Step 5 decides whether the fallback stays.** If Argon is not clearly better on the cards whose lookups miss, the fallback is set to Haiku and only the references remain.
- **The gate runs both routes:** its golden set includes words with and without entries.
- **Other modules are unchanged** until they get their own sources.
