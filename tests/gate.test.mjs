// The gate on the owner's Claude plan (v0.17.0 step 8 for English and Chinese):
// GOLDEN_MODEL and JUDGE_MODEL through Claude Code, the audit left out while Go
// is off. Without the token the gate runs its offline tests, then stops each
// live step with a message that names the token, before any card or lookup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdir, readFile, rm } from 'node:fs/promises';

// Set but empty, so neither the environment nor .env (which never overrides what is set) gives a key, token or database.
const env = { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', GOLDEN_MODEL: 'claude-code/claude-haiku-5-5', JUDGE_MODEL: 'claude-code/gate-test-judge',
  AUDIT_MODEL: 'off', CLAUDE_CODE_OAUTH_TOKEN: '', OPENCODE_API_KEY: '', DATABASE_URL: '' };
const goldenRuns = async () => (await readdir('.data/golden').catch(() => [])).length;

for (const module of ['english', 'chinese']) test(`without the token, the ${module} gate passes its offline tests and stops cleanly, naming the token`, async () => {
  const before = await goldenRuns();
  const gate = spawnSync(process.execPath, ['scripts/gate.mjs', module], { encoding: 'utf8', env, maxBuffer: 16 * 1024 * 1024 });
  const report = /Report: (\S+)/.exec(gate.stdout)?.[1];
  assert.ok(report, `the gate wrote a report: ${gate.stderr}`);
  try {
    assert.equal(gate.status, 1, 'a gate with no golden run fails');
    assert.match(gate.stdout, /^✓ Offline tests: [1-9]\d* passed, 0 failed$/m, 'the offline tests ran, and their counts were read');
    assert.match(gate.stdout, /^✗ Golden set: did not run$/m);
    assert.match(gate.stdout, /^✗ Judge: not calibrated for \w+ with claude-code\/gate-test-judge: run JUDGE_MODEL=claude-code\/gate-test-judge npm run judge -- --calibrate \w+, with CLAUDE_CODE_OAUTH_TOKEN in \.env/m);
    assert.doesNotMatch(gate.stdout, /Audit/, 'with no golden run there is nothing to audit');
    const text = await readFile(report, 'utf8');
    assert.match(text, new RegExp(`^# Gate: ${module} · failed\n\n\\S+ · model claude-code/claude-haiku-5-5 · judge claude-code/gate-test-judge · audit off$`, 'm'), 'the report names the models on the plan');
    assert.match(text, /^- Put CLAUDE_CODE_OAUTH_TOKEN from `claude setup-token` in the ignored \.env file first: GOLDEN_MODEL=claude-code\/claude-haiku-5-5 writes through Claude Code\.$/m,
      'the golden step quotes the reason, not a stack trace');
    assert.equal(await goldenRuns(), before, 'no golden run was written');
  } finally { await rm(report, { force: true }); }
});

test('without the token, the judge stops before its first card', () => {
  const judge = spawnSync(process.execPath, ['scripts/judge.mjs', '--calibrate', 'english'], { encoding: 'utf8', env });
  assert.equal(judge.status, 1);
  assert.match(judge.stderr, /Put CLAUDE_CODE_OAUTH_TOKEN .* JUDGE_MODEL=claude-code\/gate-test-judge judges through Claude Code/);
});
