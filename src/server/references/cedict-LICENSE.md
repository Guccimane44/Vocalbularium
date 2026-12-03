# CC-CEDICT data

Vocabularium's readings and English glosses for Chinese words are looked up in a local copy of [CC-CEDICT](https://cc-cedict.org/wiki/), the community-maintained Chinese–English dictionary published by [MDBG](https://www.mdbg.net/chinese/dictionary?page=cc-cedict).

- **Source:** MDBG's export at <https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz>, the day it was downloaded and its SHA-256 pinned in [`cedict.json`](cedict.json). MDBG publishes a new export each day, so updating the copy is a change to that file.
- **Copyright:** CC-CEDICT, Copyright (C) MDBG and the CC-CEDICT contributors. Referenced work: CEDICT, Copyright (C) 1997, 1998 Paul Andrew Denisowski.
- **Licence:** the Creative Commons Attribution-ShareAlike 4.0 International licence, <https://creativecommons.org/licenses/by-sa/4.0/>. The data is provided as is, without warranty of any kind.
- **Changes:** `npm run references:cedict` converts the export to a PostgreSQL table: each entry's traditional and simplified forms, its reading in numbered pinyin and its English glosses, in the export's order, with the export's date. The header's comments are left out. Nothing else is changed. The lookup writes each reading in tone marks as well, by rule, from the numbered pinyin.

The table keeps this licence. A card whose Pinyin is written with a reading from it shows a link to <https://cc-cedict.org/wiki/> as its source.
