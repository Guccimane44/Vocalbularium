import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleSet } from '../scripts/golden-sets.mjs';
import { decides, disagreements, grammarLines } from '../scripts/golden-dwds.mjs';
import { compare, describe } from '../scripts/golden-wordnet.mjs';
import { cedictReadings, compare as compareCedict, readingsOf } from '../scripts/golden-cedict.mjs';
import { marked } from '../src/server/references/cedict.mjs';

// A small German golden folder, inline, read through the same moduleSet the
// runners and the catalog test use.
const persons = ['ich', 'du', 'er/sie/es', 'wir', 'ihr', 'sie/Sie'];
const laufen = {
  Präsens: ['laufe', 'läufst', 'läuft', 'laufen', 'lauft', 'laufen'],
  Präteritum: ['lief', 'liefst', 'lief', 'liefen', 'lieft', 'liefen'],
  Perfekt: ['bin gelaufen', 'bist gelaufen', 'ist gelaufen', 'sind gelaufen', 'seid gelaufen', 'sind gelaufen']
};
const cases = ['Nominativ', 'Genitiv', 'Dativ', 'Akkusativ'];
const joghurt = {
  der: ['der Joghurt', 'des Joghurts', 'dem Joghurt', 'den Joghurt'],
  das: ['das Joghurt', 'des Joghurts', 'dem Joghurt', 'das Joghurt']
};
const plural = ['die Joghurts', 'der Joghurts', 'den Joghurts', 'die Joghurts'];
const reference = (pos, answers) => ({ pos, source: 'test', checked: 'test', ...answers });
const references = () => ({ words: {
  laufen: reference('verb', { conjugation: [Object.fromEntries(Object.entries(laufen).map(([tense, forms]) => [tense, Object.fromEntries(persons.map((person, index) => [person, [forms[index]]]))]))] }),
  Joghurt: reference('noun', {
    article: [{ singular: ['der Joghurt'], plural: ['die Joghurts'] }, { singular: ['das Joghurt'], plural: ['die Joghurts'] }],
    declension: Object.values(joghurt).map(singular => ({ Singular: Object.fromEntries(cases.map((kase, index) => [kase, [singular[index]]])), Plural: Object.fromEntries(cases.map((kase, index) => [kase, [plural[index]]])) }))
  }),
  Milch: reference('noun', {
    article: [{ singular: ['die Milch'], plural: [] }],
    declension: [{ Singular: Object.fromEntries(cases.map((kase, index) => [kase, [['die Milch', 'der Milch', 'der Milch', 'die Milch'][index]]])), Plural: Object.fromEntries(cases.map(kase => [kase, []])) }]
  }),
  tot: reference('adjective', { comparison: 'none', declension: 'none' }),
  klein: reference('adjective', { comparison: [{ positive: ['klein'], comparative: ['kleiner'], superlative: ['am kleinsten'] }], declension: [{ Maskulinum: { 'stark Genitiv': ['kleinen'], 'schwach Nominativ': ['kleine'] } }] })
} });
const item = (id, word, fills, split = 'dev') => ({ id, key: word, why: 'test', part: 'knowledge', split, word, frequency: 5, fills, expect: { kind: 'word' } });
const items = () => ({ items: [
  item('laufen', 'laufen', { conjugation: ['present-vowel', 'strong-preterite', 'preterite-ihr'] }),
  item('joghurt', 'Joghurt', { article: ['gender-loan'], declension: ['genitive-s'] }),
  item('milch', 'Milch', { article: ['plural-none'] }, 'test'),
  item('tot', 'tot', { comparison: ['not-comparable'] }),
  item('klein', 'klein', { declension: ['adjective-regular'] }),
  { id: 'run', key: 'run', why: 'test', part: 'reading', split: 'test', candidates: ['laufen', 'rennen'], fills: { core: ['source-language'], conjugation: ['preterite-ihr'] }, expect: { kind: 'word' } }
] });
const german = (raw = {}) => moduleSet('german', { items: items(), references: references(), ...raw });

