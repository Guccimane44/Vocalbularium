# Recorded Wiktionary responses

The MediaWiki API's answers for a few words (Bank, Kiefer, gehen, gut, *fridge*, 经济, тоска, the inflected forms begann, war and *writings*, a title Wiktionary cannot have (#Fernweh), and a word with no page), as the test-run cache keeps them, recorded on 2026-11-28. `tests/references.test.mjs` replays them offline, so no test reaches the network.

The page text in these files is from the German Wiktionary (<https://de.wiktionary.org>) and the English Wiktionary (<https://en.wiktionary.org>), by their contributors, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). It is kept unchanged, as recorded.

To record them again, delete the folder's JSON files and run the lookup with `VOCABULARIUM_REFERENCE_CACHE` set to this folder.
