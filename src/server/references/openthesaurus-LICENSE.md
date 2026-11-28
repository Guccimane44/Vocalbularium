# OpenThesaurus data

Vocabularium's synonyms and antonyms for German words are looked up in a local copy of [OpenThesaurus](https://www.openthesaurus.de), the free German thesaurus.

- **Source:** the MySQL dump at <https://www.openthesaurus.de/export/openthesaurus_dump.tar.bz2>, export date and SHA-256 pinned in [`openthesaurus.json`](openthesaurus.json).
- **Copyright:** Copyright (C) 2003-2026 Daniel Naber (<https://www.danielnaber.de>) and the OpenThesaurus contributors.
- **Licence:** used under the Creative Commons Attribution-ShareAlike 4.0 International licence, <https://creativecommons.org/licenses/by-sa/4.0/>, one of the two licences OpenThesaurus offers (the other is the LGPL). The data is provided as is, without warranty of any kind.
- **Changes:** `npm run references:openthesaurus` converts the dump to PostgreSQL tables and trims it: only visible senses and German terms, with their register level, the antonym links between terms, each sense's subject categories, and the first words of its broader senses. Nothing else is changed.

The tables keep this licence. A card that names a few synonyms states them in its own words and shows a link to <https://www.openthesaurus.de> as their source.
