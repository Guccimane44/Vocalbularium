import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { CATALOG_FAMILIES, contentModule, folderOf, MODULE_IDS, MODULES } from '@vocabularium/domain/catalog';
import { composeModule } from '@vocabularium/domain/composer';
import { formatContent } from '@vocabularium/domain/content';
import { validateGenerated } from '@vocabularium/domain/generated';
import { INTERFACE_LANGUAGES } from '@vocabularium/contracts';
import { GOLDEN_PLANS } from '@vocabularium/domain/golden';
import { goldenSets, moduleSet } from '../scripts/golden-sets.mjs';
import { REFERENCE_MODULES } from '../src/server/references/index.mjs';

// Catalog conformance (D11): every module, facet and input type is complete,
// so a module or facet added to the catalog cannot miss its prompt, shape,
// formatter or sample.
const SRC = new URL('../packages/domain/src/catalog/', import.meta.url);
const INPUT_TYPES = ['word_phrase', 'sentence'];
const promptFiles = dir => existsSync(dir) ? readdirSync(dir).filter(file => file.endsWith('.prompt.md')).sort() : [];
const content = MODULE_IDS.filter(id => MODULES[id].kind === 'content');

test('families and modules each have their folder, and module IDs are unique', () => {
  assert.equal(new Set(MODULE_IDS).size, MODULE_IDS.length);
  for (const family of CATALOG_FAMILIES) {
    assert.ok(family.label && existsSync(new URL(`${family.folder}/family.ts`, SRC)), family.id);
  }
  for (const id of MODULE_IDS) {
    const module = MODULES[id];
    assert.equal(module.id, id);
    assert.ok(module.label && module.description, id);
    assert.ok(existsSync(new URL(`${folderOf(id)}/module.ts`, SRC)), `${id} has no folder`);
  }
});

test('input modules are never generated and have no facets or facet prompts', () => {
  for (const id of MODULE_IDS.filter(each => MODULES[each].kind === 'input')) {
    const module = MODULES[id];
    assert.deepEqual([...module.facets], [], id);
    assert.ok(!existsSync(new URL(`${folderOf(id)}/facets/`, SRC)), `${id} has facet folders`);
  }
  // Since D17 no request reads the main key for the run.
  assert.deepEqual(promptFiles(new URL('main-key/', SRC)), []);
});

test('each content module has its core first, then facets unique by ID and abbreviation', () => {
  for (const id of content) {
    const module = MODULES[id];
    assert.equal(module.core.id, 'core', id);
    assert.ok(module.core.shape, `${id} has one core shape (D17)`);
    const ids = module.facets.map(facet => facet.id);
    assert.ok(!ids.includes('core'), id);
    assert.equal(new Set(ids).size, ids.length, `${id} repeats a facet ID`);
    const abbreviations = module.facets.map(facet => facet.abbreviation);
    assert.equal(new Set(abbreviations).size, abbreviations.length, `${id} repeats an abbreviation`);
    for (const facet of module.facets) {
      assert.ok(facet.label && facet.abbreviation && facet.description && facet.applies.length, `${id}.${facet.id}`);
    }
  }
});

test('each facet has one prompt, the core its own, a Retry prompt and a reading prompt, and nothing else is in the folders (D17, D19)', () => {
  for (const id of content) {
    const module = MODULES[id];
    const folder = new URL(`${folderOf(id)}/`, SRC);
    // A module written from dictionary entries (D385) also has its rules for them, and no other module has.
    assert.deepEqual(promptFiles(folder), REFERENCE_MODULES.has(id) ? ['module.prompt.md', 'references.prompt.md'] : ['module.prompt.md'], id);
    // A module without facets has no facet to Retry, so no Retry prompt (D24).
    // What the facets rely on from the core may sit in its own file (facets.prompt.md).
    assert.deepEqual(promptFiles(new URL('facets/core/', folder)).filter(file => file !== 'facets.prompt.md'), ['core.prompt.md', 'reading.prompt.md', ...(module.facets.length ? ['retry.prompt.md'] : [])], `${id}.core`);
    // A retired facet is never asked for, so it has no prompt.
    for (const facet of module.facets) {
      assert.deepEqual(promptFiles(new URL(`facets/${facet.id}/`, folder)), [], `${id}.${facet.id} has no prompt per input type`);
      assert.equal(existsSync(new URL(`facets/${facet.id}/prompt.md`, folder)), !facet.retired, `${id}.${facet.id} has its prompt, unless it is retired`);
    }
    const folders = readdirSync(new URL('facets/', folder)).sort();
    assert.deepEqual(folders, ['core', ...module.facets.map(facet => facet.id)].sort(), `${id} has a facet folder the module does not list`);
  }
});

