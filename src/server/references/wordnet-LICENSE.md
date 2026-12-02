# Open English WordNet data

Vocabularium's synonyms, antonyms and irregular forms for English words are looked up in a local copy of [Open English WordNet](https://en-word.net), the open English wordnet maintained at <https://github.com/globalwordnet/english-wordnet>.

- **Source:** the 2025 edition's WN-LMF file, <https://github.com/globalwordnet/english-wordnet/releases/download/2025-edition/english-wordnet-2025.xml.gz>, its size and SHA-256 pinned in [`wordnet.json`](wordnet.json).
- **Copyright:** Open English WordNet, Copyright (C) the Open English WordNet contributors, released under the [Creative Commons Attribution 4.0 International licence](https://creativecommons.org/licenses/by/4.0/).
- **Princeton WordNet:** Open English WordNet is derived from Princeton WordNet 3.0. WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved. Princeton University. "About WordNet." WordNet. Princeton University. 2010. <https://wordnet.princeton.edu>. Its licence:

  > Permission to use, copy, modify and distribute this software and database and its documentation for any purpose and without fee or royalty is hereby granted, provided that you agree to comply with the following copyright notice and statements, including the disclaimer, and that the same appear on ALL copies of the software, database and documentation, including modifications that you make for internal use or for distribution.
  >
  > THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR IMPLIED. BY WAY OF EXAMPLE, BUT NOT LIMITATION, PRINCETON UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT- ABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE OF THE LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT INFRINGE ANY THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR OTHER RIGHTS.
  >
  > The name of Princeton University or Princeton may not be used in advertising or publicity pertaining to distribution of the software and/or database. Title to copyright in this software, database and any associated documentation shall at all times remain with Princeton University and LICENSEE agrees to preserve same.
- **Changes:** `npm run references:wordnet` converts the file to PostgreSQL tables and trims it: each synset's part of speech, definition, first example, words and broader synsets' first words; each sense's word, its place in its entry and its antonyms; and each entry's irregular forms. Pronunciations, other relations and other examples are left out. Nothing else is changed.

The tables keep these licences. A card that names a few synonyms or antonyms states them in its own words and shows a link to <https://en-word.net> as their source.
