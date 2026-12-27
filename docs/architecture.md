# Architecture

This document tells how the code is organized and which rules it follows. What the plugin does is in the
[syntax reference](syntax-reference.md). Comments in the code tell why it is as it is.

## Overview

Obsidian shows a note in two ways, and the plugin extends both. They have nothing in common but the
source of the note, so what is known about the source is in `src/shared/`, and both read it there.

```mermaid
graph LR
    Note[Source of a note] --> Blocks["shared/blocks<br>Which blocks are there?"]
    Blocks --> Models["shared/document<br>Divs, examples, labels, …<br>with their numbers"]
    Models --> LP["live-preview<br>Decorations of the editor"]
    Models --> RM["reading-mode<br>Changes to rendered HTML"]
    Models --> Panel["views<br>List panel"]
    Models --> Editor["editor-extensions<br>Keys, commands, suggestions"]
```

| Folder | Content |
| --- | --- |
| `src/core/` | Plugin entry (`main.ts`), settings tab, constants, and what is known about open notes |
| `src/shared/` | Everything about the syntax: how to read it, and in `rendering/` the elements which both modes show |
| `src/live-preview/` | Live Preview, with CodeMirror decorations and widgets |
| `src/reading-mode/` | Reading mode, from a Markdown post-processor |
| `src/editor-extensions/` | Keys in lists, formatting commands, and suggestions |
| `src/views/` | The [list panel](list-panel.md) |
| `src/pandoc/` | The optional export, which only exists on desktops. See [its own document](pandoc-architecture.md) |
| `csl/`, `reveal/` | [Citation styles](../csl/README.md) and [reveal.js](../reveal/README.md) for exports, which are works of others |
| `lua_filter/` | The same syntax for [exports](pandoc-export.md#lua-filters) |
| `build/` | What the [build](development.md#the-build) checks |

`shared` only imports constants from `core` and the settings of the export from `pandoc/core`. `live-preview` and
`reading-mode` import nothing from each other. ESLint checks this with the rules in `eslint.config.mjs`.

## Reading The Source

### Blocks

What a line means depends on the lines before it: `2. x` can be an item, the text of a paragraph, or code.
Do not decide it with a regular expression for a single line. `walkPandocBlocks()` in
`shared/blocks/blockWalker.ts` reads a document like Pandoc, with everything in quotes, items, notes, and divs, and
calls a visitor for each block:

| Method | Called for |
| --- | --- |
| `onBlock` | each block, with its kind |
| `onListItem` | each item of a list, with its content as a container of its own |
| `onParagraph` | each paragraph |
| `onInlines` | each run of text which can have inline syntax: paragraphs, headings, terms, and the lines of line blocks |
| `onFencedDiv` | the start and end of a div |
| `onTable` | each table |
| `onHtml` | the lines of HTML tags which start a block |
| `onReference`, `onNote` | the definitions of links and of footnotes |

A visitor gets the lines of a *container*, without the markers of the quotes and items around them. Each
one knows its line and column in the document.

A regular expression is fine for text whose block is known. Those for markers are in `shared/lists/`. The keys in lists are
an exception: they read single lines (`parseListItem()`), as what is being written is often no list for Pandoc yet.

### Models Of A Document

A number or a reference depends on the whole note, but Obsidian only asks for a part of it: the lines
around the cursor, or one section. So each of these reads a whole note, and all views get the same answer:

| Model | Knows |
| --- | --- |
| `DocumentExamples` | `(@a)` items and their numbers |
| `DocumentLabels` | `{::P(#a)}` items and what their labels show |
| `DocumentDivs` | fenced divs with their titles, numbers, and ends |
| `readHashMarkers()` | the numbers of `#.` items |
| `TableDocument` | tables, link definitions, and footnotes |

- They number things in the order of the source. Never count while something is rendered: Obsidian renders
  sections in any order, repeats some, and leaves out those which an edit has not changed.
- Do not read a note again for each element. Live Preview keeps the models in `DocumentScan.of(doc, settings)`,
  and Reading mode in caches from `reading-mode/utils/documentCache.ts`. All share the results, so nobody may change them.
  The list panel reads them again when its note has changed.
- The cells of grid tables have blocks as well. What is in them only has the line of its table, so ask for it by its
  table and cell.

### Text

`shared/inline/` reads inline syntax: `inlineChunks` finds code, math, links, and other text without Markdown in
it, `bracketReader` finds the ends of brackets and attributes, and `citationReader` reads citations.

`shared/textStyles/` reads spans such as `[text]{.underline}`. They can contain other syntax and go on over
several lines, so they are not like other inline syntax. `textStyles.ts` defines the styles.

`shared/tables/` has a parser for each kind of table, and `editing/` writes the new text of a cell into the
source. It parses each result again, and only uses it if nothing else has changed.

## Live Preview

`live-preview/extension.ts` has all parts, which work on their own:

| Part | Shows |
| --- | --- |
| `decorations/` | Lists, definitions, divs, and inline syntax in the visible lines |
| `textStyles/` | Underlined text and small caps, around the other decorations |
| `tables/` | Tables, in which cells can be edited |
| `fencedDivDrag/` | The handles which move divs |

### Decorations

`createDecorations()` runs after a move of the cursor, while scrolling, and once there has been no edit for 100 ms. Until then
the decorations only move with the text:

1. `DocumentScan` has the models of the document, and `DocumentLines` in it what Pandoc reads on each line: the
   marker of an item and its level, the term of a definition, code, and where the inline text starts.
2. Each of the `LINE_DECORATORS` looks at each visible line, and decorates it if it has its syntax. Several can
   decorate the same line, and their order does not matter.
3. Each of the `INLINE_MATCHERS` finds its syntax in the inline text of the line. Matches in code, math, wikilinks, and the
   targets of links are dropped (`InlineRun`). If matches overlap, the first one is shown.

Syntax which the cursor or a selection touches shows its source (`showsSource()`).

To add syntax, write a function of one of these two types, and add it to the list in `lines/index.ts`
or `inline/index.ts`. [An example](#add-an-inline-syntax) is below.

### Widgets

A widget extends `BaseWidget`, and gets what it shows from its constructor. Only those of tables extend
`WidgetType` directly, as a click in their text has a place of its own. `eq()` compares only this, so that
CodeMirror can keep the element while text before it changes. An element can therefore outlive its widget: event
handlers get the position from the element with `view.posAtDOM()`, and never keep one.

### Tables

CodeMirror only lets a state field replace whole lines, so tables are not among the decorations above.
`tableExtension.ts` parses the document in the same transaction as each change, so [its time counts](#long-and-corrupted-notes).
It replaces each table with a `PandocTableWidget`, except for the pipe tables which `nativeTables` leaves to Obsidian. The other
decorations leave tables alone, as `DocumentLines` has no inline text for their lines.

Whether a table shows its source also depends on the open cell, which `tableCellController` knows. This is an exception to
the rule that a state field only depends on its value and the transaction, as Obsidian also closes cells when no
transaction is possible.

| Modules | Purpose |
| --- | --- |
| `tableExtension`, `tableModel`, `tableLookup` | The state, and how the others get it |
| `tableWidget`, `tableView`, `tableCellView` | The elements, which are updated in place so that an open cell survives edits |
| `tableCellController` | Opens and closes cells, and writes their text to the source |
| `tableCellMapping`, `tableSourceMap` | Positions in a cell, its table, and the document |
| `cellEditorHost`, `editableTable` | Obsidian's editor for cells |
| `tableRenderContext` | What a cell needs of the rest of the note |
| `tableInteractions`, `tableNavigation` | The mouse and keys |
| `tableSource` | The source of a table while it is edited as text |
| `nativeTables` | Pipe tables which Obsidian shows like Pandoc, and keeps |

Obsidian's editor for cells is no public API. `cellEditorHost.ts` describes how it works, and is the only place which
calls it. If an update of Obsidian changes it, a click shows the source of the table instead.

Three habits of Obsidian explain code which looks odd:

- It replaces pipe tables, too. The first of two equal decorations wins, so ours have the highest precedence.
- It delays decorations while a mouse button is down, so tables listen to `click` and not to `mousedown`.
- It handles arrow keys with high precedence, so the keys of tables need the highest.

### Text Styles

`textStyleDecorations.ts` marks the text of a span and hides its brackets. Obsidian takes `[text]` for a link
without a destination, and shows no other syntax in it, so the decorations add that as well. `styledTextScan.ts` keeps the spans apart from
`DocumentScan`, as text styles are also updated while the other decorations wait for the end of an edit.

A decoration of a view plugin must not replace a line break. CodeMirror would not open the note.

## Reading Mode

Obsidian renders a note in *sections*, one for each of its blocks, and calls `processReadingMode()` for each. It only
renders what is near the visible part, and after an edit only the sections whose HTML has changed. So a section is
changed in two ways:

```mermaid
graph TD
    Section[Section which Obsidian rendered] --> Known{Does Obsidian know<br>the blocks in it?}
    Known -- yes --> Steps["pipeline/elementPipeline.ts<br>changes its HTML"]
    Known -- no --> Blocks["source-blocks/<br>renders them again from the source"]
    Blocks --> Parts["Also in elementPipeline.ts:<br>the steps for a part of the source"]
```

`ReadingModeContext` has what is known about an element: its lines in the note, if it is a section, and the
[models](#models-of-a-document) of the note.

Embedded notes, PDFs, and other elements without a section do not come with their source. If `needsSource()` in `processor.ts` finds
syntax in them which needs the note, `addSource()` reads the file. New syntax with numbers has to be added to both.

### Changing What Obsidian Rendered

`processElement()` takes the `ELEMENT_STEPS` in their order, which the comments there explain. One of them shows the
`INLINE_SYNTAX`, which finds text to replace in the text nodes of a paragraph. Each step belongs to a folder in
`features/`. The one for fenced divs only registers a section: `DivPreview` moves its content into the divs after all steps,
once Obsidian has rendered the other sections of the same pass.

What is rendered from the source goes through fewer steps, as its blocks are known already: `createTextProcessor()` and
`createCellProcessor()` have those. A new step may have to be added there, too.

Obsidian does not tell which characters had a backslash before them, so the first step marks those by comparing the text with
the source.

### Rendering Blocks From The Source

Obsidian takes tables, definitions, and most ordered lists of Pandoc for paragraphs, code, or other lists, and splits them into
sections in the wrong places. Changing the HTML back is not possible, so `source-blocks/` renders them anew:

1. `parsedSource.ts` finds the blocks of a note, once per version. `sourceBlocks.ts` describes those which Obsidian does not
   know, and `obsidianSource.ts` rewrites lines which it reads differently, such as `2. x` after text.
2. `BlockPreview` has the sections of one preview. `blockRegions.ts` tells which of them share the lines of a block.
3. `RegionRenderer` empties these sections, and shows the block in the last one. By then Obsidian has rendered all of
   them, but not measured their height.
4. `SourceBlockRenderer` creates the element. Obsidian's Markdown renderer gets the source with a placeholder for each block,
   and the content of the blocks is rendered the same way, so that any block can be in any other one.
   Each call of this renderer takes time, so [join texts](#long-and-corrupted-notes).

A PDF has no sections, and neither have the notes which are embedded in it. `staticDocument.ts` renders them again from their files.

Fenced divs which are in no quote or list are different, as rendering a long div anew would take too long. `features/fenced-divs/`
moves the content of their sections into the div, and `utils/sectionContent.ts` keeps track of what belongs to which section.

### After An Edit

A new number changes sections which Obsidian does not render again. `refreshReadingPreviews()` is called when Obsidian has
changed a file or the layout, and updates what is shown:

| Module | Updates |
| --- | --- |
| `source-blocks/blockPreview.ts` | Blocks, after an edit which left the HTML of Obsidian as it was |
| `features/fenced-divs/divPreviews.ts` | Which sections are in which div |
| `features/example-lists/examplePreviews.ts`, `features/custom-labels/labelPreviews.ts` | Numbers, and references to them. Both use `NumberedPreviews` |
| `features/unordered-lists/markerPreviews.ts` | The classes of list markers |

`utils/previewSections.ts` is the only place which reads the sections of Obsidian's renderer, which is no public API.

## Editor Extensions

[List editing](list-editing.md) has the rules of the keys, and its examples are run as tests. A key goes through these
steps in `listAutocompletion/`, except for Shift+Enter, which only adds a line:

1. `handlers/` find the item at the cursor with `listChunk.ts`, which parses the lines between two blank ones into a tree.
2. They decide which lines to change. `targetMarkerType.ts` chooses the marker at a new depth, and `renumbering.ts`
   numbers the siblings.
3. `listEdit.ts` dispatches the difference as one transaction, and restores the lines which Obsidian renumbers in it.

`pandocFormatting.ts` has the commands which check and format a note, and `suggestions/` the suggestions for references.

## List Panel

`ListPanelView` shows the tabs, and a module in `views/panels/modules/` lists what the active note has of one syntax. A
module only describes its items (`createItems()`). `BasePanelModule` reads the note once per change, resolves the
references, and calls `StructuredPanelCollection`, which updates the elements in place, so that expanded items stay
expanded.

## Settings And State

`shared/types/settingsTypes.ts` defines the settings with their defaults, and `core/settings.ts` the settings tab.
`normalizeSettings()` completes and migrates saved ones. Ask `isSyntaxFeatureEnabled()` whether syntax is on, which also has an
answer for settings without all switches. `plugin.settings` stays the same object as long as the plugin runs.

`pluginStateManager` knows the modes of all open notes, and passes the models of a note from Live Preview to what
Obsidian renders in the editor as in Reading mode, such as callouts and hover previews. It forgets a note which has no view
any more.

## Rules

### Long And Corrupted Notes

A note can be very long, or a corrupted file which opens thousands of brackets, comments, or blocks and closes none of
them. The time for each step may only grow with the size of what it handles:

- **Read a document once per version.** Use the [models](#models-of-a-document).
- **Remember a search without a result.** `LineSearch`, `TextSearch`, and `BracketReader` find the end of something, and do not
  search twice.
- **Read elements once for all items.** Do not query the document for each item.
- **Ask Obsidian to render rarely.** Each call of its Markdown renderer takes about 0.35 ms, however short the text is.
  Join texts, as `TableContentRenderer` does with the cells of a table.
- **Limit nesting.** Recursive code stops at 100 levels (`MAX_BRACKET_DEPTH`, `MAX_CONTAINER_DEPTH`), and leaves deeper content
  to Obsidian.
- **Limit elements.** Live Preview replaces at most 1,000 matches in a line.
- **Limit observers.** A `MutationObserver` for the whole page gets all of its changes, so all who need one share it, and it is
  disconnected when nobody waits.
- **Collect changes to many nodes** with `changeManyNodes()`, and `Range` objects before changing the DOM. The browser updates the
  layout and all ranges after each change.

`tests/unit/shared/corruptedDocuments.spec.ts` and the specs called `long*.spec.ts` check this.

### Errors

CodeMirror removes a view plugin after an error, with all that it shows, and an error in a state field makes it drop the edit. So the
work of both goes into `withErrorBoundary()`, which reports the error and returns a fallback. Do not catch errors elsewhere, unless you can
handle them.

### Code

- Imports are in the order: external, types, constants, patterns, utilities, others.
- Try to keep files below 500 lines and functions below 50, but not at the expense of clear code.
- No unused code. `npm run typecheck` reports unused variables, parameters, imports, and private members, but neither exports nor
  public methods which nobody uses. Search for those when you remove a use of them.

## How To

### Add an inline syntax

1. [Add a switch](#add-a-setting) for it.
2. Put what finds it in a text into `shared/inline/`, so that both modes use the same rule.
3. Live Preview: write an `InlineMatcher`, and add it to `INLINE_MATCHERS`. `inline/smartDashes.ts` is a short example. If
   Obsidian needs to know the text, use a widget from `widgets/`.
4. Reading mode: write an `InlineSyntax`, and add it to `INLINE_SYNTAX` in `pipeline/elementPipeline.ts`.
   `features/smart-dashes/smartDashes.ts` is a short example. If the result has text which could be read as syntax again, add its
   class to `SKIP_SELECTOR` in `inline/inlineReplacement.ts`. If the result depends on the rest of the note, also
   [update it after an edit](#update-numbers-in-reading-mode).
5. Cells of tables are rendered from their source, by `TableContentRenderer` for both modes. In Reading mode their text goes through
   `INLINE_SYNTAX` as well, and in Live Preview too, as Obsidian calls the post-processor for them. Only what depends on the note needs
   more: add it to `TableRenderContext`, fill it for both modes, and add it to `getRenderKey()`, or cells stay as they were.
6. Test both. `showLivePreview('a -- b')` in `tests/helpers/livePreview.ts` gets what the decorations show, without text styles and
   tables.
7. Add it to the [syntax reference](syntax-reference.md), and if exports should have it, to `lua_filter/`.

### Add a block syntax

1. [Add a switch](#add-a-setting) for it, and to `createBlockOptions()` if it changes how Pandoc reads the note.
   If only the plugin shows it, add the switch to `PandocBlockOptions` and not to `PandocReaderOptions`: the walker reports all
   blocks, and who shows them checks the switch.
2. `walkPandocBlocks()`: add a reader to `blockReaders`, whose order is that of Pandoc, unless there is one already. It returns the
   line after the block, or null. Give the block a `PandocBlockKind`, as visitors only see `other` without one. If it has
   blocks inside, walk them as a container, like `readQuote()`. Compare it with Pandoc in
   `tests/integration/pipeline/pandocBlockOracle.spec.ts`.
3. If something can refer to it or it has a number, add a [model](#models-of-a-document), and keep it in `DocumentScan`.
4. Live Preview: if its lines stay lines, let `DocumentLines` tell what they are, and write a `LineDecorator`.
   `lines/definitions.ts` is an example. If an element replaces them, it needs a state field like that of tables.
5. Reading mode: describe it as a content of `PlacedBlock` in `source-blocks/sourceBlocks.ts`, find it in `BlockFinder`, let the
   quick check `mayContainBlocks()` know its first characters, and render it in `SourceBlockRenderer.renderBlock()`. This also shows it in
   quotes, lists, footnotes, embeds, and PDFs. If it has a number or refers to one, also
   [update it after an edit](#update-numbers-in-reading-mode).
6. Cells of grid tables: `shared/tables/cellSource.ts` finds the blocks in them, and `renderNestedBlock()` in
   `TableContentRenderer` creates their elements, for both modes. `shared/document/containedBlocks.ts` has what this shares with
   `BlockFinder`: the outermost divs, and the choice of the blocks which are not in others.
7. Add it to the [syntax reference](syntax-reference.md), and if exports should have it, to `lua_filter/`.

### Add a list marker

1. [Add a switch](#add-a-setting) for it.
2. `shared/lists/markerPatterns.ts` has the patterns of ordered markers: `ORDERED_MARKER` for those
   with a numeral, and `ANY_ORDERED_MARKER` also for `#.` and `(@a)`. `parsePandocListMarker()` in `pandocListMarkers.ts` reads the
   marker at the start of a line for `walkPandocBlocks()`, with its style and number. Compare it with Pandoc in
   `tests/integration/pipeline/pandocBlockOracle.spec.ts`.
3. A new style of numbers also needs its numerals in `numerals.ts`, its `OrderedListMarkerStyle` in `shared/types/orderedListTypes.ts`,
   and its text in `formatOrderedListMarker()`.
4. Live Preview: write a `LineDecorator`, or extend the one in `lines/orderedLists.ts`.
5. Reading mode: `ListFinder` in `features/extended-lists/sourceLists.ts` finds the lists which Obsidian does not know, if
   the quick check `mayContainExtendedLists()`, which is made from `ANY_ORDERED_MARKER`, finds a marker in the note, and `listElement.ts` creates them. Their styles are in `styles.css`.
6. Keys: add the marker to `EXTENDED_ITEMS` in `listAutocompletion/utils/listItem.ts`, unless `ORDERED_MARKER` has it already, and
   tell in `markerType.ts` what the next item gets. Add an example to [List editing](list-editing.md), which is run as a test.
7. Add it to the [syntax reference](syntax-reference.md), and to `lua_filter/` if Pandoc does not know it.

### Update numbers in Reading mode

Obsidian does not render a section again if only another one has changed, so a number or reference in it would stay old:

1. Create a `NumberedPreviews` (`reading-mode/utils/numberedPreview.ts`) for the feature. `features/example-lists/examplePreviews.ts` is
   an example.
2. Call its `process()` in `processReadingMode()`, before the steps which show the numbers.
3. Add its `refresh()` to the list in `refreshReadingPreviews()`, which is in `reading-mode/processor.ts` as well.
4. Test it with `FakePreview`: edit one section, and look at another one.

### Add a setting

A switch needs three things. A test fails if one of them is missing:

1. its default in `SWITCH_DEFAULTS` in `shared/types/settingsTypes.ts`
2. its name and description in `SETTINGS_UI` in `core/constants.ts`
3. its toggle in `core/settings.ts`

Any other setting needs a field in `PandocExtendedMarkdownSettings`, a default in `DEFAULT_SETTINGS`, and a check of saved
values in `normalizeSettings()`. Describe both in the [syntax reference](syntax-reference.md#settings).
The settings of the export are under `pandocExport`, and have
[their own rules](pandoc-architecture.md#stored-settings).

### Add a panel

1. Add its id to `PanelId`, and its name and tab to `PANELS`, in `shared/types/panelTypes.ts`.
2. Add a module to `views/panels/modules/` which extends `BasePanelModule`, and list it in `PANEL_MODULES` in
   `ListPanelView.ts`. `DefinitionListPanelModule.ts` is a short example.
3. Add its message for notes without items to `MESSAGES`, and its classes to `core/constants/cssConstants.ts`.
4. Add a case to `tests/unit/views/panelItems.spec.ts`, and a row to [List panel](list-panel.md).

### Find a bug

| The note shows … | Look at |
| --- | --- |
| a block which Pandoc does not read, in all views | `walkPandocBlocks()`. Compare with `pandoc -t native` |
| a wrong number or reference in all views | the model in `shared/document/` |
| different numbers in two views | which text each view reads. Live Preview stops at an unclosed code fence, and a view updates a moment after an edit |
| a fenced div in a quote, item, definition, or footnote as source in Live Preview | nothing, it is [meant to be so](fenced-divs.md#where-divs-start-and-end) |
| something wrong in Live Preview only | `DocumentLines`, and then the decorator or matcher |
| something wrong in Reading mode only | whether `findSourceBlocks()` finds the block, and then `SourceBlockRenderer`. For everything else, the step in `ELEMENT_STEPS` |
| something old after an edit in Reading mode | the module in [After An Edit](#after-an-edit) |
| something wrong in exports only | [Finding A Bug](pandoc-architecture.md#finding-a-bug). If the command which the dialog shows is right, `lua_filter/` |
| something wrong in the export dialog | [The Export Dialog](pandoc-architecture.md#the-export-dialog). If both views are wrong, `src/pandoc/core/options/`, else the view |

The folders in `tests/unit/` are those of `src/`. Start with a failing test there, or in
`tests/integration/features/listEditing.spec.ts` for the
keys in lists. `showLivePreview()` and `FakePreview` get what a note shows. See [tests/README.md](../tests/README.md).