test('the composer builds one request for every module with all its facets, and a Retry per facet (D17)', () => {
  for (const id of content) {
    const facets = MODULES[id].facets.filter(facet => !facet.retired).map(facet => facet.id);
    const request = composeModule({ module: { id: 'i', type: id }, selectedText: 'x', facets });
    assert.ok(request.instructions && request.schema.properties.core && request.maxTokens > 0, id);
    assert.ok(!('inputType' in request.input), `${id} sends no input type`);
    // The core's flags come first (D17).
    assert.ok(['kind', 'relevance', 'language'].includes(Object.keys(request.schema.properties.core.properties)[0]), `${id} core starts with its flag`);
    for (const facet of facets) {
      const retry = composeModule({ module: { id: 'i', type: id }, selectedText: 'x', facets: [facet], core: { kind: 'word' } });
      assert.deepEqual(Object.keys(retry.schema.properties), ['facets'], `${id}.${facet} retry`);
    }
  }
});

test('what the facets rely on from the core reaches every request that writes a facet, with the core or alone', () => {
  for (const id of content) {
    const file = new URL(`${folderOf(id)}/facets/core/facets.prompt.md`, SRC);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8').trim();
    const facets = MODULES[id].facets.filter(facet => !facet.retired).map(facet => facet.id);
    assert.ok(composeModule({ module: { id: 'i', type: id }, selectedText: 'x', facets }).instructions.includes(text), `${id} with its core`);
    for (const facet of facets) {
      assert.ok(composeModule({ module: { id: 'i', type: id }, selectedText: 'x', facets: [facet], core: { kind: 'word' } }).instructions.includes(text), `${id}.${facet} alone`);
    }
  }
});

// Samples (D20, K63): every content module has a word's and a sentence's card
// in every interface language, and each German facet that never applies to a
// noun its own word's card (K65); the main key and Context their text.
const LANGUAGE_CODES = ['en', 'ar', 'es', 'fr', 'ru', 'zh-Hans'];
const samplesIn = folder => existsSync(new URL(`${folder}/samples/`, SRC)) ? readdirSync(new URL(`${folder}/samples/`, SRC)).map(file => file.replace(/\.json$/, '')).sort() : [];
const readSample = (folder, language) => JSON.parse(readFileSync(new URL(`${folder}/samples/${language}.json`, SRC), 'utf8'));
const checkCard = (id, given, inputType, name) => {
  const checked = validateGenerated(id, given);
  // A Languages core says which it read (D17); an Expertise core has no kind.
  if ('kind' in checked.core) assert.equal(checked.core.kind, inputType === 'sentence' ? 'sentence' : 'word', name);
  const stored = formatContent(id, checked);
  // A spoken core has no text of its own: its top line and its audio (D24).
  if (contentModule(id).core.spoken) assert.equal(stored.core, '', name);
  else assert.ok(stored.core, name);
  for (const facet of Object.keys(checked.facets)) assert.ok(stored.facets[facet], `${name} ${facet}`);
};

