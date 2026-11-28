// @ts-check
// German inflection from the German Wiktionary: the Übersicht templates on a
// word's page and the tables on its Flexion page, expanded by Wiktionary itself
// (action=expandtemplates), so no local engine produces a form. Shared by the
// golden references (scripts/golden-draft.mjs) and the live lookup (v0.17.0
// step 3b). Where Wiktionary needs a decision (several genders, uncommon forms,
// both auxiliaries), it is named in `decisions`, never decided here.

const POS = /** @type {const} */ ({ Substantiv: 'noun', Verb: 'verb', Adjektiv: 'adjective', Präposition: 'preposition' });
const CASES = ['Nominativ', 'Genitiv', 'Dativ', 'Akkusativ'];
const PERSONS = /** @type {const} */ ({ '1. Person Singular': 'ich', '2. Person Singular': 'du', '3. Person Singular': 'er/sie/es', '1. Person Plural': 'wir', '2. Person Plural': 'ihr', '3. Person Plural': 'sie/Sie' });
const TENSES = ['Präsens', 'Präteritum', 'Perfekt'];
const DECLENSIONS = /** @type {const} */ ({ 'Starke Deklination': 'stark', 'Schwache Deklination': 'schwach', 'Gemischte Deklination': 'gemischt' });
const GENDERS = ['Maskulinum', 'Femininum', 'Neutrum', 'Plural'];

/** @typedef {Record<string, Record<string, string[]>> | Record<string, string[]>} Alternative */
/** @typedef {{ pos: string, source: { page: string, revision: number, calls: string[] }, checked: null, disputes: [], [facet: string]: unknown }} Draft */
/** @typedef {(title: string) => Promise<{ title: string, revision: number, text: string } | null>} PageReader */
/** @typedef {(call: string, title: string) => Promise<string>} Expander */

