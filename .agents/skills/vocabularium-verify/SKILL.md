---
name: vocabularium-verify
description: "Select and run Vocabularium regression checks, investigate CI failures, and record evidence for an incremental change. Use for testing or verification of this repository; live provider and hosted checks apply only when that testing is authorized."
---

# Vocabularium Verify

Verify the changed behavior and its affected invariants. Run from the Vocabularium repository root. Read `AGENTS.md`, `package.json`, and the relevant specification before selecting checks. The current Node requirement is in `package.json`; use that runtime, including for commands launched by npm, rather than assuming the system Node is suitable.

## Prepare the test environment

Database and browser suites require PostgreSQL 18. Follow the [local setup and disposable-database instructions](../../../docs/subsystems/store.md#commands-and-disposable-databases), and inspect `tests/helpers/database.mjs` when diagnosing fixture failures. npm test commands load ignored `.env.postgres` when present; CI supplies `TEST_DATABASE_ADMIN_URL`. The configured test role must be able to create disposable databases and have the fixture permissions described in the setup guide. Its connection must target the loopback `postgres` maintenance database, never the development account database. Fixtures apply migrations to uniquely named databases and remove only their own databases during cleanup; do not substitute a broad reset or run tests against owner data.

Use `npm ci` when dependencies need installing or the lockfile changed. Install Playwright Chromium when missing. Browser tests use isolated Chrome profiles and their own servers on ports 4317/4318. Check for listener conflicts; do not terminate an unrelated user server to make a test pass. The owner often runs their own API on 4318: build a test copy with `VOCABULARIUM_API_URL=http://127.0.0.1:<port> npm run build`, copy `artifacts/extension` to a scratch folder, run with `TEST_API_PORT=<port> VOCABULARIUM_API_URL=http://127.0.0.1:<port> VOCABULARIUM_TEST_EXTENSION=<copy>` on a free port, then rebuild with plain `npm run build` so the owner's loaded extension points at 4318 again. The npm test hooks build workspace packages, and `test:browser` also builds the extension. Before running a test file directly, build the required packages/extension and load the same test environment, for example with Node's `--env-file-if-exists=.env.postgres` option.

## Select checks

The commands below already exist. Confirm them against the checkout when using this skill; record actual counts rather than copying an earlier run.

| Changed area | Starting point |
| --- | --- |
| Documents or skill instructions | `npm run check`, changed links, and any applicable skill validation; no product browser run solely for prose |
| Account, store, modules, generation, decks, pages | Relevant files in `tests/`; `npm test` for shared logic or a complete backend regression pass |
| Browser sessions, operation receipts, capture, publish or page deletion | `npm run check:sessions` (every order of these operations; see the [sessions skill](../vocabularium-sessions/SKILL.md)), then the related tests |
| PostgreSQL, migrations, operation ordering, recovery journal | Relevant scenarios in `tests/postgres.test.mjs` and related store/generation tests; use the local guide for backup/restore rehearsals when those operations are in scope |
| Bounded lists, sorting, read routes, cursors | `tests/reads.test.mjs` and the affected browser list scenarios |
| Upgrade compatibility | `tests/upgrade.test.mjs`, `tests/extension.test.mjs`, and `tests/browser/upgrade.test.mjs` |
| Extension interactions or browser lifetime | The relevant journey in `tests/browser/`; `npm run test:browser` for the complete product and foundation browser suite |
| API routes or schemas | `npm run openapi` and commit `docs/api/openapi.json`; CI fails when the committed reference differs |
| How anything moves: a drag, an add, a delete, a way back | Add the move to `tests/browser/motion.test.mjs`; `motion.mjs` records every frame and fails on a row moving back, leaping, vanishing and returning, or a flash. Screens disable animation, so they cannot show this |
| Seeing a change work, or reproducing a vague report | `npm run drive` and a journey from the [Drive skill](../vocabularium-drive/SKILL.md); its evidence is a proof for the PR, not a regression test |
| How any screen looks | `npm run screens -- --base main` and its report; see the [screens guide](../../../docs/guides/screens.md). CI's `screens` job compares with main's baseline |
| Build/package | `npm run build`, `python3 scripts/package.py`, and verification of the resulting archive; see `$vocabularium-deliver` |

Test the changed behavior first, then broaden when shared invariants, failures, or required CI justify it. For changes spanning UI, storage, or extension/backend boundaries, exercise the affected user journey through the existing browser harness or an appropriate browser smoke check. Unit tests alone do not verify an integrated flow. Local product browser tests use the real extension, API, and disposable PostgreSQL databases with controlled generation providers; identify those substitutes and any uncovered behavior. A browser smoke check is distinct from automated E2E regression coverage.

Use [current scope](../../../docs/product/scope.md) to separate supported behavior from accepted requirements awaiting implementation. Use [capture and save](../../../docs/subsystems/capture-and-save.md) for capture and save recovery, [generation](../../../docs/subsystems/generation.md) for interruption, component completion and retry, and [scope](../../../docs/product/scope.md#upgrade-from-earlier-builds) for upgrades. For store changes, check the affected ordering, replay, component identity, and cross-installation behavior. Add a regression scenario for a meaningful bug or new behavior, not a test that merely mirrors changed wording or implementation.

Read `.github/workflows/verify.yml` for required CI. Database/browser suites currently run on Linux with PostgreSQL; Windows and Linux foundation jobs cover syntax/type checks, extension-worker checks, building, and packaging. Green Windows packaging does not establish native Windows PostgreSQL/browser behavior.

## Diagnose failures

Read the failing assertion and logs before rerunning. Distinguish a product regression, environment failure, and a test that observes the wrong state. The reliability scenario intentionally controls worker wake sources and waits for successful publication receipts to clear; preserve what those assertions prove. Do not remove lifecycle evidence or extend timeouts just to obtain green CI.

`npm run test:browser` (`scripts/browser-tests.mjs`) runs each journey file on its own and runs a failed file once more. A file that then passes still fails the run, named as failing at random; a file that fails twice is named as failing every time. Treat a test that fails at random as a race to find, in the product or the test: the editing journey's "Chinese added" timeout was a real race in the product (#315). Do not rerun CI until it is green. `npm run test:browser -- <file>…` runs only those files.

If a transient infrastructure failure outside the tests (a runner or package download) is supported by evidence, retry the failed job once. A repeated identical failure needs investigation or an explicit blocker. `main` requires every job of `verify.yml` to pass on a branch that is up to date with `main`; never merge with `--admin` to get past it. Wait for checks on the actual PR head; green checks for a predecessor do not verify later edits. Stop broad reruns after the relevant checks pass unless new changes or unresolved concerns justify them.

## Live checks are a separate mode

Inspect the smoke scripts and the target's current source/API revision first. The hosted procedures in `docs/history/mvp/M6-Delivery.md` describe the retired Render deployment and are historical context only. Confirm compatibility, the agreed target, and the task/session's existing authorization: live generation spends provider usage. Do not infer that a generic request to run regressions includes live writes.

- `npm run smoke:generation` loads `.env` and runs the content modules' golden sets (`tests/golden/`) through `OpenCodeProvider` directly, without exercising the API, database, or extension; `npm run smoke:generation -- chinese` runs one module. It applies the catalog's content checks to every card and writes `.data/golden/<time>.md`. `GOLDEN_MODEL=claude-code/claude-haiku-5-5` writes the cards through headless Claude Code on the owner's plan instead (`scripts/claude-code.mjs`, needing `CLAUDE_CODE_OAUTH_TOKEN`); it never calls OpenCode, so a card that would route to the fallback is written by the same model and its reasons are recorded. `npm run references:bench` takes the same variable, and `--module english` for English's runs.
- `npm run judge -- <module>` scores the latest golden run of a module against its `rubric.md` with the generator's model; `npm run judge -- --calibrate [module] [--part dev|held-out]` scores the calibration set (`tests/golden/calibration/`), or one part of it; `JUDGE_MODEL=claude-code/claude-opus-5-5` judges through headless Claude Code on the owner's plan, and `--runs 3` with `npm run judge:report -- <runs…>` gives missed fails across runs. The judge's verdicts count for a module only while its latest calibration agrees on at least 90% of the cards and misses no recorded fail. A calibration card whose recorded verdict proves wrong is relabelled only with the verifiable reason in its `reason`, or in its `reasons` for a card graded per criterion.
- `npm run gate -- <module>` runs the offline catalog tests, the golden set with its checks, and the calibrated judge, and passes only with no failed card and at most 10% weak ones. A judge from another model family (`AUDIT_MODEL`, Gemini 4 Argon by default) then audits the same cards and lists every card the two judges score differently, with both sets of reasons; it never changes the verdict; `AUDIT_MODEL=off` leaves it out. On the owner's Claude plan, `GOLDEN_MODEL=claude-code/claude-haiku-5-5` and `JUDGE_MODEL=claude-code/claude-opus-5-5` write and judge the cards through Claude Code, with `CLAUDE_CODE_OAUTH_TOKEN` in `.env`. It writes `.data/gates/<module>-<time>.md`. Run it when a module's prompts or rubric change, or a language is added; not on every commit.

### The gate loop

To bring a module to a passing gate without the owner: run the gate, read its report, and fix the cause of each failure where it lives: the module's prompt for a wrong card, a facet's check or the rubric only when it is demonstrably wrong (say so in the change), the calibration set only with a verifiable reason. An audit disagreement is a lead, not a failure: fix it only when its reason holds up, since the audit is stricter than the reviewed labels and misreads some rules (it faults an Expertise card's short answer for an unrelated key). Then run the gate again. Stop and report when the gate passes; after five rounds; or when the same failure repeats unchanged after a fix, which means the cause is not where you looked. Every round's report stays in `.data/gates/`, and the final one goes in the PR.

Keep secrets out of command output and evidence. Use the ignored environment file/backend secret settings; never print the file. Honor existing authorization without repeatedly asking for the same connection. On a live failure, retain the evidence and diagnose before resubmitting operations or making more model calls.

## Record evidence

When verification serves a tracked milestone or acceptance gate, consult its Notion completion criteria using the [project workflow](../../../docs/guides/project-workflow.md), alongside the relevant repository specification. Within the user's tracking authorization, update the existing milestone with a concise result and links to detailed evidence: revision, exercised journey, real/mocked dependencies, and remaining gaps. Preserve the distinction between automated regression, browser smoke, deployment, and owner acceptance. Routine checks need no new Notion entry; if the connector is unavailable, include the proposed update as pending in the handoff.

Report the revision, changed behavior, commands/scenarios, result, relevant environment, real/mocked dependencies, and remaining coverage gaps. Keep controlled local tests, browser smoke checks, live provider samples, hosted synchronization, archive verification, and native Windows checks distinct. Use the current issue/PR and relevant acceptance specification for the increment; `docs/history/mvp/M5-Acceptance.md` supplies historical MVP criteria only where still applicable. Read current limitations; do not copy stale pending gates forward or mark unperformed checks passed.

### Milestone review packet

At the end of a milestone, post one review packet on its tracker issue, as the [project workflow](../../../docs/guides/project-workflow.md#milestone-review) describes: screenshots of every changed screen in both themes and every interface language, before and after (the `screens-report` artifact of the PR's CI, or `npm run screens -- --base <ref>`, has them all); golden-set output diffs for every changed prompt, when live runs are authorized; the suites and counts, the journeys exercised and what was mocked; the defaults taken, gathered from the milestone's PR descriptions; and the known gaps. The owner reviews the milestone from this packet, so make each screenshot's screen, theme and language plain from its name or caption.

Review any new `docs/history/evidence/` artifact before committing it. Prefer synthetic examples without account/session identifiers or credentials. Link the current CI run and describe remaining acceptance in plain language.