test('every sample is written in every interface language, validates against its shapes and formats into markdown', () => {
  for (const id of MODULE_IDS) {
    const folder = folderOf(id);
    if (id === 'text') { assert.deepEqual(samplesIn(folder), [], 'Text starts empty'); continue; }
    assert.deepEqual(samplesIn(folder), [...LANGUAGE_CODES].sort(), id);
    for (const language of LANGUAGE_CODES) {
      const sample = readSample(folder, language);
      for (const inputType of INPUT_TYPES) {
        const name = `${id} ${language} ${inputType}`;
        if (MODULES[id].kind === 'input') assert.equal(typeof sample[inputType], 'string', name);
        else checkCard(id, sample[inputType], inputType, name);
      }
    }
  }
  for (const facet of ['conjugation', 'comparison', 'case']) {
    const folder = `${folderOf('german')}/facets/${facet}`;
    assert.deepEqual(samplesIn(folder), [...LANGUAGE_CODES].sort(), facet);
    for (const language of LANGUAGE_CODES) {
      const sample = readSample(folder, language);
      checkCard('german', sample.word_phrase, 'word_phrase', `german.${facet} ${language}`);
      assert.ok(sample.word_phrase.facets[facet], `german.${facet} ${language} holds the facet`);
    }
  }
});

test('every content module has a golden set (C8)', () => {
  const sets = goldenSets();
  for (const set of sets) assert.ok(set.modules.length > 0 && set.modules.every(id => MODULE_IDS.includes(id)), set.name);
  for (const set of sets.filter(each => !(each.name in GOLDEN_PLANS))) assert.ok(set.inputs.length > 0, set.name);
  assert.deepEqual([...new Set(sets.flatMap(set => set.modules))].sort(), [...content].sort());
});

// A facet comes with its failure points (the module's golden plan), and the
// module's golden folder fills every one of them.
test('every module with a golden plan fills its failure points', () => {
  for (const module of Object.keys(GOLDEN_PLANS)) {
    const { gaps } = moduleSet(module);
    assert.deepEqual(gaps.map(gap => gap.message), [], `tests/golden/${module} has ${gaps.length} gaps`);
  }
});

// Pages (D20, K62): every family with modules, every module in the module
// window and every facet but the core has its page's text, and no explanation
// or single sample file of the earlier releases remains.
test('every family, window module and facet but the core has its page text, and the earlier files are gone', async () => {
  const { aboutBlocks, facetAbout, familyAbout, moduleAbout } = await import('@vocabularium/domain/about');
  const { WINDOW_MODULES } = await import('@vocabularium/domain/page-modules');
  const text = value => typeof value === 'string' && value.trim().length > 0;
  for (const family of CATALOG_FAMILIES) {
    const about = familyAbout(family.id);
    assert.ok(text(about?.summary) && about.steps.length === 3 && about.steps.every(step => text(step.title) && text(step.text)), family.id);
  }
  for (const id of MODULE_IDS) {
    if (!WINDOW_MODULES.includes(id)) { assert.equal(moduleAbout(id), undefined, `${id} is not in the window and has no page`); continue; }
    const about = moduleAbout(id);
    // Three facts for a Languages module; the others have none (D21).
    const facts = folderOf(id).startsWith('languages/') ? 3 : 0;
    assert.ok(text(about?.summary) && (about.facts ?? []).length === facts && (about.facts ?? []).every(fact => text(fact.label) && text(fact.value) && text(fact.note)), id);
    assert.ok(aboutBlocks(id).length > 0, `${id} renders as markdown`);
    if (MODULES[id].kind !== 'content') continue;
    assert.equal(facetAbout(id, 'core'), undefined, `${id}: the core is explained by its module`);
    for (const facet of MODULES[id].facets) {
      const about = facetAbout(id, facet.id);
      assert.ok(text(about?.summary) && text(about.appliesTo) && text(about.describes), `${id}.${facet.id}`);
    }
  }
  const leftovers = readdirSync(SRC, { recursive: true }).map(String).filter(path => /(?:^|[\\/])(?:explanation(?:\.[A-Za-z-]+)?\.md|sample\.json)$/.test(path));
  assert.deepEqual(leftovers, [], 'no explanation.md or sample.json remains (D20)');
});