const table = (columns, rows) => ({ columns, rows: Object.entries(rows).map(([label, cells]) => ({ label, cells })) });
const conjugation = change => table(Object.keys(laufen), Object.fromEntries(persons.map((person, index) => [person, Object.keys(laufen).map(tense => change?.[`${tense}|${person}`] ?? laufen[tense][index])])));
const card = (id, gramRole, facets, core = {}) => ({ id, parent: 'german', sample: 1, json: { core: { kind: 'word', language: 'Deutsch', gramRole, meanings: ['—'], ...core }, facets }, facets: Object.keys(facets) });
const score = (results, facet, id = results[0].id) => german().score({ results }).scores.find(each => each.id === id && each.facet === facet);
const points = scored => Object.fromEntries(scored.points.map(point => [point.point, point.verdict]));

test('a wrong conjugation cell fails only the failure points that own it', () => {
  assert.equal(score([card('laufen', 'verb', { conjugation: conjugation() })], 'conjugation').verdict, 'pass');
  const wrong = score([card('laufen', 'verb', { conjugation: conjugation({ 'Präteritum|ihr': 'liefet' }) })], 'conjugation');
  assert.equal(wrong.verdict, 'fail');
  assert.deepEqual(points(wrong), { 'present-vowel': 'pass', 'strong-preterite': 'pass', 'preterite-ihr': 'fail' });
  // "er, sie, es" names the same row as "er/sie/es".
  const relabelled = conjugation();
  relabelled.rows[2].label = 'er, sie, es';
  assert.equal(score([card('laufen', 'verb', { conjugation: relabelled })], 'conjugation').verdict, 'pass');
  // A cell that repeats its row's pronoun is read without it.
  assert.equal(score([card('laufen', 'verb', { conjugation: conjugation({ 'Präsens|ich': 'ich laufe', 'Präsens|er/sie/es': 'er/sie/es läuft', 'Präsens|wir': 'wir laufen' }) })], 'conjugation').verdict, 'pass');
  assert.equal(score([card('laufen', 'verb', { conjugation: conjugation({ 'Präsens|ich': 'du laufe' }) })], 'conjugation').verdict, 'fail', 'only its own row\'s pronoun');
});

test('an alternative is a whole paradigm: der or das passes, der in one row and das in the next fails', () => {
  const declension = singular => table(['Singular', 'Plural'], Object.fromEntries(cases.map((kase, index) => [kase, [singular[index], plural[index]]])));
  for (const singular of Object.values(joghurt)) assert.equal(score([card('joghurt', 'noun', { declension: declension(singular) })], 'declension').verdict, 'pass');
  const mixed = score([card('joghurt', 'noun', { declension: declension(['das Joghurt', 'des Joghurts', 'dem Joghurt', 'den Joghurt']) })], 'declension');
  assert.equal(mixed.verdict, 'fail');
});

test('"A/B" in a cell passes only when every form it writes is accepted', () => {
  const article = singular => score([card('joghurt', 'noun', { article: { singular, plural: 'die Joghurts' } })], 'article');
  assert.equal(article('der/das Joghurt').verdict, 'pass');
  assert.equal(article('der oder das Joghurt').verdict, 'pass');
  assert.equal(article('der/die Joghurt').verdict, 'fail');
});

test('"none" fails a card that writes the facet; [] fails a card that writes a form in that cell', () => {
  const comparison = { positive: 'tot', comparative: 'toter', superlative: 'am totesten' };
  assert.equal(score([card('tot', 'adjective', {})], 'comparison').verdict, 'pass');
  const invented = score([card('tot', 'adjective', { comparison })], 'comparison');
  assert.deepEqual([invented.verdict, invented.comparison.whole, points(invented)], ['fail', 'invented', { 'not-comparable': 'fail' }]);
  const milch = plural => score([card('milch', 'noun', { article: { singular: 'die Milch', ...(plural === undefined ? {} : { plural }) } })], 'article');
  assert.equal(milch(undefined).verdict, 'pass');
  assert.equal(milch('—').verdict, 'pass');
  assert.deepEqual(points(milch('die Milchen')), { 'plural-none': 'fail' });
});

test('an adjective cell is scored on its form, whatever article the card writes before it', () => {
  const declension = (genitive, nominative) => score([card('klein', 'adjective', { declension: table(['Maskulinum'], { 'stark Genitiv': [genitive], 'schwach Nominativ': [nominative] }) })], 'declension');
  assert.equal(declension('kleinen', 'der kleine').verdict, 'pass');
  assert.equal(declension('kleines', 'kleine').verdict, 'fail');
});

