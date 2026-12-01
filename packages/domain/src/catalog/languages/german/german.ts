import type { CoreValue } from '../../define.js';

// Whether the selection is German: the core names its language Deutsch. The
// grammar facets describe the selection, so they apply only then.
export const isGermanSelection = (core: CoreValue): boolean => String(core.language ?? '').trim().toLowerCase() === 'deutsch';
// Whether the core reads the selection as a German word of this part of speech.
export const isGermanRole = (core: CoreValue, ...roles: string[]): boolean =>
  isGermanSelection(core) && roles.includes(String(core.gramRole ?? '').toLowerCase());

// The ways an entry may write a language a card names among its origins (D385):
// in German or English, abbreviated, or with its stage prefix (Urgermanisch as
// germanisch or Proto-Germanic, Altfranzösisch as Old French).
const LANGUAGE_NAMES: Readonly<Record<string, readonly string[]>> = {
  althochdeutsch: ['ahd', 'old high german'], mittelhochdeutsch: ['mhd', 'middle high german'], mittelniederdeutsch: ['mnd', 'middle low german'],
  altenglisch: ['old english'], mittelenglisch: ['middle english'], germanisch: ['proto-germanic', 'urgermanisch', 'gemeingermanisch'],
  indogermanisch: ['proto-indo-european', 'indoeuropäisch'], lateinisch: ['latin', 'lat'], latein: ['latin', 'lat'], griechisch: ['greek', 'altgriechisch'],
  französisch: ['french', 'altfranzösisch'], englisch: ['english'], italienisch: ['italian'], spanisch: ['spanish'], niederländisch: ['dutch', 'niederlande'],
  arabisch: ['arabic'], türkisch: ['turkish'], japanisch: ['japanese'], chinesisch: ['chinese'], russisch: ['russian'], gotisch: ['gothic'],
  nordisch: ['norse'], westgermanisch: ['west germanic'], normannisch: ['norman'], anglonormannisch: ['anglo-norman']
};
const PREFIXES: readonly (readonly [string, string])[] = [['urwest', 'proto-west '], ['urindo', 'proto-indo'], ['ur', 'proto-'], ['alt', 'old '], ['mittel', 'middle '], ['früh', 'early '], ['spät', 'late ']];
export function namesOfLanguage(origin: string): string[] {
  const name = origin.trim().toLowerCase();
  const [prefix, english] = PREFIXES.find(([each]) => name.startsWith(each) && name.length > each.length + 3) ?? ['', ''];
  const base = prefix ? name.slice(prefix.length) : name;
  // The bare base only for a reconstructed stage (urgermanisch is germanisch); "hochdeutsch" from
  // Althochdeutsch would match Mittelhochdeutsch.
  const bare = prefix.startsWith('ur') ? [base, base.replace(/isch$/, ''), ...(LANGUAGE_NAMES[base] ?? [])] : [];
  return [name, ...(LANGUAGE_NAMES[name] ?? []), ...bare, ...(english ? (LANGUAGE_NAMES[base] ?? []).map(each => english + each) : [])];
}
// A listed word as compared: no parenthetical, register note, stress mark or case,
// and an ellipsis as three dots ("von … an" for a list's "von ... an").
const comparableWord = (word: string): string => word.normalize('NFD').replace(/\p{M}/gu, '').replace(/…/g, '...').replace(/\([^)]*\)/g, '')
  .replace(/^\s*sich\s+/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
// Whether a word is in a list, or an inflected form of one in it (schlechter for
// a list's schlecht, as a card on "besser" writes it): it starts with the listed
// word and adds at most four letters.
export function inList(word: string, list: readonly string[]): boolean {
  const own = comparableWord(word);
  return list.some(each => { const listed = comparableWord(each); return own === listed || (listed.length >= 3 && own.startsWith(listed) && own.length - listed.length <= 4); });
}