/** The whole template call starting at `start`, braces balanced. @param {string} text @param {number} start */
function callAt(text, start) {
  let depth = 0;
  for (let index = start; index < text.length - 1; index++) {
    if (text.startsWith('{{', index)) { depth++; index++; }
    else if (text.startsWith('}}', index)) { depth--; index++; if (!depth) return text.slice(start, index + 1); }
  }
  throw new Error(`An unclosed template at ${text.slice(start, start + 40)}`);
}
/** @param {string} text @param {string} name */
const callsOf = (text, name) => [...text.matchAll(new RegExp(`\\{\\{${name}\\s*[|\\n}]`, 'g'))].map(match => callAt(text, /** @type {number} */ (match.index)));
/** A template call's named parameters. @param {string} call */
function paramsOf(call) {
  /** @type {Record<string, string>} */
  const params = {};
  for (const line of call.slice(2, -2).split(/\n\|/).slice(1)) {
    const at = line.indexOf('=');
    if (at > 0) params[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return params;
}

/** A cell's forms, markup removed, and apart those Wiktionary sets in italics as uncommon (veraltet, selten). @param {string} raw */
function clean(raw) {
  const text = raw.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'''/g, '').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)).replace('\u00a0', ' '));
  const lines = text.split('\n').map(line => ({ italic: /''[^']/.test(line), form: line.replace(/''/g, '').replace(/,\s*$/, '').replace(/\s+/g, ' ').trim() })).filter(line => line.form);
  return { uncommon: lines.filter(line => line.italic).map(line => line.form), forms: lines.filter(line => !line.italic).map(line => line.form) };
}

/**
 * Every wikitable in expanded wikitext, as rows of cells.
 * @param {string} text @returns {{ header: boolean, raw: string }[][][]}
 */
function tables(text) {
  /** @type {{ header: boolean, raw: string }[][][]} */
  const found = [];
  /** @type {{ header: boolean, raw: string }[][] | null} */
  let table = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('{|')) { table = [[]]; continue; }
    if (!table) continue;
    if (line.startsWith('|}')) { found.push(table.filter(row => row.length)); table = null; continue; }
    if (line.startsWith('|-')) { table.push([]); continue; }
    const header = line.startsWith('!');
    if (!header && !line.startsWith('|')) continue;
    for (const part of line.slice(1).split(header ? /!!|\|\|/ : /\|\|/)) {
      // "attributes | content", where the bar is outside any link.
      const bar = part.replace(/\[\[[^\]]*\]\]/g, link => '_'.repeat(link.length)).indexOf('|');
      table[table.length - 1].push({ header, raw: bar >= 0 && /=/.test(part.slice(0, bar)) ? part.slice(bar + 1) : part });
    }
  }
  return found;
}

/**
 * The German sections of a page with a part of speech the closed facets
 * describe, each with its text.
 * @param {string} text
 */
export function sections(text) {
  const german = text.split(/\n(?=== [^=])/).filter(section => /^== .*\{\{Sprache\|Deutsch\}\}/.test(section)).join('\n');
  return german.split(/\n(?==== )/).map(section => ({ kind: /^=== \{\{Wortart\|([^|}]+)\|Deutsch\}\}/.exec(section)?.[1] ?? '', text: section }))
    .filter(section => section.kind in POS).map(section => ({ ...section, pos: POS[/** @type {keyof typeof POS} */ (section.kind)] }));
}


/**
 * The readers for one source of pages and expansions: a script's own fetch,
 * the live lookup's, or recorded pages in a test.
 * @param {{ page: PageReader, expand: Expander }} source
 */
export function inflectionReader({ page, expand }) {
  /**
   * A word's draft from Wiktionary today, or null with the reason in `decisions`.
   * "Bank#Sitz" picks the noun section whose text names "Sitz".
   * @param {string} word @returns {Promise<{ entry: Draft | null, decisions: string[] }>}
   */
  async function draft(word) {
    const [lemma, sense] = word.split('#');
    const decisions = /** @type {string[]} */ ([]);
    const main = await page(lemma);
    if (!main) return { entry: null, decisions: [`${word}: de.wiktionary has no page ${lemma}; enter it by hand.`] };
    const found = sections(main.text).filter(section => !sense || section.text.toLowerCase().includes(sense.toLowerCase()));
    const kinds = [...new Set(found.map(section => section.pos))];
    if (!found.length) return { entry: null, decisions: [`${word}: no German noun, verb, adjective or preposition section${sense ? ` names "${sense}"` : ''}; enter it by hand.`] };
    if (kinds.length > 1 || found.length > 1) {
      return { entry: null, decisions: [`${word}: ${found.length} sections (${found.map(section => section.text.split('\n')[0].replace(/^=+\s*|\s*=+$/g, '')).join('; ')}); name one by its sense, such as ${lemma}#<a word of its meaning>.`] };
    }
    const inflected = await inflect(word, found[0], main);
    return { entry: inflected.entry, decisions: [...decisions, ...inflected.decisions] };
  }

  /**
   * One German section's forms, in the golden references' shape.
   * @param {string} word @param {{ pos: string, text: string }} section @param {{ title: string, revision: number }} main
   * @returns {Promise<{ entry: Draft, decisions: string[] }>}
   */
  async function inflect(word, { pos, text }, main) {
    const decisions = /** @type {string[]} */ ([]);
    /** @type {Draft} */
    const entry = { pos, source: { page: main.title, revision: main.revision, calls: [] }, checked: null, disputes: [] };
    if (pos === 'noun') Object.assign(entry, await noun(word, text, entry, decisions));
    if (pos === 'verb') Object.assign(entry, await verb(word, entry, decisions));
    if (pos === 'adjective') Object.assign(entry, await adjective(word, text, entry, decisions));
    if (pos === 'preposition') decisions.push(`${word}: Wiktionary has no case table; enter its "case" by hand from DWDS.`);
    return { entry, decisions };
  }

  /** @param {string} word @param {string} text @param {Draft} entry @param {string[]} decisions */
  async function noun(word, text, entry, decisions) {
    const [call] = callsOf(text, 'Deutsch Substantiv Übersicht');
    if (!call) { decisions.push(`${word}: no Deutsch Substantiv Übersicht; enter it by hand.`); return {}; }
    entry.source.calls.push(call);
    const [rows] = tables(await expand(call, entry.source.page));
    const columns = rows[0].filter(cell => cell.header).slice(1).map(cell => clean(cell.raw).forms[0] ?? '');
    /** @param {string} column @param {string} kase */
    const forms = (column, kase) => {
      const row = rows.find(each => clean(each[0].raw).forms[0] === kase) ?? [];
      const cell = row.slice(1)[columns.indexOf(column)];
      const { uncommon, forms: written } = clean(cell?.raw ?? '');
      if (uncommon.length) decisions.push(`${word}: ${column} ${kase} has a form Wiktionary calls uncommon (${uncommon.join(', ')}); left out.`);
      return written.filter(form => form !== '—');
    };
    const singulars = columns.filter(column => column.startsWith('Singular'));
    const plurals = columns.filter(column => column.startsWith('Plural'));
    if (singulars.length > 1) decisions.push(`${word}: ${singulars.length} genders (${paramsOf(call)['Genus 1'] ? [1, 2, 3, 4].map(n => paramsOf(call)[`Genus ${n}`]).filter(Boolean).join(', ') : singulars.join(', ')}); drafted as alternatives, keep only those DWDS gives as standard.`);
    if (plurals.length > 1) decisions.push(`${word}: ${plurals.length} plurals, drafted as variants in each plural cell; drop any DWDS marks as not standard.`);
    const plural = /** @param {string} kase */ kase => [...new Set(plurals.flatMap(column => forms(column, kase)))];
    return {
      article: singulars.map(column => ({ singular: forms(column, 'Nominativ'), plural: plural('Nominativ') })),
      declension: singulars.map(column => ({
        Singular: Object.fromEntries(CASES.map(kase => [kase, forms(column, kase)])),
        Plural: Object.fromEntries(CASES.map(kase => [kase, plural(kase)]))
      }))
    };
  }

  /** @param {string} word @param {Draft} entry @param {string[]} decisions */
  async function verb(word, entry, decisions) {
    const flexion = await page(`Flexion:${word.split('#')[0]}`);
    if (!flexion) { decisions.push(`${word}: no Flexion page; enter its conjugation by hand.`); return {}; }
    const calls = callsOf(flexion.text, 'Deutsch Verb [^|}\\n]*');
    if (calls.length > 1) decisions.push(`${word}: ${calls.length} conjugations (${calls.map(call => /Hilfsverb=(\w+)/.exec(call)?.[1] ?? '?').join(', ')}); keep a second only where DWDS gives both auxiliaries as standard for the plain sense.`);
    const alternatives = [];
    for (const call of calls) {
      entry.source.calls.push(call);
      const expanded = await expand(call, flexion.title);
      /** @type {Record<string, Record<string, string[]>>} */
      const table = {};
      let tense = '';
      for (const row of tables(expanded).flat()) {
        const first = clean(row[0]?.raw ?? '').forms[0] ?? '';
        if (row.length === 1 && /^[A-ZÄÖÜ]/.test(first)) { tense = first; continue; }
        const person = PERSONS[/** @type {keyof typeof PERSONS} */ (first)];
        if (!person || !TENSES.includes(tense) || table[tense]?.[person]) continue;
        const { uncommon, forms } = clean(row[1].raw);
        if (uncommon.length) decisions.push(`${word}: ${tense} ${person} has a form Wiktionary calls uncommon (${uncommon.join(', ')}); left out.`);
        (table[tense] ??= {})[person] = forms.map(form => form.replace(/^(ich|du|er\/sie\/es|wir|ihr|sie)\s+/, ''));
      }
      if (TENSES.some(each => Object.keys(table[each] ?? {}).length !== 6)) decisions.push(`${word}: ${call} did not yield all six persons in ${TENSES.join(', ')}; check the draft.`);
      alternatives.push(table);
    }
    return alternatives.length ? { conjugation: alternatives } : {};
  }

  /** @param {string} word @param {string} text @param {Draft} entry @param {string[]} decisions */
  async function adjective(word, text, entry, decisions) {
    /** @type {Record<string, unknown>} */
    const answers = {};
    const [call] = callsOf(text, 'Deutsch Adjektiv Übersicht');
    if (call) {
      entry.source.calls.push(call);
      const params = paramsOf(call);
      const starred = Object.keys(params).filter(name => name.endsWith('*'));
      if (starred.length) decisions.push(`${word}: Wiktionary also gives ${starred.map(name => `${name.slice(0, -1)} ${params[name]}`).join(', ')}; left out, add any DWDS gives as standard.`);
      if (/\{\{Anmerkung/.test(text)) decisions.push(`${word}: its page has an Anmerkung; read it before keeping the comparison.`);
      const none = [params.Komparativ, params.Superlativ].some(form => !form || form === '—');
      answers.comparison = none ? 'none' : [{ positive: [params.Positiv], comparative: [params.Komparativ], superlative: [`am ${params.Superlativ}`] }];
    } else decisions.push(`${word}: no Deutsch Adjektiv Übersicht; enter its comparison by hand.`);
    const flexion = await page(`Flexion:${word.split('#')[0]}`);
    if (!flexion) { decisions.push(`${word}: no Flexion page; if it does not decline (lila, prima) write "declension": "none".`); return answers; }
    const [declension] = callsOf(flexion.text, 'Deklinationsseite Adjektiv');
    entry.source.calls.push(declension);
    /** @type {Record<string, Record<string, string[]>>} */
    const table = Object.fromEntries(GENDERS.map(gender => [gender, {}]));
    // The first table is the Positiv's; the Komparativ's and Superlativ's follow.
    let kind = '';
    for (const row of tables(await expand(declension, flexion.title))[0]) {
      const first = clean(row[0].raw).forms[0] ?? '';
      if (first in DECLENSIONS) kind = DECLENSIONS[/** @type {keyof typeof DECLENSIONS} */ (first)];
      if (!kind || !CASES.includes(first)) continue;
      // Each gender has an article column, then its form.
      const forms = row.slice(1).filter((_, index) => index % 2 === 1).map(cell => clean(cell.raw).forms);
      GENDERS.forEach((gender, index) => { table[gender][`${kind} ${first}`] = forms[index] ?? []; });
    }
    if (Object.keys(table.Plural).length !== 12) decisions.push(`${word}: ${declension} did not yield 12 rows; check the draft.`);
    answers.declension = [table];
    return answers;
  }

  return { draft, inflect };
}