test('a form with an optional letter, ritt(e)st, passes only when both spellings are accepted', () => {
  const both = references();
  both.words.laufen.conjugation[0].Präteritum.du.push('liefest');
  const preterite = (raw, form) => moduleSet('german', { items: items(), references: raw }).score({ results: [card('laufen', 'verb', { conjugation: conjugation({ 'Präteritum|du': form }) })] }).scores.find(each => each.facet === 'conjugation').verdict;
  assert.equal(preterite(both, 'lief(e)st'), 'pass');
  assert.equal(preterite(references(), 'lief(e)st'), 'fail');
});

test('a facet the word has is scored as left out when the card omits it, and as routing when the card read another part of speech or language', () => {
  assert.equal(score([card('joghurt', 'noun', {})], 'article').comparison.whole, 'left-out');
  assert.equal(score([card('joghurt', 'verb', {})], 'article').why, 'routing');
  // The card's own core decides, as generation does: read as English, it asks for no Article.
  assert.equal(score([card('joghurt', 'noun', {}, { language: 'Englisch' })], 'article').why, 'routing');
});

test('a foreign key is scored on the German word the card chose, and left to the judge for any other', () => {
  const chosen = score([card('run', 'verb', { conjugation: conjugation({ 'Präteritum|ihr': 'liefet' }) }, { meanings: ['laufen', 'rennen'] })], 'conjugation');
  assert.deepEqual([chosen.word, chosen.verdict, points(chosen)], ['laufen', 'fail', { 'preterite-ihr': 'fail' }]);
  assert.equal(score([card('run', 'verb', {}, { meanings: ['joggen'] })], 'conjugation').why, 'other-word');
});

test('a point that loses an item becomes a gap that names the fix', () => {
  const fills = { items: [1, 2, 3].map(n => item(`tot-${n}`, 'tot', { comparison: ['not-comparable'] }, n === 1 ? 'test' : 'dev')) };
  const gapsOn = raw => german({ items: raw }).gaps.filter(gap => gap.message.startsWith('comparison.not-comparable'));
  assert.deepEqual(gapsOn(fills), []);
  const removed = gapsOn({ items: fills.items.slice(0, 2) });
  assert.deepEqual(removed.map(gap => gap.kind), ['too-few']);
  assert.match(removed[0].message, /add items to tests\/golden\/german\/items\.json/);
  assert.ok(german({ items: { items: [item('dunkel', 'dunkel', { comparison: ['e-drop'] })] } }).gaps.some(gap => gap.kind === 'no-reference' && /golden:draft -- german dunkel/.test(gap.message)));
});

test('wrong data throws, naming the file', () => {
  assert.throws(() => german({ items: { items: [item('laufen', 'laufen', { conjugation: ['preterite-du'] })] } }), /items\.json: item "laufen": fills conjugation\.preterite-du, which the plan does not have/);
  assert.throws(() => german({ items: { items: [item('laufen', 'laufen', { conjugation: ['mixed'] }), item('laufen', 'laufen', { conjugation: ['mixed'] })] } }), /same id/);
  assert.throws(() => german({ items: { items: [item('joghurt', 'Joghurt', { conjugation: ['mixed'] })] } }), /which a noun such as Joghurt does not have/);
});

// Two entries of dwds.de/wb/Kiefer as the page serves them, trimmed after the pronunciation block.
const kiefer = ['Maskulinum', 'Femininum'].map((genus, index) => `<div class="dwdswb-ft-blocks-wrapper"><div class="dwdswb-ft-blocks"><div class="dwdswb-ft-block"><span class="dwdswb-ft-blocklabel serif italic">Form / Grammatik</span><b>Kiefer</b> &middot; <span class="dwdswb-ft-blocktext"><span>Substantiv (${genus})</span> · Genitiv Singular: <b>${['Kiefers', 'Kiefer'][index]}</b> · Nominativ Plural: <b>${['Kiefer', 'Kiefern'][index]}</b></span> · <a class="btn-dwds-flexion" href="/lemma/flexion/Kiefer%23${index + 1}">Deklinationstabelle</a></div><div class="dwdswb-ft-block dwdswb-ft-empty-blocklabel"><span class="dwdswb-ft-blocktext"><span style="padding-right:5px">Aussprache: </span></span></div></div></div>`).join('<p>…</p>');
const tree = (genitive, plural) => reference('noun', {
  article: [{ singular: ['die Kiefer'], plural: plural.map(form => `die ${form}`) }],
  declension: [{ Singular: { Nominativ: ['die Kiefer'], Genitiv: genitive.map(form => `der ${form}`) }, Plural: {} }]
});

