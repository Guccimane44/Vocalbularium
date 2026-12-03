# Page

A page shows one main key and its cards, in the page's own order: the main key as the title, then Context, Text and one card per content module. On it the user reads, edits, retries, folds, deletes and reorders cards, adds modules from the module window, and deletes the page. The same screen makes a new page by hand. How generation and Retry work is in [generation](../subsystems/generation.md); how saves reach the store is in [capture and save](../subsystems/capture-and-save.md#saving-every-change).

## Getting there

- A page's row or card in the [deck](deck.md)'s list, or an entry in **Recent captures** on [Home](home.md). A failed page's **Retry…** opens it.
- Route: `app.html#page/<page id>`. Trail: *Home › the deck › its main key*, the key cut to 32 characters.
- **Add page manually** in the deck's head makes a new page. Route: `app.html#new-page/<deck id>`. Trail: *Home › the deck › New page*.

## What it shows and what the user can do

### The main key

Every page has a main key component: the editable text used as its generation input. A captured selection supplies the initial value; manual creation requires the user to specify it. A saved page cannot omit the main key, and a main key that is empty or only whitespace is rejected with "Main key can not be empty.", shown inside the empty field in the failed colour with a failed-colour outline until the user types, and the field takes focus. A new manual draft may begin before the user has entered it.

The main key component belongs to the compulsory main key module. It must always be visible when the page is shown: it is always the first component and the page's title. It can coexist with manually written or generated content. Matching main keys do not merge pages or make their identities the same. The main key cannot be deleted.

A main key can be anything from one character to a passage, and the page title's size follows its length alone, after trimming whitespace ([visual identity](../subsystems/interface.md#visual-identity)):

| Tier | Length (Latin / CJK characters) | Shown as |
| --- | --- | --- |
| Word | up to 24 / 8 | very large display type |
| Phrase | up to 60 / 20 | large display type |
| Sentence | up to 200 / 70 | display type that wraps freely |
| Passage | longer | a reading block cut after six lines, with **Show all** and **Show less** |

The tier changes only the presentation: generation, search, duplicates, and editing always use the full text. Editing a passage uses a multi-line field. The main key is shown once, as the title, with no label under it; there is no separate main key card.

Each Languages card says in its core's header whether it read the key as a word or as a sentence, beside the key's language and the key, and on a German word its grammatical role, in the module's language and not editable ([render contracts](../subsystems/module-catalog.md#render-contracts)); editing the main key and retrying reads it again.

### Context

A page can have one **Context** component, owned by the Context module: the surrounding block captured with the selection (around 500 characters, capped). Capture takes it only when the destination deck's configuration has the [Context module](deck-settings.md#the-configuration); Context taken while the deck had the module is dropped if the module was removed by the time the capture is saved. A manually created page in such a deck starts with an empty Context for the user to fill. A page without the Context module has no Context.

The surrounding block is the nearest block-level element containing the selection, or the whole text field for a selection in one. When it exceeds the cap, capture keeps the text nearest the selection on both sides and marks each cut with an ellipsis. Whitespace is collapsed. A selection that fills its block, or one that cannot be read from the page (restricted pages, PDF viewers), yields no Context; capture itself proceeds unchanged. The web page URL, title, and other page details are not taken: they add nothing to generation.

