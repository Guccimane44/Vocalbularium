import { defineFacet, escapeMarkdown, list, text } from '../../../../blocks.js';
import { inList } from '../../german.js';

// One line, the words separated by commas.
export default defineFacet({
  id: 'synonyms', label: 'Synonyms', abbreviation: 'Sy', description: 'Words with the same meaning, in the selection\'s language.',
  applies: ['word_phrase'],
  shape: list(text()),
  format: words => words.map(escapeMarkdown).join(', '),
  checks: [{
    id: 'listed-words', description: 'With a reference that has a list, every word is in it, or an inflected form of a word in it (D385).',
    test: (words, { references }) => {
      const list = references?.synonyms ?? [];
      if (!list.length) return null;
      const outside = words.filter(word => !inList(word, list));
      return outside.length ? `not in the reference's list: ${outside.join(', ')}` : null;
    }
  }]
});