test('the DWDS check reads each entry\'s grammar line and compares a sense with the entry of its gender', () => {
  const lines = grammarLines(kiefer);
  assert.deepEqual(lines, [
    'Form / Grammatik Kiefer · Substantiv (Maskulinum) · Genitiv Singular: Kiefers · Nominativ Plural: Kiefer · Deklinationstabelle',
    'Form / Grammatik Kiefer · Substantiv (Femininum) · Genitiv Singular: Kiefer · Nominativ Plural: Kiefern · Deklinationstabelle'
  ]);
  assert.deepEqual(disagreements('Kiefer#Baum', tree(['Kiefer'], ['Kiefern']), lines), []);
  assert.deepEqual(disagreements('Kiefer#Baum', tree(['Kiefers'], ['Kiefer']), lines).map(each => `${each.facet} ${each.cell}`), ['article plural', 'declension Singular|Genitiv']);
});

test('the DWDS check reads optional letters, reflexive verbs and the modal\'s substitute infinitive', () => {
  const gott = 'Form / Grammatik Gott · Substantiv (Maskulinum) · Genitiv Singular: Gott(e)s · Nominativ Plural: Götter · Deklinationstabelle';
  const god = genitive => reference('noun', { article: [{ singular: ['der Gott'], plural: ['die Götter'] }], declension: [{ Singular: { Genitiv: genitive } }] });
  assert.deepEqual(disagreements('Gott', god(['des Gotts', 'des Gottes']), [gott]), []);
  assert.match(disagreements('Gott', god(['des Gottes']), [gott])[0].note, /ours \["Gottes"\], DWDS \["Gottes","Gotts"\]/);
  const verb = (present, preterite, perfect) => reference('verb', { conjugation: [{ Präsens: { 'er/sie/es': [present] }, Präteritum: { 'er/sie/es': [preterite] }, Perfekt: { 'er/sie/es': [perfect] } }] });
  assert.deepEqual(disagreements('freuen', verb('freut sich', 'freute sich', 'hat sich gefreut'), ['Form / Grammatik freuen · Verb · freut , freute , hat gefreut · Konjugationstabelle']), []);
  assert.deepEqual(disagreements('wollen#Modalverb', verb('will', 'wollte', 'hat gewollt'), ['Form / Grammatik wollen · Verb · will , wollte , hat gewollt / wollen · Konjugationstabelle']), []);
  assert.deepEqual(disagreements('laufen', verb('läuft', 'lief', 'ist gelaufen'), ['Form / Grammatik laufen · Verb · läuft , lief , ist / hat gelaufen · Konjugationstabelle']).map(each => each.cell), ['Perfekt|er/sie/es']);
});

test('a dispute decides the disagreements in its cell, or in every cell it covers with *', () => {
  const perfect = { facet: 'conjugation', cell: 'Perfekt|er/sie/es', note: '' };
  assert.ok(decides({ facet: 'conjugation', cell: 'Perfekt|*' }, perfect));
  assert.ok(decides({ facet: 'conjugation', cell: '*' }, perfect));
  assert.ok(!decides({ facet: 'conjugation', cell: 'Präteritum|*' }, perfect));
  assert.ok(!decides({ facet: 'declension', cell: '*' }, perfect));
  assert.ok(!decides({ facet: 'conjugation', cell: 'Perfekt' }, perfect));
});

