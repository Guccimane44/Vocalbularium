// @ts-check
// A German card's forms filled from the Wiktionary table of the entry its core
// names (D385, v0.17.0 step 4). The model's forms stay wherever the table is
// missing or a rule here cannot decide between Wiktionary's alternatives.

const FACETS = /** @type {const} */ (['article', 'declension', 'conjugation', 'comparison']);

/** @typedef {Record<string, unknown[] | string>} Table  a word's forms in the golden references' shape: per facet, its alternatives, or "none" */

/** The noun of a form with its article: "die Kekse" → "Kekse". @param {string} form */
const nounOf = form => form.replace(/^(der|die|das|des|dem|den)\s+/, '');

/** Wiktionary's mark for a form that does not exist. @param {unknown} form */
const isDash = form => typeof form === 'string' && /^(am\s+)?[—–-]$/.test(form.trim());

/**
 * One cell's form. With several, the model's own form for the cell when it is
 * one of them. Otherwise a plural cell takes one that differs from the
 * singular: Wiktionary lists "die Keks" before "die Kekse", "die Stelldichein"
 * before "die Stelldicheins", and the golden set's disputes chose the second.
 * A true zero plural (die Lehrer) has only one form, so it is untouched.
 * @param {string[] | undefined} forms @param {string[]} singular @param {unknown} [own] the model's form for this cell
 */
function formOf(forms, singular = [], own) {
  if (!forms?.length) return '—';
  if (forms.length === 1) return forms[0];
  if (typeof own === 'string' && forms.includes(own.trim())) return own.trim();
  if (!singular.length) return forms[0];
  const nouns = new Set(singular.map(nounOf));
  return forms.find(form => !nouns.has(nounOf(form))) ?? forms[0];
}

/** Every form a facet's value holds, for counting how far two values agree. @param {unknown} value @returns {string[]} */
const formsIn = value => typeof value === 'string' ? [value.trim()] : Array.isArray(value) ? value.flatMap(formsIn) : value && typeof value === 'object' ? Object.values(value).flatMap(formsIn) : [];

/** The model's form for one cell of a table-shaped facet. @param {any} own @param {string} column @param {string} label */
const ownCell = (own, column, label) => own?.rows?.find((/** @type {any} */ row) => row.label === label)?.cells?.[own.columns?.indexOf(column) ?? -1];

/** Whether a conjugation is reflexive: its Präsens ich ends in "mich". @param {unknown} forms */
const isReflexive = forms => formsIn(forms).some(form => /\s(mich|mir)$/.test(form));

/** Whether a conjugation is the separable one: its Präsens ich has a particle after the verb ("setze über"). @param {any} alternative */
const isSeparable = alternative => /\s/.test(String(alternative?.Präsens?.ich?.[0] ?? '').replace(/\s+(mich|dich|sich|uns|euch)$/, ''));

/**
 * The alternative of a facet's table to fill from, or null when the rules
 * cannot decide. A verb with a separable and an inseparable conjugation takes
 * the one its entry's heading names (Wiktionary splits "übersetzen" into
 * "trennbar" and "untrennbar" entries), else the one the core's "separable"
 * says; with neither, none. Otherwise the first: the first gender, and a verb's
 * first auxiliary (laufen: sein), which is the entry's first sense.
 * With several left, the one the model's forms agree with most.
 * @param {string} facet @param {unknown[]} alternatives @param {{ heading?: string, separable?: boolean }} hints @param {unknown} own the model's value
 */
function alternativeOf(facet, alternatives, { heading = '', separable }, own) {
  if (!alternatives.length) return null;
  let candidates = alternatives;
  if (facet === 'conjugation' && new Set(alternatives.map(isSeparable)).size > 1) {
    const wanted = /\buntrennbar\b/.test(heading) ? false : /\btrennbar\b/.test(heading) ? true : separable;
    if (wanted === undefined) return null;
    candidates = alternatives.filter(each => isSeparable(each) === wanted);
    if (!candidates.length) return null;
  }
  // Several genders or conjugations (Chaiselongue, verbleichen): the one the model's forms agree with most, else the first.
  const mine = new Set(formsIn(own));
  const agreement = (/** @type {unknown} */ each) => formsIn(facetFromTable(facet, each, own)).filter(form => mine.has(form)).length;
  return candidates.reduce((best, each) => agreement(each) > agreement(best) ? each : best);
}

/**
 * A facet's value from one alternative of the table, in the facet's own shape,
 * or undefined when it has nothing to show (a table with no columns or rows),
 * or null when the word has no such forms (a comparison of "–").
 * @param {string} facet @param {any} alternative @param {any} [own] the model's value, which picks among a cell's forms
 * @returns {unknown}
 */
export function facetFromTable(facet, alternative, own) {
  if (!alternative || typeof alternative !== 'object') return undefined;
  if (facet === 'article') {
    const singular = alternative.singular ?? [];
    if (!singular.length) return undefined;
    return { singular: formOf(singular, [], own?.singular), ...(alternative.plural?.length ? { plural: formOf(alternative.plural, singular, own?.plural) } : {}) };
  }
  if (facet === 'comparison') {
    if (!alternative.positive?.length) return undefined;
    if ([alternative.comparative, alternative.superlative].some(forms => !forms?.length || forms.every(isDash))) return null;
    return { positive: formOf(alternative.positive, [], own?.positive), comparative: formOf(alternative.comparative, [], own?.comparative), superlative: formOf(alternative.superlative, [], own?.superlative) };
  }
  const columns = Object.keys(alternative).filter(column => alternative[column] && typeof alternative[column] === 'object' && Object.keys(alternative[column]).length);
  const labels = [...new Set(columns.flatMap(column => Object.keys(alternative[column])))];
  if (!columns.length || !labels.length) return undefined;
  // A noun's plural cells are told apart from its nominative singular: "Keks", not "Kekses".
  const singular = columns.filter(column => column.startsWith('Singular')).flatMap(column => alternative[column]?.Nominativ ?? []);
  return { columns, rows: labels.map(label => ({ label, cells: columns.map(column => formOf(alternative[column]?.[label], column.startsWith('Plural') ? singular : [], ownCell(own, column, label))) })) };
}