The Context is editable alongside the main key. Removing it from a page, or adding it to a page that has none, follows [shaping a page](#shaping-a-page). Editing the Context follows the main-key rule below: it changes the input for subsequent generation only. It never regenerates, replaces content, or changes prior outcomes by itself.

### Cards

A new page starts with one component per module instance copied from the deck configuration, in configured order: the main key, the Context when the deck has the Context module, then the content components ([configuration and pages](../subsystems/store.md#configuration-and-pages)). A content module instance that has not generated on this page yet is empty and shows only its index tab, with **Retry** among its actions.

After creation the page owns its module instances. Deck configuration changes never add, remove, or reorder a page's components.

#### Components as cards

Each component below the main key is a card. Its folder tab, standing on the card's top edge, which is ruled in the family colour, is one button: the family icon and the module's label, on the family colour. The actions it ejects stand on the same edge beside it. When a page holds more than one instance of the same module, their labels are numbered in the page's order, such as German 1 and German 2, in their tabs, actions and announcements; a module alone of its type keeps its plain label. The card repeats the colour as a thin top edge ([visual identity](../subsystems/interface.md#visual-identity)). Generated content is rendered as its module's render contract describes ([text content](../subsystems/interface.md#text-content)).

- **Completed:** a completed card shows no status.
- **Generating:** the card is only its tab, with a comet, a light glowing head and a fading tail (light in both themes), running round the tab's rounded edge at a steady pace while a soft halo in the family colour breathes around the tab, until the content arrives; then comet and halo fade away as the content rises in. Under reduced motion the edge glows, still.
- **Failed:** the card says what failed beside its **Retry**.
- **Empty:** a component with nothing in it, such as a Text the user has not filled or a content module not generated yet, is drawn as a folded card, its tab on a slim band, without a card body or placeholder text; its tab ejects its actions as on any card.

A parent module's card shows its core, then each of its facets that applies, in the card's own order: the order the parent type defines ([parent modules and facets](../subsystems/module-catalog.md#parent-modules-and-facets)) until the user rearranges it ([D26](../decisions/d26.md)). A facet's label is a small tab sitting on the facet's rule, a cousin of the module's index tab: in a pale tint of the family colour, rounded on top, with the facet's abbreviation in a small family-coloured mark before its name; the editor shows the same tab. A facet that does not apply to the input is not shown. A grammar facet on a foreign word's card is not shown even as a heading, nor as a tag on the card's edge (owner, 2026-11-28), since nothing could fill it; one ruled out by the word's part of speech, such as Declension on a German verb's card, keeps its dimmed heading with its Retry unavailable. A facet without content that does apply, such as one added since the parent last generated, shows only its heading, dimmed, with no text below it, in its place in the card's order, with its actions like any facet's; while editing, it has an empty editor.

A facet written from a dictionary entry ([D385](../decisions/d385-routing-by-lookup.md)) ends with a quiet credit line in the interface language, such as **Source: Wiktionary** or **Source: Wiktionary · OpenThesaurus**, on an English card **Source: Wiktionary · Open English WordNet**, and under a Chinese card's Pinyin **Source: CC-CEDICT**. Each name links to the page the facet came from (the Wiktionary entry, <https://www.openthesaurus.de>, <https://en-word.net>, or <https://cc-cedict.org/wiki/>), opens beside the page, and is a followed link, as OpenThesaurus asks. A facet the user edits keeps its credit, since its facts still came from there.

Each facet's label offers **About**, **Edit**, **Retry** and **Delete**, shown while the facet's tag or the actions themselves are pointed at, or one of them has the focus, not anywhere along its line; they act on the facet's entry in the structured content. **About** opens the facet's [page](module-pages.md#the-pages) and **Edit** edits that facet alone ([editing one facet](#editing-one-facet)). **Retry** and **Delete** work like a card's: at once when the facet is empty, otherwise after "Are you sure?" beside the label. "Are you sure?" stands on the left, its tail pointing at the final **Retry** or **Delete** and **Cancel**, which comes last, under the pointer that asked, and takes the focus; Cancel, the final button and the question spring out leftwards one after another, and the question gives one small wobble. Each question's bubble and tail share one unbroken outline.

A facet's **Retry** regenerates that facet alone and keeps the rest of the card ([retrying one facet](../subsystems/generation.md#retrying-one-facet)). While it runs, the card stays open and the spark runs round the facet's tab, as round a generating card's tab, and is the only sign of it. A facet without content stands in its place while it generates, as its tab alone, and stays only if it comes back with content: an empty result or a failure takes it away again. When it ends with content, a shining frame lights on the edges of the facet's rounded block, which reaches the card's sides and runs from the facet's tab down to the next facet's tab, or for the last facet to the card's bottom edge, just inside the card and the size of its focus outline, with a soft glow inside it, and fades; the halo round the facet's tab goes at once, so the frame is the only glow.

Each card has its own actions. They stay inside the card's tab until the user clicks the family icon and label, or presses Enter on them; the tab then ejects them to its right as smaller tabs in the family's tint, each with its icon, springing out from behind the tab one after the other while the tab kicks back slightly. Hovering one fills it with the family colour; **Delete** fills with the failed colour. Clicking the tab again, clicking elsewhere, pressing Escape, or choosing an action other than **Actions** or **Settings** puts them back; one card's actions are out at a time. Hovering the card shows nothing. A failed card keeps its **Retry** beside the tab, filled with the failed colour. The tab ejects at most four: **Actions**, **Facet**, **About** and **Settings**.

**Actions** and **Settings** each drop their entries down below them, one under another, with the same staggered spring the row ejects with, and fill with the family colour while open. One of them is open at a time. Escape folds the entries back and returns the focus to the one that opened them; a second Escape puts the row back. A click elsewhere puts everything back. **Actions** always holds the same four entries, here and in [deck settings](deck-settings.md#the-configuration); one that cannot act on this card shows unavailable rather than missing: While either is open, the card's content fades back to 30% so its text never competes with the entries in the gaps between them; it comes back as the dropdown closes.

- **Edit** turns that card into a text field with **Save** and **Cancel** in the card ([editing](#editing-a-component)). A spoken module has no text to edit, so its **Edit** shows unavailable.
- **Retry** on a content component generates it; on Context or Text, which nothing generates, it shows unavailable. A component with nothing in it, such as one that never generated, starts at once, because there is nothing to replace. A component with content asks first, in the same panel as **Delete**, in the card's family colour rather than the failed one: "[tag] will be generated again", then that a new version will replace its current content and the current version can't be restored, and **Cancel** and **Retry** ([Retry](../subsystems/generation.md#retry)).
- **Fold** folds the card: its content slides shut and fades while the card narrows to a slim band under its tab, so the user can set components aside and see the rest of the page better. A folded card offers **Unfold**, which opens it the same way, and **Edit** unfolds it before editing. Folding changes only how the page is shown in this browser, where it is remembered per page; it never changes the page, and other browsers show the card unfolded. A component with nothing to fold shows **Fold** unavailable.
- **Delete** removes the component; it is described below.

Beside **Actions**:

- **Facet**, on a parent's card, unfolds its [facet window](facet-window.md#the-window) below it, where its facets are chosen; **Facet** stays lit and the row stays out while it is open. It is disabled while the parent generates or while that card is edited.
- **About** with the module's name, such as **About German**, opens the module's [page](module-pages.md#the-pages) in the pages' sheet; Escape returns the focus to it.

**Delete** removes the component ([shaping](#shaping-a-page)). An empty component is deleted at once. A component with content asks first. The **Actions** menu stays open, its **Delete** filled with the failed colour, and a small panel springs out beside it, level with it and towards the reading end, with the motion the actions eject with. The panel looks like the facet window: the card's surface, a thin outline and a lifted shadow, every corner rounded alike. It names the module by its tag, as a statement, not a question: "[tag] will be deleted". Below, it says the module leaves the page with all of its facets and that this action can't be undone. **Cancel** and a final **Delete**, filled with the failed colour, end it; the focus starts on **Cancel**. Cancel or Escape takes the panel back and returns the focus to **Delete**, the menu still open; a second Escape folds the menu. A click elsewhere puts everything back and deletes nothing. A deleted card pops where it stands, like a bubble: it swells a touch, then grows a little more as it vanishes, around its own middle, in about a quarter of a second; the cards below then slide up. Under reduced motion it simply goes.

**Settings**, last, shows three sliders and its name. Its entries, the same here and in deck settings, **Duplicate**, **Copy text**, **Move to page…** and **Copy to another deck…**, are placeholders marked *Coming soon* and do nothing yet.

The main key, shown as the page title, has only **Edit**, always shown beside it like **Delete page**. There are no page-level edit, generate, or retry controls; **Delete page** sits in the page header.

#### Spoken parts

A spoken part shows a **player** for each clip: a play button in the family colour, the clip's duration and a progress line; playing one clip stops any other on the page ([spoken parts](../subsystems/audio.md#spoken-parts)).

- **Pronunciation card.** Its top line names the key's language in the interface language and shows the key (*German · Gift*), with one player below it. Its actions are **Retry**, **About**, **Fold** and **Delete**; it has no **Edit** and no **Facet**.
- **Pronunciation facet.** No Languages module writes it since 2026-11-27 (the Sound module speaks the key); a card written before keeps it. Each line stands beside its own player, in the facet's place on the card. The facet keeps its **About** and **Delete**, its **Retry** is unavailable, and it has no **Edit**. The facet window lists it only on a card that has it, so it can be removed.
- **While a clip generates,** its player shows a loading state of its own; the card's text is already shown. A failed clip shows what failed in place of its player, with its own **Retry** ([retrying one clip](../subsystems/generation.md#retrying-one-clip)). A part that is not spoken (`other`, an unspoken language, a key over 500 characters) says so in place of the player.
- **From the keyboard,** a player's button is focusable and plays or pauses with Enter or Space; it is named for assistive technology with the line it speaks.

#### Facet tags

A parent's card wears one **tag** per facet it has, shaped like a bookmark in the parent's family colour and marked with the facet's abbreviation ([catalog](../subsystems/module-catalog.md#catalog)). The tags follow the order the parent type defines, whatever order the facets were added in. Where they sit follows the card:

- A card with content wears its tags stuck out of its left edge, one under another below the tab; the card is at least as tall as its tags.
- A folded card, a card with nothing to show yet (empty or generating), and every module in [deck settings](deck-settings.md#the-configuration) wear them in a row at the right of its bottom edge, hanging below it; while the card generates they stay beneath its tab, so the spark running round it is never covered.

The tags move with the card:

1. **A facet is added.** Its tag flies from the facet's row in the [facet window](facet-window.md#the-window) to its place: the left edge of a card with content, the bottom right of a folded card, or below the tab.
2. **The card folds.** While the card holds still, the tags move down the left edge, round the corner and along the bottom edge to the bottom right; then the card folds and they ride its bottom edge up.
3. **The card unfolds.** The card opens with the tags riding its bottom edge down; then they move back the same way, along the bottom edge, round the corner and up the left side.
4. **A facet is deleted.** Its tag pops where it stands and disappears, like a deleted card.

A facet with nothing in it, such as one waiting for **Retry**, one that does not apply to the input, or every facet of a card that is only its tab, wears a blander tag: its family colour, much less saturated, with its mark still legible; its accessible name ends in "empty". Deck settings hold no content, so their tags are not marked.

A tag only shows its facet: it is no button, and clicking it changes nothing, wherever it sits. A facet's actions stand beside its label, and its parent's [facet window](facet-window.md#the-window) adds and removes facets. When its facet's own Retry failed, a tag wears a small dot in the failed colour, and its accessible name says so. A tag shows no text beyond its abbreviation; its facet's name is in its accessible name. Under reduced motion the tags stand in their places without moving, and a deleted tag simply goes.

#### Shaping a page

The user shapes a page directly, outside editing. Each shaping step is saved immediately as one operation, with no separate **Save**, and reaches other installations in the order it arrives, like every save ([synchronization](../subsystems/sessions-and-recovery.md#synchronization)). Shaping is unavailable while a component is being edited.

- **Delete a component.** Any component except the main key can be deleted: a content component, the Context, or a Text component. Deleting a component with content asks first, beside its tab, then removes it immediately; an empty component is deleted at once. Deleting a module's component also removes the module instance from the page, so generation never brings it back. A component that is generating cannot be deleted until its attempt finishes.
- **Rearrange components.** The user can drag any component except the main key, including the Context and Text components, into a new order below the main key by dragging its tab's family icon and label: with the pointer, where a click that does not move opens the actions instead, or from the keyboard with Space to pick it up, the arrow keys to move it, and Space to drop it. The new order shows at once, and the page reverts to the saved order only if saving fails. The order is saved with the page and used by the default view.
- **Add a module.** The user drags the Context module, the Text module, or a content module from the [module window](module-window.md#the-window) onto the page; while it is over the page, it stands where it will land as the card it will become, and the cards slide apart to make room. From the keyboard, the user picks the module up with Space, moves through the landing places with the arrow keys, and drops it with Space. This adds a module instance to this page only; the deck configuration is unchanged. A page holds at most 12 module instances, counting every module, and at most one Context. An added content module starts empty, showing only its index tab, and generates only when the user presses its **Retry**; an added Context or Text starts empty for the user to fill. Adding the same module again restores what the user deleted earlier, as new, ungenerated content. A parent is added with its core only; its facets are added separately ([choosing and changing facets](../subsystems/module-catalog.md#choosing-and-changing-facets)).
- **Rearrange facets** ([D26](../decisions/d26.md)). A facet's tag and title are its handle: pointing at them shows the grab hand, and dragging them moves the facet up or down among the card's facets, and the others make room. There is no separate grip. From the keyboard, Space picks it up, the arrow keys move it, Space drops it and Escape puts it back, announced as module moves are. The order is saved for that card only, and the card's tags follow it. A deck's modules, and every new page, keep the parent's order. While a part of the card is being edited, the tags drag nothing.
- **Add a facet.** The user adds the facet with its **+** in its parent's [facet window](facet-window.md#the-window). The facet joins the card last ([D26](../decisions/d26.md)) and waits, as its dimmed heading and a blander tag, until the user's next **Retry** regenerates the whole parent, or the facet's own **Retry** generates it alone. A parent holds each facet at most once.
- **Delete a facet.** Deleting a facet removes it from its parent's content and from the instance, so a later **Retry** does not bring it back; adding it again in the facet window restores it. A parent that is generating cannot lose or gain a facet until its attempt finishes.

When another installation deletes a component the user is editing, the user's save fails as deleted and keeps their draft, as for any deleted component ([editing](#editing-a-component)).

#### Text components

A **Text component** holds the user's own writing and belongs to a Text module instance. The user adds one by dragging the Text module onto the page, and a deck that includes the Text module gives every new page an empty one. A Context or Text card's **Edit**, in its tab, opens its text in the same toolbar editor as a parent's. Their text is markdown, so it is formatted as the editor shows it; the main key in a captured Context is a stored highlight. Generation and every retry leave Text components unchanged, and they are never a generation input. Image components follow the rich-media scope (Q59) and are not part of this specification.

#### Editing generated components

Generated components are editable. An edit to a generated component lasts until the next retry that targets that component. That retry asks for confirmation first because it replaces the edit ([Retry](../subsystems/generation.md#retry)).

A parent card is edited in place: **Edit** turns the core and each facet into a text editor, with one **Save** and **Cancel** in the card. Each holds that part's text as the card shows it, formatted ([render contracts](../subsystems/module-catalog.md#render-contracts)). The editor shows **no markdown** ([D10](../decisions/d10.md)): typing `**`, `*`, `-`, `1.`, `` ` `` or `==` leaves exactly those characters, which the card then shows as typed. Formatting comes from a **toolbar** beside the focused part:

- **Its buttons:** bold, italic, highlight, inline code, bulleted list and numbered list, each pressed while it applies at the cursor or selection, and named for assistive technology. Cmd/Ctrl+B and +I toggle bold and italic; the other buttons have no shortcut.
- **Highlight colours:** **Highlight** applies the last colour used, yellow at first, the same yellow that marks the main key; the arrow beside it opens a small palette of Yellow, Green, Blue, Pink and Orange swatches and **No highlight**. Each swatch is named, the one at the cursor is marked, and the card shows the colour as set, pale enough to read in both themes.
- **Size and font:** a size choice, Small, Normal or Large, and a font choice, Text, Display or Mono, each showing what applies at the cursor. They change the selected text, like bold, or with no selection what is typed next. The card shows them as set.
- **Where it shows:** on the focused facet's rule, beside its tab, or on the core's top line while the core is focused; one toolbar at a time, and none while no part is focused. Using it keeps the focus in the text.
- **Pasting** keeps the supported formatting and drops the rest; pasted markdown stays as its characters.

The editor has no structure of its own: no fields, item numbers or separators beyond what the text holds. It looks as the card will: each part in its card styling, such as a numbered list's numbers in the family colour in their own column, so what the user sees while editing is what the card shows after **Save**. The Examples are plain text like every other facet, in the same font and size; only the formatting the text holds, such as an italic translation or a size or font the user set, changes how it looks.

- **Shown, not editable:** the module's name in its tab, each facet's name, the core's top line with the key's language, the key and its romanization, and a Pronunciation facet's lines, with their players ([spoken parts](#spoken-parts)).
- **Editors:** one for the core's meanings or translation, then one per facet the card has, in the card's order, under its name. A facet without content keeps its place with an empty editor and a dimmed name, to be filled.
- **Save** never refuses an empty part: the core or any facet may be emptied. A facet left empty has no content: it is not shown on the card and its tag is blander. A core left empty shows only its top line.
- **While editing,** the card's tags stay and show, as the user types, which facets have text; the facets' actions wait until **Save** or **Cancel**. Opening the editor moves the focus nowhere.
- **A parent with no content yet** can be edited too: its editor opens with a top line of the page's main key and the language blank, read as a word, and an empty core and facets to fill; **Save** stores what was written with that top line. A later **Retry** fills the language.

#### Editing one facet

A facet's **Edit** turns that facet alone into an editor in place, under its tab, with the toolbar and its own **Save** and **Cancel** below it; the core and the other facets stay as they are, read-only. A facet without content has its own **Edit** too, which opens its empty editor to fill. It counts as editing the card: the card's **Edit**, the other facets' actions and the other cards wait ([editing a component](#editing-a-component)). **Save** writes only that facet's text into the component, over its content as the server has it, so an edit of the rest from another installation meanwhile stays; emptying it removes the facet's content, as in the card's editor. Drafts, the leave warning, save recovery and a save during generation work as for a card.

The core has its own **Edit** too, at the end of its top line, shown while the core is pointed at or focused. It works as a facet's: the core alone becomes an editor in place under its top line, which stays locked, with the toolbar and its own **Save** and **Cancel**, and Save writes only the core's text over the content as the server has it. A spoken core (Pronunciation) has no Edit. Beside the Edit, the core has its own **Retry**, which writes the core again for the reading the card has ([retrying the core](../subsystems/generation.md#retrying-the-core)).

A facet's **About**, first among its actions, opens the facet's [page](module-pages.md#the-pages) in the pages' sheet, as a click on its row in the facet window does; Escape returns the focus to it.

### Editing a component

Editing is one card at a time. **Edit** on a card makes that component editable; while it is open, the other cards' **Edit**, **Retry**, and **Delete** wait, and shaping is unavailable, without a separate notice: the open card's **Save** and **Cancel** end editing. Adding, deleting, and moving components is [shaping](#shaping-a-page).

- **Save** in the card writes that component and closes it. Only that component is sent, so it never overwrites another installation's edit of a different component.
- **Cancel** in the card discards the draft. Cancelling a new page returns to the deck's page list.

**Delete page** in the page header asks for confirmation ("This page and all its components will be deleted."), then deletes the page and returns to the deck's page list. Deleting a page cancels its pending generation.

Leaving the editor with unsaved changes, by navigating, logging out, or opening diagnostics, offers **Continue editing**, **Discard**, or **Save**. Closing the tab with unsaved changes triggers the browser's leave warning. Drafts are never saved automatically. A failed save keeps the drafts and offers **Try saving again**, which resubmits the same save and never generates.

A save that changes a component while it is generating is rejected: the component does not change, the draft stays, and the message explains that a component is still generating. The user saves again after the attempt finishes ([Retry](../subsystems/generation.md#retry)).

Saving a main-key edit updates the page's entry and its position in alphabetical order. Editing never changes the page's creation time. If the page or its deck is deleted elsewhere while the user has drafts, the editor shows "Page unavailable" with the unsaved text so the user can copy it, and **Discard draft**.

### Creation and optional generation

Capture and manual entry are two ways to supply the same page input. They share generation capabilities rather than defining different kinds of page.

- **Capture** creates the page from the selected text and Context, then generates all its content components automatically.
- **Manual creation** starts a new page with the deck's modules: the user enters the main key, and fills the Context and Text components when the deck has them. It never generates by itself; content components wait, empty, until generated. Each content card's **Retry** then evaluates that module from the main key and Context.

After creation, captured and manually created pages behave the same.

### Editing and generation again

Editing the main key changes the input for subsequent generation. It does not run modules, remove existing generated or manually written content, or change prior generation outcomes. Editing another component does not redefine the main key.

The user must explicitly request generation again to produce content from the updated key. The action uses the main key and saved Context at the time of the request, with interpretation appropriate to them. It must not use the original captured selection or an earlier key's interpretation ([a Retry starts over](../subsystems/generation.md#keeping-the-reading)). Content that remains from earlier attempts can therefore describe a different input from the current key.

Generation uses the page's own content module instances. Finish editing with **Save** or **Cancel** before starting a generation or a retry.

## States

- **Generating.** A card being generated is locked; the spark runs round its tab, and finished content rises into the card ([motion](../subsystems/interface.md#motion)).
- **Failed.** A failed card is empty, says so, and offers its **Retry** ([component completion and failure](../subsystems/generation.md#component-completion-and-failure)).
- **Waiting for Retry.** A page made by hand has empty cards until the user retries each of them; saving it generates nothing.
- **A failed save** keeps the draft and offers **Try saving again**.

## Source

| Part | Source |
| --- | --- |
| The screen, the main key title, the page menu and the new-page editor | `PageView`, `MainKeyTitle`, `PageMenu`, `NewPageEditor` in [`page-view.tsx`](../../extension/page-view.tsx); [`page-view.css`](../../extension/page-view.css) |
| Opening, drafts and leaving | `pageViews` in [`pages.js`](../../extension/pages.js) |
| A card's content, facet actions and confirmations | `Content`, `Reveal`, `ConfirmPanel`, `FacetActions` in [`card-content.tsx`](../../extension/card-content.tsx); [`rich-blocks.tsx`](../../extension/rich-blocks.tsx) |
| Editing in place | `LiveEditor`, `CoreEditor`, `FacetEditor`, `NoteEditor` in [`live-editor.tsx`](../../extension/live-editor.tsx) |
| Shaping: dragging, adding, deleting cards | `ShapingArea` in [`shaping.tsx`](../../extension/shaping.tsx) |
| Facet tags | `FacetTags`, `FacetTab` in [`facet-tags.tsx`](../../extension/facet-tags.tsx) |
| Spoken parts | [`audio.tsx`](../../extension/audio.tsx) ([audio](../subsystems/audio.md)) |
| The main key's tier | [`main-key.ts`](../../extension/main-key.ts) |
| Routes | `GET /api/pages/:pageId`, `/api/page/create`, `/api/page/save`, `/api/page/delete`, `/api/page/generate`, `/api/page/modules/add`, `/api/page/components/delete` and `/move`, `/api/page/facets/add`, `/delete` and `/move` in [`routes.mjs`](../../src/server/routes.mjs) |

## Verification

### Acceptance scenarios

1. Capturing `john cena` initializes the page's main key to `john cena`, shows it first, and generates one component per content module instance copied from the deck.
2. Manually creating a page with `john cena` supplies the same generation input. Saving creates no generation attempt and keeps what the user wrote.
3. **Retry** on an empty content card of that manual page evaluates that module using `john cena`, without a warning; manual origin does not disable generation.
4. Changing the main key from `john cena` to `Bismarck` and saving updates the displayed key while preserving existing John Cena content and prior outcomes. No generation request occurs as a side effect.
5. Retrying after that edit uses `Bismarck` and interpretation appropriate to it, rather than the original key. Replacement and failure behavior follow the generation specification for the targeted components.
6. Editing a generated explanation without editing the main key leaves subsequent generation input unchanged. The next retry of that explanation asks for confirmation and replaces the edit.
7. A page with no applicable module output or a failed generation still shows its main key.
8. Capturing into a deck with the Context module initializes the page's Context alongside its main key; capturing into a deck without it leaves the page with no Context.
9. Editing the Context and saving preserves existing content and prior outcomes exactly like a main-key edit. Generation after that edit uses the updated key and Context.
10. Adding a content module instance to the deck leaves existing pages unchanged; the next captured page has a component for it.
11. Deleting a generated component asks beside its tab, removes it, and no generation recreates it. Dragging the same module from the module window onto the page adds it back, empty and not generated.
12. Dragging a module onto one page leaves the deck configuration and every other page unchanged, and does not start generation. Dragging Text adds an empty Text component; a second Context cannot be added; nothing can be added to a page with 12 modules.
13. Dragging the Context below a content component keeps that order after reloading the page; the main key stays first.
14. A Text component survives every generation and retry unchanged.
15. Every shaping step works from the keyboard: dragging a window module or a card's tab with Space and the arrow keys, opening a card's actions with Enter, **Delete** with its question beside the tab, and adding and removing facets in the facet window.
16. Dropping a reordered card shows the new order immediately, with no snap back to the old order.
17. The page offers no page-level edit, generate missing, or retry page; each card has its own actions, and the main key has only **Edit**.
18. A word, a phrase, a sentence, and a passage each display as their tier on the page and without overflow in every page list layout; a passage shows six lines and **Show all**.
19. List is the default layout of a new deck; choosing Table or Gallery is remembered for that deck on the installation, and the other decks keep theirs.
20. A completed page shows no status in the list or on the page; a generating or failed page shows it in place of its meaning line.
21. A German parent on the sentence `我真的很幸福` shows its German translation and, with Examples, one similar sentence; Article, Synonyms, and Antonyms are not shown. Its core's header says the key was read as a sentence.
22. A German parent on the German word `Ufer` explains it in German, and its Article facet gives `das Ufer` with its plural.
23. A German parent's facet window lists Article, Examples, Synonyms and Antonyms, and never Pinyin; a Chinese parent's lists Examples and Pinyin. Adding Pinyin with its **+** on a Chinese parent adds it, shown as its dimmed heading until **Retry** regenerates that parent with pinyin.
24. Deleting the Examples facet removes the examples from the parent; the next **Retry** regenerates the parent without them.
25. Two German parents on one page generate independently; retrying one leaves the other unchanged.
26. A German parent dragged onto a page comes with its core only. With a second German on the page, the two tabs read German 1 and German 2. Adding Examples in German 2's facet window flies the Examples tag to German 2 alone. The module window lists no facets and marks no module as already on the page.
27. A German parent with all four facets wears the tags Ar, Ex, Sy and An, in that order, on its left edge. Folded, the tags travel along the card's edge to its bottom right; unfolded, they return the same way. A facet added in the facet window flies its tag from its row to the card; a deleted facet's tag pops.
28. On a German parent with an Article and Examples, the Examples facet's **Retry** asks "Are you sure?" and, confirmed, regenerates the examples alone; the Article and the meanings stay unchanged.
29. On an open German card, clicking the Synonyms tag changes nothing; no tag is a button, on a card or in deck settings. The **Retry** beside the empty Synonyms label regenerates it at once without "Are you sure?", its section standing in its place meanwhile with the spark round its tab; the Article stays. A facet added in the facet window shows only its heading, and its own **Retry** generates it into its place in the parent's order.
30. A German parent with Article and Examples opens its facet window with **Facet**: Article and Examples stand under **On this card**, Synonyms and Antonyms under **Add**. Adding Synonyms with its **+** adds it at once, moves it to **On this card** and the window stays open; removing Examples, which has content, with its **×** asks "Are you sure?" beneath its row, and **Cancel** keeps it. Escape or the close closes the window and returns the focus to the tab.
31. On a page whose key is a sentence, a German parent's facet window still lists Article; a click on its row opens Article's facet page, whose Applies to reads *German nouns* and whose sample for a sentence reads "Left out" with the reason.
32. **About German** below German in the module window opens German's module page in the sheet, its sample in the interface language. Choosing *Русский · Russian* and **Sentence** shows the Russian sentence above a card with its German translation; Article among its facets opens Article's page, and *German* in the path returns. Escape closes the sheet, returns the focus to the link and adds nothing to the page; the same page opens from a German card's **About German** and from deck settings.
33. A Pronunciation card on a page whose key is `Gift`, with Context from a German text, reads *German · Gift* (in an English interface) and plays the key in German; its text shows before its audio, which fills in when it is ready.
34. A German parent written before with Pronunciation on the English key `bank` shows a line per meaning, such as *die Bank* and *das Ufer*, each with its own player; failing one clip shows its failure and **Retry** in its place while the other line still plays, and its **Retry** speaks that line again without asking; the facet's own **Retry** is unavailable.
35. A Pronunciation card whose key's language the speech model does not speak says so in place of the player, with **Retry**, and is not shown as failed; deleting a card with audio removes its audio.
36. A German parent on the English word `fridge` explains it in German and shows no Article, Declension or other grammar facet; its Synonyms are English (*icebox*) and its Etymology is the etymology of *fridge*, written in German. A card on `fridge` written before 2026-11-27 keeps its Article for *Kühlschrank*, and that facet's **Retry** is unavailable.

| Check | What it covers |
| --- | --- |
| [`tests/browser/page-view.test.mjs`](../../tests/browser/page-view.test.mjs) | Main key tiers, **Show all**, rendered and plain content, quiet card status, the reveal |
| [`tests/browser/editing.test.mjs`](../../tests/browser/editing.test.mjs) | Per-card actions, drafts, leaving, sorting, failed saves, deleting; Retry's question and the two-installation lock |
| [`tests/browser/parent-editor.test.mjs`](../../tests/browser/parent-editor.test.mjs), [`facet-editing.test.mjs`](../../tests/browser/facet-editing.test.mjs), [`core-edit.test.mjs`](../../tests/browser/core-edit.test.mjs) | Editing a card, a facet and the core in place, and Context and Text |
| [`tests/browser/cards.test.mjs`](../../tests/browser/cards.test.mjs) | Expertise, Creativity and German cards, tables, formulas and code |
| [`tests/browser/facets.test.mjs`](../../tests/browser/facets.test.mjs), [`facet-tags.test.mjs`](../../tests/browser/facet-tags.test.mjs), [`facet-order.test.mjs`](../../tests/browser/facet-order.test.mjs), [`facet-retry.test.mjs`](../../tests/browser/facet-retry.test.mjs) | Facets on a card: adding, tags, order and their Retry |
| [`tests/browser/audio.test.mjs`](../../tests/browser/audio.test.mjs) | Spoken parts on a card |
| [`tests/pages.test.mjs`](../../tests/pages.test.mjs), [`tests/facets.test.mjs`](../../tests/facets.test.mjs) | The store's side: manual pages, edits, shaping, the header never edited |
| `npm run screens -- --only '^(page-\|facet-handle)'` | `page-<group>-<state>` for every module group complete, loading and failed, `page-new`, `page-menu` and `facet-grip` |