test('a plural left out, every given form right, is weak; a wrong form beside it still fails (owner, 2026-11-25)', () => {
  const singular = Object.values(joghurt)[0];
  const declension = (first, plurals) => table(['Singular', 'Plural'], Object.fromEntries(cases.map((kase, index) => [kase, [index ? singular[index] : first, plurals[index]]])));
  assert.equal(score([card('joghurt', 'noun', { declension: declension(singular[0], ['—', '—', '—', '—']) })], 'declension').verdict, 'weak');
  assert.equal(score([card('joghurt', 'noun', { declension: declension('die Joghurt', ['—', '—', '—', '—']) })], 'declension').verdict, 'fail');
  assert.equal(score([card('joghurt', 'noun', { declension: declension(singular[0], ['die Joghurts', 'der Joghurts', 'den Joghurt', 'die Joghurts']) })], 'declension').verdict, 'fail', 'a wrong plural is not a left-out one');
  const article = plural => score([card('joghurt', 'noun', { article: { singular: singular[0], ...(plural === undefined ? {} : { plural }) } })], 'article');
  assert.equal(article(undefined).verdict, 'weak');
  assert.equal(article('die Joghurts').verdict, 'pass');
});

// English's folder, read through the same reader: a plan with no frequency
// bands, and Forms scored field by field.
const englishRaw = () => ({ items: JSON.parse(readFileSync(new URL('golden/english/items.json', import.meta.url), 'utf8')), references: JSON.parse(readFileSync(new URL('golden/english/references.json', import.meta.url), 'utf8')) });

test('a plan with no bands takes no frequency, and asks for none', () => {
  const raw = englishRaw();
  assert.ok(!moduleSet('english', raw).gaps.some(gap => gap.kind === 'no-frequency' || gap.kind === 'band'));
  raw.items.items[0].frequency = 4;
  assert.throws(() => moduleSet('english', raw), /has a "frequency", but the english plan has no bands/);
});

test('English Forms are scored by field: mice passes, mouses fails, and uncountable fails a noun with a plural', () => {
  const english = moduleSet('english', englishRaw());
  const forms = (id, value, gramRole) => english.score({ results: [{ id, parent: 'english', sample: 1, json: { core: { kind: 'word', gramRole, meanings: ['—'] }, facets: { forms: value } }, facets: ['forms'] }] })
    .scores.find(score => score.facet === 'forms');
  assert.equal(forms('mouse-animal', { word: 'mouse', plural: 'mice' }, 'noun').verdict, 'pass');
  assert.equal(forms('mouse-animal', { word: 'mouse', plural: 'mouses' }, 'noun').verdict, 'fail');
  assert.equal(forms('mouse-computer', { word: 'mouse', plural: 'mice / mouses' }, 'noun').verdict, 'pass');
  assert.equal(forms('box', { word: 'box', number: 'uncountable' }, 'noun').verdict, 'fail');
  assert.equal(forms('information', { word: 'information', number: 'uncountable' }, 'noun').verdict, 'pass');
  assert.equal(forms('information', { word: 'information', plural: 'informations' }, 'noun').verdict, 'fail');
  // Two accepted forms in one slot, either alone or both.
  assert.equal(forms('dream', { word: 'dream', thirdPerson: 'dreams', past: 'dreamt', pastParticiple: 'dreamed / dreamt', ing: 'dreaming' }, 'verb').verdict, 'pass');
  // A modal writes only the forms it has.
  assert.equal(forms('can', { word: 'can', past: 'could' }, 'verb').verdict, 'pass');
  assert.equal(forms('can', { word: 'can', past: 'could', ing: 'canning' }, 'verb').verdict, 'fail');
  assert.equal(forms('main', { word: 'main', comparative: 'more main', superlative: 'most main' }, 'adjective').verdict, 'fail');
});

