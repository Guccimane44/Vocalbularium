// @ts-check
// A German card's forms filled from the Wiktionary table of the entry its core
// names (D385, v0.17.0 step 4). The model's forms stay wherever the table is
// missing or a rule here cannot decide between Wiktionary's alternatives.

const FACETS = /** @type {const} */ (['article', 'declension', 'conjugation', 'comparison']);

/** @typedef {Record<string, unknown[]>} Table  a word's forms in the golden references' shape: per facet, its alternatives */

/** The noun of a form with its article: "die Kekse" → "Kekse". @param {string} form */
const nounOf = form => form.replace(/^(der|die|das|des|dem|den)\s+/, '');

/**
 * One cell's form. With several, a plural cell takes one that differs from the
 * singular: Wiktionary lists "die Keks" before "die Kekse", "die Stelldichein"
 * before "die Stelldicheins", and the golden set's disputes chose the second.
 * A true zero plural (die Lehrer) has only one form, so it is untouched.
 * @param {string[] | undefined} forms @param {string[]} singular
 */
function formOf(forms, singular = []) {
  if (!forms?.length) return '—';
  if (forms.length === 1 || !singular.length) return forms[0];
  const nouns = new Set(singular.map(nounOf));
  return forms.find(form => !nouns.has(nounOf(form))) ?? forms[0];
}

/** Whether a conjugation is the separable one: its Präsens ich has a particle after the verb ("setze über"). @param {any} alternative */
const isSeparable = alternative => /\s/.test(String(alternative?.Präsens?.ich?.[0] ?? '').replace(/\s+(mich|dich|sich|uns|euch)$/, ''));

/**
 * The alternative of a facet's table to fill from, or null when the rules
 * cannot decide. A verb with a separable and an inseparable conjugation takes
 * the one its entry's heading names (Wiktionary splits "übersetzen" into
 * "trennbar" and "untrennbar" entries), else the one the core's "separable"
 * says; with neither, none. Otherwise the first: the first gender, and a verb's
 * first auxiliary (laufen: sein), which is the entry's first sense.
 * @param {string} facet @param {unknown[]} alternatives @param {{ heading?: string, separable?: boolean }} hints
 */
function alternativeOf(facet, alternatives, { heading = '', separable }) {
  if (!alternatives.length) return null;
  if (facet !== 'conjugation') return alternatives[0];
  const kinds = new Set(alternatives.map(isSeparable));
  if (kinds.size < 2) return alternatives[0];
  const wanted = /\buntrennbar\b/.test(heading) ? false : /\btrennbar\b/.test(heading) ? true : separable;
  return wanted === undefined ? null : alternatives.find(each => isSeparable(each) === wanted) ?? null;
}

/**
 * A facet's value from one alternative of the table, in the facet's own shape,
 * or undefined when it has nothing to show (a table with no columns or rows).
 * @param {string} facet @param {any} alternative @returns {unknown}
 */
export function facetFromTable(facet, alternative) {
  if (!alternative || typeof alternative !== 'object') return undefined;
  if (facet === 'article') {
    const singular = alternative.singular ?? [];
    if (!singular.length) return undefined;
    return { singular: singular[0], ...(alternative.plural?.length ? { plural: formOf(alternative.plural, singular) } : {}) };
  }
  if (facet === 'comparison') {
    if (!alternative.positive?.length) return undefined;
    return { positive: formOf(alternative.positive), comparative: formOf(alternative.comparative), superlative: formOf(alternative.superlative) };
  }
  const columns = Object.keys(alternative).filter(column => alternative[column] && typeof alternative[column] === 'object' && Object.keys(alternative[column]).length);
  const labels = [...new Set(columns.flatMap(column => Object.keys(alternative[column])))];
  if (!columns.length || !labels.length) return undefined;
  // A noun's plural cells are told apart from its nominative singular: "Keks", not "Kekses".
  const singular = columns.filter(column => column.startsWith('Singular')).flatMap(column => alternative[column]?.Nominativ ?? []);
  return { columns, rows: labels.map(label => ({ label, cells: columns.map(column => formOf(alternative[column]?.[label], column.startsWith('Plural') ? singular : [])) })) };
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
      if (!asked.includes(facet) || !Array.isArray(table[facet])) continue;
      const alternative = alternativeOf(facet, table[facet], { heading: headings[chosen], separable: typeof separable === 'boolean' ? separable : undefined });
      const value = facetFromTable(facet, alternative);
      if (value === undefined) continue;
      facets[facet] = value;
      filled.push(facet);
    }
  }
  return { reply: { ...reply, core, facets }, filled, entry: chosen >= 0 ? chosen + 1 : 0 };
}
