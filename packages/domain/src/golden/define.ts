import type { ContentModuleDefinition } from '../catalog/define.js';

// A module's golden plan (v0.17.0 step 1): for the core and each facet, how it
// is scored and the ways it can fail. Its `facets` record is mapped over the
// module's own facet IDs, so a facet added to module.ts without its failure
// points fails the typecheck in `npm run check`.

export type Band = 'common' | 'middle' | 'rare';

type Point = Readonly<{
  // Short and stable; items name it in `fills`.
  id: string;
  what: string;
  // The right answer is to leave the facet, or a part of it, out.
  abstain?: true;
  // A band with no honest words for this point, and why; coverage does not ask for it.
  noWordsIn?: Readonly<Partial<Record<Band, string>>>;
}>;
type NonEmpty<T> = readonly [T, ...T[]];

// The cells a closed facet's value and its references are compared in: a
// table's `column|row`, an object's fields, the sorted values of one field
// across a list (Case's governed cases), or one field of a list read as a
// reading (Chinese Pinyin): its lines in order, compared without spaces,
// apostrophes, punctuation or capitals, so only the syllables and their tones count.
export type CellShape = Readonly<{ kind: 'table' } | { kind: 'fields' } | { kind: 'set'; of: string } | { kind: 'reading'; of: string }>;

export type GoldenFacet = Readonly<{
  // Every point needs an item in each band it has words in.
  perBand?: true;
}> & (
  | Readonly<{ scoring: 'judge'; points: NonEmpty<Point> }>
  // Globs over cell names ("Präteritum|ihr", "Perfekt|*"): a wrong cell fails
  // only the points whose globs match it.
  | Readonly<{ scoring: 'reference'; shape: CellShape; points: NonEmpty<Point & Readonly<{ cells: NonEmpty<string> }>> }>
);

// `Retired` names the module's retired facets (`retired: true` in their
// facet.ts), which no card writes any more, so they have no failure points.
export type GoldenPlan<M extends ContentModuleDefinition = ContentModuleDefinition, Retired extends string = string> = Readonly<{
  module: M['id'];
  // The core's name for the module's own language, such as Deutsch: the
  // language of every reference word.
  language: string;
  retired?: readonly Retired[];
  facets: Readonly<{ core: GoldenFacet } & { [F in M['facets'][number] as F['id'] extends Retired ? never : F['id']]: GoldenFacet }>;
}> & Frequency;

// How a knowledge item's frequency class gives its band. German reads DWDS's
// classes (0 to 6): `bands` holds the lowest class of a common and of a middle
// word, and anything below is rare. A plan with no frequency source says why in
// `noBands`; its items carry no frequency and none of its facets is `perBand`.
type Frequency = Readonly<{ bands: Readonly<{ common: number; middle: number }>; noBands?: never } | { bands?: never; noBands: string }>;

export const defineGoldenPlan = <M extends ContentModuleDefinition, const Retired extends M['facets'][number]['id'] = never>(plan: GoldenPlan<M, Retired>) => plan;