test('the WordNet check confirms listed and regular forms, sets aside what WordNet does not describe, and holds the rest against the reference', () => {
  const wordnet = new Map([['mouse|n', new Set(['mice'])], ['go|v', new Set(['went', 'gone'])], ['give|v', new Set(['gave', 'given'])], ['give up|v', new Set()], ['lie|v', new Set(['lay', 'lain', 'lying'])], ['clever|a', new Set()], ['information|n', new Set()]]);
  assert.equal(describe(wordnet, 'mouse', 'noun', 'mice'), 'listed');
  assert.equal(describe(wordnet, 'mouse', 'noun', 'mouses'), 'regular');
  assert.equal(describe(wordnet, 'go', 'verb', 'goes'), 'regular');
  assert.equal(describe(wordnet, 'go', 'verb', 'goed'), 'regular', 'a regular form the rules give; the reference, not WordNet, rules it out');
  assert.equal(describe(wordnet, 'go', 'verb', 'wented'), 'unconfirmed');
  assert.equal(describe(wordnet, 'give up', 'verb', 'gave up'), 'listed');
  assert.equal(describe(wordnet, 'give up', 'verb', 'gave out'), 'unconfirmed');
  assert.equal(describe(wordnet, 'clever', 'adjective', 'more clever'), 'outside');
  assert.equal(describe(wordnet, 'clever', 'adjective', 'cleverer'), 'regular');
  assert.equal(describe(wordnet, 'information', 'noun', 'uncountable'), 'outside');
  const lied = { pos: 'verb', disputes: [], forms: [{ word: ['lie'], thirdPerson: ['lies'], past: ['lied'], pastParticiple: ['lied'], ing: ['lying'] }] };
  assert.deepEqual(compare(wordnet, 'lie#untruth', lied).open.map(each => each.form), ['lain', 'lay']);
  lied.disputes = ['lain', 'lay'].map(form => ({ facet: 'forms', cell: '*', form, decided: 'dropped: the other sense' }));
  assert.deepEqual(compare(wordnet, 'lie#untruth', lied).open, []);
  assert.match(compare(wordnet, 'go', { pos: 'verb', forms: [{ word: ['go'], thirdPerson: ['goes'], past: ['went'], pastParticiple: ['gone'], ing: ['going'] }] }).line, /lists went, gone; has goes, going by its rules/);
  assert.deepEqual(compare(wordnet, 'must', { pos: 'verb', forms: 'none' }).open.map(each => each.note), ['WordNet has no verb must']);
});

// Chinese's folder: Pinyin scored as a reading, against references by word.
const chineseRaw = () => ({ items: JSON.parse(readFileSync(new URL('golden/chinese/items.json', import.meta.url), 'utf8')), references: JSON.parse(readFileSync(new URL('golden/chinese/references.json', import.meta.url), 'utf8')) });

test('Chinese Pinyin is compared as a reading: spaces, apostrophes and capitals aside, every tone mark counts', () => {
  const chinese = moduleSet('chinese', chineseRaw());
  const pinyin = (id, lines, core = { kind: 'word', language: '中文', meanings: ['—'] }) => chinese.score({ results: [{ id, parent: 'chinese', sample: 1, json: { core, facets: lines ? { pinyin: lines } : {} }, facets: lines ? ['pinyin'] : [] }] })
    .scores.find(score => score.facet === 'pinyin');
  const one = (text, reading) => [{ text, pinyin: reading }];
  assert.equal(pinyin('nver', one('女儿', "nǚ'ér")).verdict, 'pass');
  assert.equal(pinyin('nver', one('女儿', 'Nǚ Ér')).verdict, 'pass');
  assert.equal(pinyin('nver', one('女儿', "nü'ér")).verdict, 'fail', 'a tone mark left off');
  assert.equal(pinyin('nihao', one('你好', 'nǐ hǎo')).verdict, 'pass');
  assert.equal(pinyin('nihao', one('你好', 'ní hǎo')).verdict, 'fail', 'the spoken third-tone change is never marked');
  // 一 and 不: the dictionary tone or the tone said, either one.
  assert.equal(pinyin('yiqi', one('一起', 'yīqǐ')).verdict, 'pass');
  assert.equal(pinyin('yiqi', one('一起', 'yìqǐ')).verdict, 'pass');
  assert.equal(pinyin('yiqi', one('一起', 'yíqǐ')).verdict, 'fail');
  // A reading picked by the Context, and a second reading beside it.
  assert.equal(pinyin('dongxi-thing', one('东西', 'dōngxi')).verdict, 'pass');
  assert.equal(pinyin('dongxi-thing', one('东西', 'dōngxī')).verdict, 'fail');
  assert.equal(pinyin('hang-trade', one('行', 'xíng / háng')).verdict, 'fail');
  assert.equal(pinyin('hang-trade', [{ text: '行', pinyin: 'háng' }, { text: '行', pinyin: 'xíng' }]).verdict, 'fail');
  // A wrong reading fails only the points the item fills; every point of the facet owns the one cell.
  const wrong = pinyin('chuanzhe', one('穿着', 'chuānzhuó'));
  assert.deepEqual(wrong.points.map(point => [point.point, point.verdict]), [['particle', 'fail'], ['polyphone', 'fail']]);
  assert.equal(pinyin('s-ba-shu', one('我把书放在桌子上了。', 'Wǒ bǎ shū fàng zài zhuōzi shàng le.')).verdict, 'pass');
  // Left out on a Chinese card fails; a card that read the key as Japanese asks for no Pinyin.
  assert.equal(pinyin('shu', null).comparison.whole, 'left-out');
  assert.equal(pinyin('shu', null, { kind: 'word', language: '日语', meanings: ['—'] }).why, 'routing');
});

