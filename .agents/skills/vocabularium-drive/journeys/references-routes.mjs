// References and routing (D385, v0.17.0 step 8): a German word whose lookups
// find its entries is written by the default model and credits its sources; a
// foreign word with no synonym list goes to the fallback and shows no German
// grammar headings; a word captured while Wiktionary fails goes to the
// fallback, and its Retry once lookups work again goes back to the default
// model. Needs `launch --provider live`, which spends Go usage. See features/references.md.
import { execFileSync } from 'node:child_process';
import { cardButton, componentArticle } from '../../../../tests/browser/helpers.mjs';

const DEFAULT = 'claude-haiku-5-5';
const FALLBACK = process.env.OPENCODE_FALLBACK_MODEL ?? 'gemini-4-argon';
const GRAMMAR = /^(Article|Declension|Conjugation|Comparison|Case)$/;
const until = async (check, what, timeout = 180000) => {
  for (const start = Date.now(); !(await check());) {
    if (Date.now() - start > timeout) throw new Error(`Timed out: ${what}`);
    await new Promise(done => setTimeout(done, 500));
  }
};
const lookups = mode => execFileSync('npm', ['run', '--silent', 'drive', '--', 'lookups', mode], { stdio: 'inherit' });

export default async function ({ page, app, capture, webPage, shot, query, json }) {
  const german = key => query(`SELECT p.id AS page, c.id, c.status, c.attempt_id, c.generation FROM pages p JOIN components c ON c.page_id = p.id
    WHERE p.selected_text = $1 AND c.module_type = 'german' ORDER BY p.created_at DESC LIMIT 1`, [key]).then(([row]) => row && { ...row, generation: typeof row.generation === 'string' ? JSON.parse(row.generation) : row.generation });
  const card = () => componentArticle(page, 'German');
  /** Opens a page and waits for its own title: a hash route keeps the previous page's cards until it renders. */
  async function opened(id, key) {
    await page.goto(`${app}#page/${id}`);
    await page.locator('h1.main-key').filter({ hasText: key }).waitFor();
    await card().waitFor();
  }
  /** Captures a key from a web page and waits for its German card to complete. */
  async function captured(key) {
    const tab = await webPage();
    await capture(key);
    await tab.close();
    await until(async () => (await german(key))?.status === 'completed', `${key}'s German card completes`);
    const row = await german(key);
    await opened(row.page, key);
    return row;
  }
  const modelOf = row => row.generation?.core?.model;
  const sourced = row => Object.entries(row.generation ?? {}).filter(([, entry]) => entry?.sources?.length).map(([part, entry]) => `${part}: ${entry.sources.join(', ')}`);

  // 1. Its lookups found a table and a synonym list: the default model, with sources and a credit line.
  const bank = await captured('Bank');
  await json('bank', { model: modelOf(bank), sources: sourced(bank) });
  if (modelOf(bank) !== DEFAULT) throw new Error(`Bank went to ${modelOf(bank)}, not ${DEFAULT}.`);
  if (!sourced(bank).length) throw new Error('Bank credits no source.');
  await card().getByRole('link', { name: 'Wiktionary', exact: true }).first().waitFor();
  await shot('bank-default-model-with-credits');

  // 2. A foreign word with no synonym list: the fallback, and no German grammar heading.
  const shuttle = await captured('shuttle');
  await json('shuttle', { model: modelOf(shuttle), sources: sourced(shuttle) });
  if (modelOf(shuttle) !== FALLBACK) throw new Error(`shuttle went to ${modelOf(shuttle)}, not ${FALLBACK}.`);
  const headings = await card().getByText(GRAMMAR).evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).map(node => node.textContent));
  if (headings.length) throw new Error(`shuttle's card shows German grammar headings: ${headings.join(', ')}.`);
  await shot('shuttle-fallback-no-grammar-headings');

  // 3. Wiktionary fails: the fallback, with nothing credited. Retry once it works: the default model, with sources.
  lookups('fail');
  let kiefer;
  try { kiefer = await captured('Kiefer'); } finally { lookups('work'); }
  await json('kiefer-lookups-failed', { model: modelOf(kiefer), sources: sourced(kiefer) });
  if (modelOf(kiefer) !== FALLBACK) throw new Error(`Kiefer with failed lookups went to ${modelOf(kiefer)}, not ${FALLBACK}.`);
  if (sourced(kiefer).some(line => line.includes('wiktionary'))) throw new Error('Kiefer credits Wiktionary although its lookup failed.');
  await shot('kiefer-lookups-failed-fallback');

  await (await cardButton(page, 'Retry German')).click();
  const confirm = page.getByRole('button', { name: /^(Yes, retry German|Retry)$/ }).last();
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await until(async () => { const row = await german('Kiefer'); return row.attempt_id !== kiefer.attempt_id && row.status === 'completed'; }, 'the retried card completes');
  const retried = await german('Kiefer');
  await json('kiefer-after-retry', { model: modelOf(retried), sources: sourced(retried) });
  if (modelOf(retried) !== DEFAULT) throw new Error(`Kiefer's Retry went to ${modelOf(retried)}, not ${DEFAULT}.`);
  if (!sourced(retried).length) throw new Error('Kiefer\'s Retry credits no source.');
  await opened(retried.page, 'Kiefer');
  await card().getByRole('link', { name: 'Wiktionary', exact: true }).first().waitFor();
  await shot('kiefer-retry-default-model-with-credits');
}
