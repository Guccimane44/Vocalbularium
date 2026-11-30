// @ts-check
// A selection's entries in the German and the English Wiktionary (v0.17.0
// step 3b): etymology, synonyms, antonyms and, for a German word, its
// inflection. Read live through the MediaWiki API. Only the selection and a
// User-Agent naming the repository go out; never the user's sentence. Wikitext
// is CC BY-SA: a card states its facts in its own words and links the page.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { inflectionReader, sections as germanSections } from './inflection.mjs';

const VERSION = String(JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version);
// Wikimedia's User-Agent policy asks for a contact; the repository is it (owner, 2026-11-28).
export const USER_AGENT = `Vocabularium/${VERSION} (https://github.com/Guccimane44/Vocalbularium)`;
const HOSTS = /** @type {const} */ (['de', 'en']);
const SPLIT = '\n\nVOCABULARIUM-SPLIT\n\n';
// The most language sections, and etymology characters per section, taken from one page.
const MAX_SECTIONS = 6;
const MAX_ETYMOLOGY = 1500;
const EN_PARTS = ['Noun', 'Proper noun', 'Verb', 'Adjective', 'Adverb', 'Preposition', 'Pronoun', 'Conjunction', 'Interjection', 'Numeral', 'Particle', 'Determiner', 'Article', 'Phrase', 'Prepositional phrase', 'Idiom', 'Proverb', 'Prefix', 'Suffix'];

/** @typedef {{ senses: string, words: string[] }} Words */
/**
 * @typedef {{
 *   host: 'de' | 'en', language: string, heading: string, partOfSpeech: string,
 *   etymology?: string, synonyms?: Words[], antonyms?: Words[],
 *   inflection?: Record<string, unknown>, decisions?: string[]
 * }} Entry
 */
/** @typedef {{ status: 'found' | 'none' | 'failed', entries: Entry[], sources: { url: string, revision: number }[], lemma?: string, reason?: string }} Result */
/** @typedef {{ fetch?: typeof fetch, timeoutMs?: number, cache?: string, offline?: boolean }} Options */

/**
 * The client for one Wiktionary: requests with the User-Agent and the time
 * limit, kept under `cache` when a test run sets one. `offline` reads the cache
 * only, as the unit tests do with recorded responses.
 * @param {'de' | 'en'} host @param {Options} options
 */