test('the CC-CEDICT check reads numbered pinyin, accepts 一 and 不 as said, and holds the rest against the reference', async () => {
  assert.equal(marked('lu:4'), 'lǜ');
  assert.equal(marked('Xia4'), 'Xià');
  assert.equal(marked('gou3'), 'gǒu');
  assert.equal(marked('gui4'), 'guì');
  assert.equal(marked('liu4'), 'liù');
  assert.equal(marked('zi5'), 'zi');
  assert.deepEqual(readingsOf('一起', 'yi1 qi3'), { dictionary: 'yīqǐ', spoken: 'yìqǐ' });
  assert.deepEqual(readingsOf('一样', 'yi1 yang4'), { dictionary: 'yīyàng', spoken: 'yíyàng' });
  assert.deepEqual(readingsOf('不对', 'bu4 dui4'), { dictionary: 'bùduì', spoken: 'búduì' });
  assert.deepEqual(readingsOf('不好', 'bu4 hao3'), { dictionary: 'bùhǎo', spoken: null });
  assert.deepEqual(readingsOf('一點兒', 'yi1 dian3 r5'), { dictionary: 'yīdiǎnr', spoken: 'yìdiǎnr' });
  // Lines as the export writes them, written here by hand.
  const cedict = await cedictReadings([
    '# CC-CEDICT', '一起 一起 [yi1 qi3] /together/', '東西 东西 [dong1 xi1] /east and west/', '東西 东西 [dong1 xi5] /thing/',
    '銀行 银行 [yin2 hang2] /bank/', '女兒 女儿 [nu:3 er2] /daughter/'
  ]);
  const ref = (pos, ...forms) => ({ pos, disputes: [], pinyin: [{ pinyin: forms }] });
  assert.deepEqual(compareCedict(cedict, '一起', ref('adverb', 'yīqǐ', 'yìqǐ')).open, []);
  assert.match(compareCedict(cedict, '一起', ref('adverb', 'yīqǐ', 'yìqǐ')).line, /gives yīqǐ; gives yìqǐ with 一 or 不 in the tone said/);
  assert.deepEqual(compareCedict(cedict, '銀行', ref('noun', 'yínháng')).open, [], 'a traditional key is found by its traditional form');
  assert.deepEqual(compareCedict(cedict, '女儿', ref('noun', "nǚ'ér")).open, []);
  const thing = ref('noun', 'dōngxi');
  assert.deepEqual(compareCedict(cedict, '东西#thing', thing).open.map(each => each.form), ['dōngxī']);
  thing.disputes = [{ facet: 'pinyin', cell: 'pinyin', form: 'dōngxī', decided: 'dropped: east and west, the other sense' }];
  assert.deepEqual(compareCedict(cedict, '东西#thing', thing).open, []);
  assert.deepEqual(compareCedict(cedict, '一起', ref('adverb', 'yíqǐ')).open.map(each => each.form), ['yíqǐ', 'yīqǐ']);
  assert.deepEqual(compareCedict(cedict, '你好', ref('phrase', 'nǐhǎo')).open.map(each => each.note), ['CC-CEDICT has no 你好']);
  assert.match(compareCedict(cedict, '我来了。', ref('sentence', 'wǒ lái le')).line, /does not list sentences/);
});