/**
 * Replaces a reply's German forms by the table of the entry its core names.
 * Returns the reply without the core's "entry" and "separable", and which
 * facets came from the table, for the generation record.
 * @param {any} reply the provider's JSON, as it answered
 * @param {{ tables: (Table | null)[], headings: string[] }} references in the request's entry order
 * @param {readonly string[]} asked the facets the request asked for
 */
export function withForms(reply, { tables, headings }, asked) {
  // A facet's own Retry answers without a core: nothing to read the entry from.
  if (!reply?.core) return { reply, filled: /** @type {string[]} */ ([]), entry: 0 };
  const { entry, separable, ...core } = reply.core;
  const chosen = Number.isInteger(entry) && entry > 0 ? entry - 1 : -1;
  const table = chosen >= 0 ? tables[chosen] : null;
  /** @type {string[]} */
  const filled = [];
  const facets = { ...(reply?.facets ?? {}) };
  if (table && core.language === 'Deutsch') {
    for (const facet of FACETS) {
      // A facet the model left out says the word has none (lila declines not, tot has no degrees): the table never adds it.
      if (!asked.includes(facet) || facets[facet] == null) continue;
      const own = facets[facet];
      // Wiktionary's "none" takes a facet away (haushoch, ocker).
      if (table[facet] === 'none') { delete facets[facet]; filled.push(facet); continue; }
      if (!Array.isArray(table[facet])) continue;
      const alternative = alternativeOf(facet, table[facet], { heading: headings[chosen], separable: typeof separable === 'boolean' ? separable : undefined }, own);
      const value = facetFromTable(facet, alternative, own);
      if (value === undefined) continue;
      // A reflexive verb whose Flexion page conjugates it bare (sich schnäuzen): the model's reflexive forms stay.
      if (facet === 'conjugation' && isReflexive(own) && !isReflexive(value)) continue;
      if (value === null) delete facets[facet];
      else facets[facet] = value;
      filled.push(facet);
    }
  }
  return { reply: { ...reply, core, facets }, filled, entry: chosen >= 0 ? chosen + 1 : 0 };
}

/**
 * One cell across a table's alternatives: its form when every alternative
 * agrees on one, else "mehrere Formen". Two forms are never both shown:
 * Wiktionary names a colloquial or dated one beside the standard (die
 * Mädchens, verbleichte), and a model shown both writes either (step 5).
 * @param {unknown[]} cells
 */
function single(cells) {
  const forms = [...new Set(cells.flatMap(cell => Array.isArray(cell) ? cell : []).filter(form => typeof form === 'string' && form && !isDash(form)))];
  return forms.length === 1 ? forms[0] : forms.length ? 'mehrere Formen' : '';
}

/**
 * An entry's principal forms, from its table, as one line the model reads
 * before writing a grammar tip about them (step 5: most false tips were about
 * a plural, an umlaut, a genitive or a Perfekt the table has right). Several
 * genders or conjugations are merged cell by cell; null when the table has none.
 * @param {Record<string, unknown> | null | undefined} table @returns {string | null}
 */
export function principalForms(table) {
  if (!table) return null;
  /** @type {string[]} */
  const lines = [];
  const declensions = Array.isArray(table.declension) ? /** @type {any[]} */ (table.declension).filter(each => each?.Singular) : [];
  if (declensions.length) {
    const cell = (/** @type {string} */ number, /** @type {string} */ kase) => single(declensions.map(each => each[number]?.[kase]));
    const singular = [cell('Singular', 'Nominativ'), cell('Singular', 'Genitiv')].filter(Boolean).join(', ');
    const plural = [cell('Plural', 'Nominativ'), cell('Plural', 'Dativ')].filter(Boolean).join(', ');
    lines.push(plural ? `${singular}; Plural: ${plural}` : `${singular}; kein Plural`);
  }
  const conjugations = Array.isArray(table.conjugation) ? /** @type {any[]} */ (table.conjugation) : [];
  if (conjugations.length) {
    const cell = (/** @type {string} */ tense, /** @type {string} */ person) => single(conjugations.map(each => each?.[tense]?.[person]));
    const present = ['ich', 'du', 'er/sie/es'].map(person => { const form = cell('Präsens', person); return form && `${person} ${form}`; }).filter(Boolean).join(', ');
    const past = cell('Präteritum', 'ich'), perfect = cell('Perfekt', 'er/sie/es');
    lines.push([present, past && `Präteritum: ich ${past}`, perfect && `Perfekt: er/sie/es ${perfect}`].filter(Boolean).join('; '));
  }
  const comparisons = Array.isArray(table.comparison) ? /** @type {any[]} */ (table.comparison) : [];
  if (table.comparison === 'none' || comparisons.some(each => facetFromTable('comparison', each) === null)) lines.push('keine Steigerung');
  else if (comparisons.length) lines.push(`Steigerung: ${['positive', 'comparative', 'superlative'].map(degree => single(comparisons.map(each => each?.[degree]))).join(', ')}`);
  if (table.declension === 'none') lines.push('undekliniert');
  return lines.length ? lines.join(' | ') : null;
}