function wiktionaryClient(host, { fetch: fetchImpl = fetch, timeoutMs = Number(process.env.VOCABULARIUM_REFERENCE_TIMEOUT_MS) || 2000, cache = process.env.VOCABULARIUM_REFERENCE_CACHE, offline = false } = {}) {
  const api = `https://${host}.wiktionary.org/w/api.php`;
  /** @param {Record<string, string>} params */
  async function call(params) {
    const body = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
    const file = cache && `${cache}/${host}-${params.action}-${createHash('sha256').update(body.toString()).digest('hex').slice(0, 16)}.json`;
    if (file) {
      try { return JSON.parse(await readFile(file, 'utf8')).response; } catch { if (offline) throw new Error(`no recorded response for ${host} ${params.action} ${params.titles ?? params.title ?? ''}`); }
    }
    const response = await fetchImpl(api, { method: 'POST', body, headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw new Error(`${host}.wiktionary answered ${response.status}`);
    const json = await response.json();
    if (json.error) throw new Error(`${host}.wiktionary: ${json.error.info ?? json.error.code}`);
    if (file) {
      await mkdir(cache, { recursive: true });
      await writeFile(file, JSON.stringify({ host, params, fetched: new Date().toISOString(), response: json }) + '\n');
    }
    return json;
  }
  return {
    /** @param {string} title @returns {Promise<{ title: string, revision: number, text: string } | null>} */
    async page(title) {
      const { query } = await call({ action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', redirects: '1', titles: title });
      // A title Wiktionary cannot have ("#Fernweh") comes back as invalid, with no page.
      const found = query?.pages?.[0];
      return found?.revisions ? { title: found.title, revision: found.revisions[0].revid, text: found.revisions[0].slots.main.content } : null;
    },
    /** @param {string} text @param {string} title @returns {Promise<string>} */
    async expand(text, title) {
      return (await call({ action: 'expandtemplates', prop: 'wikitext', text, title })).expandtemplates.wikitext;
    },
    /** @param {string} title */
    url: title => `https://${host}.wiktionary.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
  };
}

/**
 * Every entry a selection has in both Wiktionaries, looked up in parallel.
 * A page that is missing gives "none"; a request that fails or times out gives
 * "failed", kept apart so a facet can be retried.
 * @param {string} selection @param {Options} [options]
 * @returns {Promise<Record<'de' | 'en', Result>>}
 */
export async function lookUp(selection, options = {}) {
  const [de, en] = await Promise.all(HOSTS.map(host => lookUpOn(host, selection.trim(), options)));
  return { de, en };
}

/** @param {'de' | 'en'} host @param {string} selection @param {Options} options @returns {Promise<Result>} */
async function lookUpOn(host, selection, options) {
  const client = wiktionaryClient(host, options);
  try {
    let page = await client.page(selection);
    // Wiktionary's titles keep their case: a capitalised capture of a lower-case word ("Author") is tried lower-case.
    const lower = selection.charAt(0).toLowerCase() + selection.slice(1);
    if (!page && lower !== selection) page = await client.page(lower);
    // A simplified Chinese page on en.wiktionary often only points at the traditional one.
    const see = page && host === 'en' && /\{\{zh-see\|([^|}]+)/.exec(page.text)?.[1];
    if (page && see) page = await client.page(see) ?? page;
    if (!page) return { status: 'none', entries: [], sources: [] };
    const read = /** @param {{ title: string, revision: number, text: string }} each */ each => host === 'de' ? germanWiktionary(each, client) : englishWiktionary(each, client);
    let entries = await read(page);
    /** @type {string | undefined} */
    let lemma;
    // An inflected form's page ("begann", "writings", "war") points to its lemma: follow it once.
    // On the German Wiktionary that is whenever no German entry has an etymology,
    // keeping the page's own entries in other languages (the English "war").
    const followed = host === 'de' ? !entries.some(entry => entry.language === 'Deutsch' && entry.etymology) : !entries.length;
    const pointer = followed ? lemmaOf(page.text, host) : undefined;
    const lemmaPage = pointer && pointer !== page.title ? await client.page(pointer) : null;
    if (lemmaPage) {
      const own = host === 'de' ? entries.filter(entry => entry.language !== 'Deutsch') : [];
      page = lemmaPage; lemma = lemmaPage.title; entries = [...await read(lemmaPage), ...own];
    }
    const sources = [{ url: client.url(page.title), revision: page.revision }];
    return entries.length ? { status: 'found', entries, sources, ...(lemma ? { lemma } : {}) } : { status: 'none', entries: [], sources };
  } catch (error) {
    return { status: 'failed', entries: [], sources: [], reason: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * The lemma an inflected form's page points to: the German Wiktionary's
 * {{Grundformverweis …|beginnen}}, the English one's {{plural of|en|writing}}
 * or {{infl of|en|run||spast}}, outside German on the English one.
 * @param {string} text @param {'de' | 'en'} host @returns {string | undefined}
 */
function lemmaOf(text, host) {
  if (host === 'de') return /\{\{Grundformverweis[^|}]*\|([^|}#]+)/.exec(text)?.[1]?.trim();
  return /\{\{(?:[a-z ]+ of|infl of|inflection of)\|(?!de\|)[a-z-]+\|([^|}]+)/.exec(text)?.[1]?.trim();
}

/**
 * The German Wiktionary's entries: the German ones with their inflection, then
 * up to six other languages'.
 * @param {{ title: string, revision: number, text: string }} page @param {ReturnType<typeof wiktionaryClient>} client
 * @returns {Promise<Entry[]>}
 */
async function germanWiktionary(page, client) {
  const languages = page.text.split(/\n(?=== [^=])/).filter(section => /^== .*\{\{Sprache\|/.test(section));
  const german = languages.filter(section => /\{\{Sprache\|Deutsch\}\}/.test(section.split('\n')[0]));
  const others = languages.filter(section => !german.includes(section)).slice(0, MAX_SECTIONS);
  /** @type {Entry[]} */
  const entries = [];
  for (const section of [...german, ...others]) {
    const language = /\{\{Sprache\|([^}]+)\}\}/.exec(section)?.[1] ?? '';
    for (const part of section.split(/\n(?==== )/).slice(1)) {
      const heading = part.split('\n')[0].replace(/^=+\s*|\s*=+$/g, '');
      entries.push({
        host: 'de', language, heading: germanHeading(heading), partOfSpeech: /\{\{Wortart\|([^|}]+)/.exec(heading)?.[1] ?? '',
        etymology: block(part, 'Herkunft'), synonyms: wordLists(block(part, 'Synonyme')), antonyms: wordLists(block(part, 'Gegenwörter'))
      });
    }
  }
  await expandEtymologies(entries, page.title, client);
  // Each German section's forms, read as the golden references were drafted.
  const reader = inflectionReader({ page: client.page, expand: client.expand });
  const inflected = germanSections(page.text);
  for (const section of inflected) {
    const heading = germanHeading(section.text.split('\n')[0].replace(/^=+\s*|\s*=+$/g, ''));
    const entry = entries.find(each => each.language === 'Deutsch' && each.heading === heading && !each.inflection);
    if (!entry || !['noun', 'verb', 'adjective'].includes(section.pos)) continue;
    const { entry: forms, decisions } = await reader.inflect(page.title, section, page);
    const { pos, source, checked, disputes, ...facets } = forms;
    entry.inflection = facets;
    if (decisions.length) entry.decisions = decisions;
  }
  return entries.filter(entry => entry.etymology || entry.synonyms?.length || entry.antonyms?.length || Object.keys(entry.inflection ?? {}).length);
}

/**
 * The English Wiktionary's entries for every language but German, up to six:
 * one per part of speech, with the etymology above it.
 * @param {{ title: string, revision: number, text: string }} page @param {ReturnType<typeof wiktionaryClient>} client
 * @returns {Promise<Entry[]>}
 */
async function englishWiktionary(page, client) {
  const languages = page.text.split(/\n(?===[^=])/).filter(section => /^==[^=]/.test(section) && !/^==\s*German\s*==/.test(section)).slice(0, MAX_SECTIONS);
  /** @type {Entry[]} */
  const entries = [];
  for (const section of languages) {
    const language = section.split('\n')[0].replace(/^=+\s*|\s*=+$/g, '');
    let etymology = '';
    /** @type {Entry | null} */
    let entry = null;
    for (const part of section.split(/\n(?====+[^=])/)) {
      const heading = part.split('\n')[0].replace(/^=+\s*|\s*=+$/g, '');
      const body = part.split('\n').slice(1).join('\n');
      if (/^Etymology( \d+)?$/.test(heading)) { etymology = body.trim(); continue; }
      if (EN_PARTS.includes(heading)) {
        entry = { host: 'en', language, heading: `${language}, ${heading}`, partOfSpeech: heading, etymology: etymology || undefined, synonyms: inline(body, 'syn'), antonyms: inline(body, 'ant') };
        entries.push(entry);
        continue;
      }
      if (entry && heading === 'Synonyms') entry.synonyms = [...(entry.synonyms ?? []), ...wordLists(body)];
      if (entry && heading === 'Antonyms') entry.antonyms = [...(entry.antonyms ?? []), ...wordLists(body)];
    }
  }
  await expandEtymologies(entries, page.title, client);
  return entries.filter(entry => entry.etymology || entry.synonyms?.length || entry.antonyms?.length);
}

/** Expands every entry's etymology in one request, references removed first. @param {Entry[]} entries @param {string} title @param {ReturnType<typeof wiktionaryClient>} client */
async function expandEtymologies(entries, title, client) {
  const withText = entries.filter(entry => entry.etymology);
  if (!withText.length) return;
  const texts = withText.map(entry => (entry.etymology ?? '').replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, ''));
  const expanded = (await client.expand(texts.join(SPLIT), title)).split(SPLIT.trim());
  withText.forEach((entry, index) => {
    const text = plain(expanded[index] ?? '').slice(0, MAX_ETYMOLOGY);
    entry.etymology = text || undefined;
  });
}

/** The lines under a German Wiktionary block such as {{Herkunft}}, up to the next block or heading. @param {string} part @param {string} name */
function block(part, name) {
  const match = new RegExp(`\\{\\{${name}\\}\\}\\n([\\s\\S]*?)(?=\\n\\{\\{[^|}]+\\}\\}\\s*\\n|\\n=|$)`).exec(part);
  const text = match?.[1].trim();
  return text || undefined;
}

/**
 * Word lists by sense: ":[2] [[Lage]]" and "* {{l|ru|уны́ние}}" lines, the words
 * a link or a link template names.
 * @param {string | undefined} text @returns {Words[]}
 */
function wordLists(text) {
  if (!text) return [];
  return text.split('\n').map(line => {
    const senses = /^[:*#]+\s*(?:\[([^\]]+)\]|\{\{sense\|([^}]+)\}\})?/.exec(line);
    const words = [
      ...[...line.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)].map(match => match[1]),
      ...[...line.matchAll(/\{\{(?:l|m|syn|ant)\|[^|}]+\|([^}]*)\}\}/g)].flatMap(match => match[1].split('|').filter(each => !each.includes('=')))
    ].map(word => word.trim()).filter(word => word && !/^(Thesaurus|Wikisaurus|w|Datei|File):/i.test(word));
    return { senses: senses?.[1] ?? senses?.[2] ?? '', words: [...new Set(words)] };
  }).filter(list => list.words.length);
}

/** English Wiktionary's {{syn|…}} and {{ant|…}} under a definition. @param {string} body @param {'syn' | 'ant'} name @returns {Words[]} */
function inline(body, name) {
  return [...body.matchAll(new RegExp(`\\{\\{${name}\\|[^|}]+\\|([^}]*)\\}\\}`, 'g'))]
    .map(match => ({ senses: '', words: match[1].split('|').filter(each => each && !each.includes('=')).map(each => each.replace(/^Thesaurus:/, '').trim()) }))
    .filter(list => list.words.length);
}

/** Expanded wiki markup as plain text. @param {string} text */
export function plain(text) {
  return withoutBoxes(text)
    .replace(/<templatestyles[^>]*>(?:<\/templatestyles>)?/g, '')
    .replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '')
    // Categories (whose sort key would show: "Old EnglishBANK"), files, and the
    // arrow links to other Wiktionaries carry no fact.
    .replace(/\[\[(?:Category|Kategorie|File|Datei|Image|Bild):(?:[^[\]]|\[\[[^\]]*\]\])*\]\]/gi, '')
    .replace(/\[\[:?[a-z-]{2,12}:[^\]|]*\|→[^\]]*\]\]/g, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s([^\]]+)\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&(?:lrm|rlm|shy|zwj|zwnj);/g, '')
    .replace(/'''?/g, '')
    .split('\n').map(line => line.replace(/^[:*#]+\s*/, '').trim()).filter(Boolean).join(' ')
    // The German Wiktionary's {{Ü|it|banco}} leaves an arrow to the Italian one: "banco → it".
    .replace(/\s→\s?[a-z]{2,4}\b/g, '')
    .replace(/\s+([,.;:])/g, '$1').replace(/\s+/g, ' ').trim();
}

/** Expanded HTML without the boxes that point to other projects ("Wikipedia has an article on") or draw an etymology tree. @param {string} text */
function withoutBoxes(text) {
  const box = /<div[^>]*class="[^"]*(?:interproject|sister-project|noprint|etytree)/;
  let out = text;
  for (let start = out.search(box); start >= 0; start = out.search(box)) {
    let depth = 0;
    let end = start;
    for (const tag of out.slice(start).matchAll(/<\/?div\b[^>]*>/g)) {
      depth += tag[0].startsWith('</') ? -1 : 1;
      if (!depth) { end = start + /** @type {number} */ (tag.index) + tag[0].length; break; }
    }
    if (end === start) break;
    out = out.slice(0, start) + out.slice(end);
  }
  return out;
}

/** A German Wiktionary heading as words: "Substantiv, f, Bänke". @param {string} heading */
function germanHeading(heading) {
  return plain(heading.replace(/\{\{Wortart\|([^|}]+)[^}]*\}\}/g, '$1').replace(/\{\{([a-zA-Z]{1,8}\.?)\}\}/g, '$1'));
}