test('every facet page has at least one sample in every interface language (D21)', async () => {
  const { facetSamplesOf } = await import('@vocabularium/domain/about');
  const { PARENTS } = await import('@vocabularium/domain/parents');
  for (const language of INTERFACE_LANGUAGES)
    for (const [parent, { facets }] of Object.entries(PARENTS))
      for (const [facet, { retired }] of Object.entries(facets)) if (!retired) assert.ok(facetSamplesOf(parent, facet, language).length, `${parent}/${facet} in ${language}`);
});

test('a facet’s sample is its own part of a sample in the interface language, only for the inputs it applies to', async () => {
  const { facetSampleOf, facetSamplesOf, sampleKeyOf, sampleOf } = await import('@vocabularium/domain/about');
  const plain = blocks => JSON.stringify(blocks);
  // Article applies to words only: German's sample word "language" is die Sprache.
  assert.match(plain(facetSampleOf('german', 'article', 'word_phrase')), /die Sprache/);
  assert.equal(facetSampleOf('german', 'article', 'sentence'), null);
  // Examples applies to both, and each sample holds that facet only.
  for (const inputType of INPUT_TYPES) {
    const blocks = facetSampleOf('german', 'examples', inputType);
    assert.ok(blocks?.length, inputType);
    assert.deepEqual(sampleOf('german', inputType).facets.find(each => each.facet === 'examples').body, blocks);
  }
  assert.ok(facetSampleOf('chinese', 'pinyin', 'sentence')?.length);
  // A facet that never applies to a noun has its own word (K65): Conjugation speak, sprechen.
  assert.match(plain(facetSampleOf('german', 'conjugation', 'word_phrase')), /spr(e|i)ch/);
  assert.equal(facetSampleOf('german', 'conjugation', 'sentence'), null);
  // A grammar facet's sample is a German key in every language (2026-11-27).
  assert.equal(sampleKeyOf('german', 'word_phrase', 'ru', 'conjugation'), 'sprechen');
  // The card a facet sits on is its own sample's, core and all, or its module's.
  const [speak] = facetSamplesOf('german', 'conjugation');
  assert.equal(speak.key, 'sprechen');
  assert.match(plain(speak.card.core), /Stimme/);
  assert.doesNotMatch(plain(speak.card.core), /Sprache/);
  // The module's sample is a foreign key, so Article shows on a German key of its own.
  assert.deepEqual(facetSamplesOf('german', 'article', 'fr').map(each => [each.inputType, each.key]), [['word_phrase', 'Sprache']]);
  assert.ok(!sampleOf('german', 'word_phrase', undefined, 'fr').facets.some(each => each.facet === 'article'));
  // Declension shows gut; Synonyms and Antonyms show good in the key's own language (D21, 2026-11-27).
  assert.deepEqual(facetSamplesOf('german', 'declension').map(each => [each.key, each.role]), [['gut', 'adjective']]);
  for (const facet of ['synonyms', 'antonyms']) assert.match(plain(facetSamplesOf('german', facet, 'ru')[0].card.facets.find(each => each.facet === facet).body), /[а-я]/, facet);
  // A module's sample shows every facet its sample holds that its core allows; given facets, only those that apply.
  const facets = sampleOf('german', 'word_phrase').facets.map(each => each.facet);
  assert.ok(facets.includes('examples') && !facets.includes('article') && !facets.includes('conjugation'), facets.join());
  assert.deepEqual(sampleOf('german', 'sentence', ['article', 'examples']).facets.map(each => each.facet), ['examples']);
  assert.equal(sampleOf('context', 'word_phrase').kind, 'note');
  assert.equal(sampleOf('text', 'word_phrase'), null, 'Text starts empty');
  // What a sample was written for, in the interface language.
  assert.equal(sampleKeyOf('main-key', 'word_phrase', 'zh-Hans'), '语言');
  assert.equal(sampleKeyOf('german', 'word_phrase', 'fr'), 'langue');
  assert.equal(sampleKeyOf('german', 'sentence', 'en'), 'Languages are the bridges connecting people and the world.');
  // The Expertise samples are written in the interface language; Hello, world stays English (D21).
  assert.equal(sampleKeyOf('computer-science', 'word_phrase', 'es'), 'Hello, world');
  assert.equal(sampleKeyOf('mathematics', 'word_phrase', 'zh-Hans'), '一元二次方程');
  // A language without its own sample would fall back to English; every language has one.
  assert.notDeepEqual(sampleOf('german', 'word_phrase', undefined, 'ar'), sampleOf('german', 'word_phrase', undefined, 'en'));
});

