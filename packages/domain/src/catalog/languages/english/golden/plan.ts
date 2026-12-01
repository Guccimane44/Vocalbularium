import type english from '../module.js';
import { defineGoldenPlan } from '../../../../golden/define.js';

// English's failure points (v0.17.0 step 9, docs/plans/v0.17.0/09-rollout.md),
// drafted after German's for the owner to correct. The facets describe the
// selection itself (D374), so a foreign key's synonyms, antonyms and etymology
// are its own language's. Forms is the one closed facet: its cells are the
// fields of its value ("plural", "past", "comparative").
export default defineGoldenPlan<typeof english, 'pronunciation'>({
  module: 'english',
  language: 'English',
  // Pronunciation left the language modules (2026-11-27); the Sound module speaks the selection.
  retired: ['pronunciation'],
  noBands: 'No English frequency source is approved yet: DWDS is German only, and Leipzig and Wiktionary are out of reach of the cloud runs (2026-12-01). The owner chooses one in January.',
  facets: {
    core: { scoring: 'judge', points: [
      { id: 'context-sense', what: 'a Context that picks one sense (bank, bat)' },
      { id: 'context-flat', what: 'a Context that does not narrow the sense (refrigerator)' },
      { id: 'original-meaning', what: "the original meaning kept beside the Context's (breadcrumb)" },
      { id: 'homograph', what: 'one spelling for unrelated words, told apart by the Context (lead the metal and lead the way, wind, tear)' },
      { id: 'shared-spelling', what: 'a spelling two languages share, decided by the Context (gift, Gift; also, chef)' },
      { id: 'inflected-key', what: 'an inflected form explained as its dictionary form, which formsWord names (mice, went, gave up)' },
      { id: 'phrasal-verb', what: 'a phrasal verb read as a whole, not by its parts (put up with, give up)' },
      { id: 'kind', what: 'the six kinds: word, phrase, idiom, sentence, name, abbreviation' },
      { id: 'source-language', what: 'keys in German, Chinese, French, Spanish, Japanese, Russian and Arabic' },
      { id: 'no-equivalent', what: 'a word without a close English word (Schadenfreude, тоска, 缘分)' },
      { id: 'spelling-variant', what: 'both spellings of one word explained alike (colour and color, travelled and traveled)' },
      { id: 'slang', what: 'internet slang and chat abbreviations, in any language (sus, idk, rizz, 666, mdr)' },
      { id: 'typo', what: 'a misspelt key (recieve, definately); the model decides what to make of it' },
      { id: 'fragment', what: 'a broken selection: part of a word, or one part of a phrasal verb (nderstand, up in give up)' },
      { id: 'coined', what: 'a word no dictionary holds: a blend or a nonce word (doomscrollingness, hangry-ish)' },
      { id: 'colloquial', what: "colloquial and dialect forms (gonna, ain't, y'all, innit)" },
      { id: 'noise', what: 'a key with odd case, punctuation, a hashtag or an emoji around it (HOUSE, "river,", #wanderlust)' }
    ] },
    forms: { scoring: 'reference', shape: { kind: 'fields' }, points: [
      { id: 'noun-regular', what: 'a regular plural, spelling included; a floor (cat, box, city, potato)', cells: ['plural'] },
      { id: 'noun-irregular', what: 'an irregular plural (mouse, child, foot, woman)', cells: ['plural'] },
      { id: 'noun-foreign', what: 'a foreign plural, alone or beside an English one (criterion, analysis, cactus)', cells: ['plural'] },
      { id: 'noun-unchanged', what: 'a plural the same as the singular (sheep, deer, series)', cells: ['plural'] },
      { id: 'uncountable', what: 'no plural: "uncountable", never an invented plural (information, advice, furniture)', abstain: true, cells: ['plural', 'number'] },
      { id: 'plural-only', what: 'used only in the plural: "plural only" (scissors, trousers, outskirts)', abstain: true, cells: ['plural', 'number'] },
      { id: 'verb-spelling', what: 'a regular verb whose spelling changes: a doubled consonant, y to i, a dropped e (stop, try, hope, panic)', cells: ['thirdPerson', 'past', 'pastParticiple', 'ing'] },
      { id: 'verb-irregular', what: 'an irregular past and past participle (go, sing, bring, write)', cells: ['past', 'pastParticiple'] },
      { id: 'verb-variant', what: 'a slot with two accepted forms (learned / learnt, dreamed / dreamt, proved / proven)', cells: ['past', 'pastParticiple'] },
      { id: 'verb-third', what: 'the third person -es, -ies and has (go, watch, try, have)', cells: ['thirdPerson'] },
      { id: 'phrasal', what: "a phrasal verb's forms, the particle kept after each (give up, look after)", cells: ['thirdPerson', 'past', 'pastParticiple', 'ing'] },
      { id: 'modal', what: 'a modal with only the forms it has, the rest left empty (can, must, should)', abstain: true, cells: ['*'] },
      { id: 'adjective-regular', what: '-er and -est, spelling included; a floor (small, big, happy, late)', cells: ['comparative', 'superlative'] },
      { id: 'adjective-periphrastic', what: 'more and most, or either for some two-syllable words (careful, beautiful, clever, quiet)', cells: ['comparative', 'superlative'] },
      { id: 'adjective-irregular', what: 'a different stem (good, bad, far)', cells: ['comparative', 'superlative'] },
      { id: 'adverb', what: "an adverb's comparison (fast, well, quickly, hard)", cells: ['comparative', 'superlative'] },
      { id: 'not-comparable', what: 'an adjective or adverb that is not compared, so no Forms (main, wooden, daily)', abstain: true, cells: ['*'] },
      { id: 'by-sense', what: 'forms that depend on the sense (lie: lay or lied; hang: hung or hanged; mouse: mice or mouses)', cells: ['*'] }
    ] },
    examples: { scoring: 'judge', points: [
      { id: 'natural-use', what: 'the key used naturally' },
      { id: 'per-meaning', what: "one example per meaning, in the core's order" },
      { id: 'translation', what: "a foreign key's examples are in its own language, and each translation says the same as its sentence" },
      { id: 'sentence-key', what: 'a sentence key gets one new sentence of the same structure' },
      { id: 'english-key', what: "an English key's examples have no translation", abstain: true }
    ] },
    synonyms: { scoring: 'judge', points: [
      { id: 'foreign-key', what: "a foreign key's synonyms in its own language (Eisschrank for Kühlschrank), never English ones" },
      { id: 'per-sense', what: 'synonyms for one sense of a word with several (fair: just, or blond)' },
      { id: 'register', what: 'synonyms of a phrase or idiom in a matching register (kick the bucket)' },
      { id: 'exact', what: 'only synonyms, never a narrower, broader or related word (car: automobile, not vehicle)' },
      { id: 'variety', what: 'the word of the other variety where one exists (lift and elevator, flat and apartment)' }
    ] },
    antonyms: { scoring: 'judge', points: [
      { id: 'true-opposite', what: 'a true opposite, not a related word (a real past fault on Ufer)' },
      { id: 'by-sense', what: 'antonyms that depend on the sense (light: dark, heavy; hard: soft, easy)' },
      { id: 'foreign-key', what: "a foreign key's antonyms in its own language (klein for groß), never English ones" },
      { id: 'none', what: 'no antonym (table, banana, Fernweh)', abstain: true }
    ] },
    etymology: { scoring: 'judge', points: [
      { id: 'inherited', what: 'a native word with a known line from Old English (water, bread); a floor' },
      { id: 'norse', what: 'an Old Norse loan (sky, egg, window)' },
      { id: 'french', what: 'a French loan after the Conquest (beef, court, budget)' },
      { id: 'learned', what: 'a learned Latin or Greek word or coinage (education, telephone)' },
      { id: 'other-route', what: 'a loan from or through another language (tea, shampoo, algebra, ketchup)' },
      { id: 'coined', what: 'a coinage with a known author (serendipity, robot, quark)' },
      { id: 'meaning-shift', what: 'a word whose meaning changed (nice, silly, girl)' },
      { id: 'folk-etymology', what: 'a word reshaped by folk etymology (cockroach, crayfish, bridegroom), where a plausible wrong story tempts' },
      { id: 'myth', what: 'a word with a popular false origin (posh, sincere, golf); the card must not tell the myth as fact' },
      { id: 'disputed', what: 'an origin dictionaries dispute (OK, jazz); the card must not state one account as certain' },
      { id: 'unclear', what: 'the origin is unknown (dog, boy, big); no Etymology is right', abstain: true },
      { id: 'foreign-key', what: "a foreign key's own etymology (Fenster from Latin fenestra), written in English, never an English translation's" }
    ] },
    'simple-translation': { scoring: 'judge', points: [
      { id: 'abstract', what: 'an abstract word in A2 English (ennui, serendipity)' },
      { id: 'technical', what: 'a term with no A2 word, described in words that are (mortgage, photosynthesis)' },
      { id: 'idiom', what: 'an idiom said plainly (break the ice, under the weather)' },
      { id: 'sentence', what: 'a sentence with hard words, in one simple line' },
      { id: 'order', what: "one line per meaning, in the core's order" }
    ] },
    'grammar-teacher': { scoring: 'judge', points: [
      { id: 'foreign-key', what: 'absent for a key that is not English', abstain: true },
      { id: 'sentence-points', what: 'true points on an English sentence (present perfect, conditional, passive, inversion)' },
      { id: 'word-points', what: 'true points on an English word (an irregular past, an uncountable noun, where a phrasal verb puts its object, the preposition it takes)' },
      { id: 'myth', what: 'a point grammar books call a myth or dispute (a split infinitive, data is or are); the card must not state it as a rule' },
      { id: 'little-to-say', what: 'a key with little to teach (table), where a padded point is weak' }
    ] }
  }
});