// The words the samples are written for live beside their module or facet,
// so a new language or facet brings its own (D21, K65).
test('every sample word file names a word, or a word and a sentence, in every interface language', () => {
  const files = readdirSync(SRC, { recursive: true }).map(String).filter(path => /(?:^|[\\/])sample-keys?\.json$/.test(path));
  assert.ok(files.length > 0);
  for (const path of files) {
    const words = JSON.parse(readFileSync(new URL(path, SRC), 'utf8'));
    assert.deepEqual(Object.keys(words).sort(), [...INTERFACE_LANGUAGES].sort(), path);
    for (const language of INTERFACE_LANGUAGES) {
      const entry = words[language];
      if (path.endsWith('sample-keys.json')) assert.ok(entry.word_phrase?.trim() && entry.sentence?.trim(), `${path} ${language}`);
      else assert.ok(typeof entry === 'string' && entry.trim(), `${path} ${language}`);
    }
  }
});

test('the silver set picks golden inputs on modules their golden set runs, a tenth of the golden set', () => {
  const sets = Object.fromEntries(goldenSets().map(set => [set.name, set]));
  const cards = Object.values(sets).reduce((sum, set) => sum + set.inputs.length * set.modules.length, 0);
  const { picks } = JSON.parse(readFileSync(new URL('golden/silver/silver.json', import.meta.url), 'utf8'));
  for (const pick of picks) {
    const set = sets[pick.set];
    assert.ok(set?.inputs.some(input => input.key === pick.key && (input.context ?? null) === (pick.context ?? null)), `${pick.key} is in the ${pick.set} golden set`);
    assert.ok(set.modules.includes(pick.module), `${pick.set} runs ${pick.module}`);
  }
  assert.equal(new Set(picks.map(pick => `${pick.set}|${pick.key}|${pick.context}|${pick.module}`)).size, picks.length, 'no pick twice');
  assert.ok(Math.abs(picks.length - cards / 10) <= 2, `${picks.length} picks for ${cards} golden cards`);
  for (const module of Object.values(sets).filter(set => set.inputs.length).flatMap(set => set.modules)) assert.ok(picks.some(pick => pick.module === module), `${module} has a pick`);
});

test('English tells no variety apart: no request, check or module text names British or American English (D34)', () => {
  const english = contentModule('english');
  const facets = english.facets.map(facet => facet.id);
  const requests = [
    composeModule({ module: { id: 'i', type: 'english' }, selectedText: 'x', facets }),
    composeModule({ module: { id: 'i', type: 'english' }, selectedText: 'x', facets: [] }),
    composeModule({ module: { id: 'i', type: 'english' }, selectedText: 'x', facets: [], previous: { kind: 'word', language: 'English', key: 'x', meanings: ['y'] } }),
    ...facets.map(facet => composeModule({ module: { id: 'i', type: 'english' }, selectedText: 'x', facets: [facet], core: { kind: 'word' } }))
  ];
  for (const request of requests) assert.doesNotMatch(request.instructions, /american|british/i);
  for (const facet of [english.core, ...english.facets]) {
    for (const check of facet.checks ?? []) assert.doesNotMatch(`${check.id} ${check.description}`, /american|british/i, `${facet.id}.${check.id}`);
  }
  assert.doesNotMatch(`${english.label} ${english.description}`, /american|british/i);
  assert.deepEqual(MODULE_IDS.filter(id => id.startsWith('english')), ['english']);
});

// What a module folder holds (docs/subsystems/module-catalog.md#what-a-module-folder-holds):
// the catalog folder is the only source for a module (D25), so a folder that
// lacks one of its parts fails here rather than in a page or a request.
test('every module folder holds the parts the modules spec requires', () => {
  const has = path => existsSync(new URL(path, SRC));
  const others = LANGUAGE_CODES.filter(language => language !== 'en');
  const missing = [];
  const need = (path, owner) => { if (!has(path)) missing.push(`${owner}: ${path}`); };
  for (const family of CATALOG_FAMILIES) {
    for (const file of ['family.ts', 'about.json', ...others.map(language => `about.${language}.json`)]) need(`${family.folder}/${file}`, family.id);
  }
  for (const id of MODULE_IDS) {
    const module = MODULES[id];
    const folder = folderOf(id);
    need(`${folder}/module.ts`, id);
    for (const language of others) need(`${folder}/names.${language}.json`, id);
    if (id !== 'main-key') for (const file of ['about.json', ...others.map(language => `about.${language}.json`)]) need(`${folder}/${file}`, id);
    if (id !== 'text') for (const language of LANGUAGE_CODES) need(`${folder}/samples/${language}.json`, id);
    if (module.kind !== 'content') continue;
    need(`${folder}/module.prompt.md`, id);
    // A spoken module's card has no text for the judge to score.
    if (!module.core.spoken) need(`${folder}/rubric.md`, id);
    for (const file of ['facet.ts', 'core.prompt.md', 'reading.prompt.md']) need(`${folder}/facets/core/${file}`, id);
    for (const facet of module.facets) {
      for (const file of ['facet.ts', ...(facet.retired ? [] : ['prompt.md']), 'about.json', ...others.map(language => `about.${language}.json`)]) need(`${folder}/facets/${facet.id}/${file}`, `${id}.${facet.id}`);
    }
  }
  assert.deepEqual(missing, []);
});

// A facet's `when` reads only its core's declared flags, whatever their values:
// a field it misspells, or one its core never writes, would hide the facet on
// every card. Each closed flag takes the shape's choices; a free-text flag, the
// texts a core writes for the catalog's languages and roles.
const TEXTS = [undefined, '', 'noun', 'verb', 'adjective', 'adverb', 'preposition', 'other', 'Deutsch', 'deutsch', 'Englisch', 'English', 'english', '中文', '汉语', 'Chinesisch', 'en', 'de', 'zh'];
function* combinations(flags, choices) {
  if (!flags.length) { yield {}; return; }
  const [first, ...rest] = flags;
  for (const value of choices(first)) for (const others of combinations(rest, choices)) yield { ...(value === undefined ? {} : { [first]: value }), ...others };
}
test('every facet condition reads only its core’s declared flags', () => {
  for (const id of content) {
    const { core, facets } = contentModule(id);
    const properties = core.shape.schema.properties;
    const choices = flag => [undefined, ...(properties[flag].enum ?? TEXTS)];
    for (const facet of facets.filter(each => each.when)) {
      const read = new Set();
      for (const values of combinations(core.flags, choices)) {
        facet.when(new Proxy(values, {
          get: (target, field) => { if (typeof field === 'string') read.add(field); return target[field]; },
          has: (target, field) => { if (typeof field === 'string') read.add(field); return field in target; }
        }));
      }
      const undeclared = [...read].filter(field => !core.flags.includes(field));
      assert.deepEqual(undeclared, [], `${id}'s ${facet.id} reads ${undeclared.join(', ')}, which its core does not declare as a flag`);
    }
  }
});
