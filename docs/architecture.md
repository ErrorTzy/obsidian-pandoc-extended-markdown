# Pandoc Extended Markdown Plugin Architecture

> Comprehensive technical documentation for the pandoc-extended-markdown plugin. This document helps developers understand existing implementations, debug issues, and extend functionality without duplicating code.

## Table of Contents

1. [Overview](#overview)
2. [Core Architecture](#core-architecture)
3. [Component Inventory](#component-inventory)
4. [Processing Pipeline Details](#processing-pipeline-details)
5. [Implementation Patterns](#implementation-patterns)
6. [Extension Guide](#extension-guide)
7. [Pandoc Export Module](#pandoc-export-module)

## Overview

This plugin extends Obsidian's markdown rendering to support Pandoc's extended syntax. It operates in two distinct modes with shared state management:

- **Live Preview Mode**: Real-time syntax transformation using CodeMirror 6 decorations
- **Reading Mode**: Post-processing of rendered HTML using DOM manipulation

The optional Pandoc export backend is a separate desktop-only module. It is not required for either rendering mode, is disabled by default, and is not registered on mobile.

### Supported Syntax

| Syntax Type | Examples | Implementation |
|-------------|----------|----------------|
| **Fancy Lists** | `A.`, `i.`, `(a)` | FancyListProcessor |
| **Hash Lists** | `#.` auto-numbering | HashListProcessor |
| **Example Lists** | `(@label)` with references | ExampleListProcessor |
| **Custom Labels** | `{::LABEL}` with placeholders | CustomLabelProcessor |
| **Definition Lists** | `: definition`, `~ definition` | DefinitionProcessor |
| **Fenced Divs** | `::: {.theorem #id title="Theorem &"}` or readable `::: Theorem & #id` renders `Theorem 1`; `@id` → `Theorem 1` | FencedDivProcessor + FencedDivReferenceProcessor |
| **Tables** | Pipe, simple, multiline, and grid tables with captions and attributes | pandocTableExtension + TablePreview |
| **Superscript** | `^text^` with escaped spaces | SuperscriptProcessor |
| **Subscript** | `~text~` with escaped spaces | SubscriptProcessor |
| **Smart Dashes** | `--` → en dash, `---` → em dash | SmartDashProcessor |
| **Underline** | `[text]{.underline}`, `[text]{.ul}` | createTextStyleDecorations, TextStyleProcessor |
| **Small Caps** | `[text]{.smallcaps}` | createTextStyleDecorations, TextStyleProcessor |

## Core Architecture

### Design Principles

1. **Two-Phase Processing Pipeline**
   - Phase 1: Structural (block-level) processing
   - Phase 2: Inline (content) processing
   - Clean separation prevents interference between processors

2. **Base Class Hierarchy**
   - `BaseWidget`: Common widget functionality (DOM creation, events, lifecycle)
   - `BaseStructuralProcessor`: Shared structural processor logic (cursor detection, decorations, context)
   - `BasePanelModule`: Shared panel logic (state, updates, rendering)
   - Reduces duplication, ensures consistency

3. **Centralized Configuration**
   - Constants organized in modular structure:
     - `/core/constants.ts`: Main constants and re-export surface
     - `/core/constants/listConstants.ts`: LIST_MARKERS, LIST_TYPES, INDENTATION
     - `/core/constants/cssConstants.ts`: CSS_CLASSES, COMPOSITE_CSS, DECORATION_STYLES
   - All patterns in `ListPatterns` class (`/shared/patterns.ts`)
   - All types in `/shared/types/` directory

4. **State Management**
   - Document-specific: PluginStateManager
   - Processing artifacts: ProcessingContext
   - User preferences: Settings

5. **Feature Flags**
   - Syntax enable/disable state is centralized in `shared/types/settingsTypes.ts`
- `normalizeSettings()` keeps persisted settings consistent and migrates the former inverted `enforcePandocListSpacing` flag to `enableListsWithoutPrecedingBlankline`
   - `isSyntaxFeatureEnabled()` is the shared gate for live preview, reading mode, editor suggestions, autocompletion, and panel visibility
   - Settings UI groups syntax toggles separately from list auto-completion controls and sidebar panel controls
   - Unordered list marker cycling and source-aware marker rendering are separate settings so keyboard behavior and visual styling can be enabled independently
   - Unordered list marker cycling has a configurable nesting-depth order for `-`, `+`, and `*`
   - Ordered list marker cycling is a keyboard-only setting with a configurable context order for supported non-auto ordered markers: decimal, alpha, and roman variants using `.` or `)`

6. **Error Handling**
   - Centralized error handling with `errorHandler.ts`
   - `withErrorBoundary()` for synchronous operations
   - `withAsyncErrorBoundary()` for async operations
   - Consistent error context and recovery patterns

7. **Code Quality Standards**
   - Maximum 400 lines per file
   - Maximum 50 lines per function
   - Import order: External → Types → Constants → Patterns → Utils → Internal
   - All hardcoded values in constants
   - Proper TypeScript types (no `any` without justification)

### Architectural Patterns

| Pattern | Purpose | Implementation |
|---------|---------|----------------|
| **Template Method** | Standardize widget lifecycle | BaseWidget.toDOM() |
| **Strategy** | Select processor per syntax | Processor.canProcess() |
| **Observer** | React to mode changes | StateManager.onModeChange() |
| **Registry** | Extensible content processing | ContentProcessorRegistry |
| **Chain of Responsibility** | Process lines or DOM features sequentially | ProcessingPipeline, ReadingModePipeline |

### Long and Corrupted Notes

A note can be very long, or a corrupted file which opens thousands of brackets, comments, or
blocks and closes none of them. The time for each step may therefore only grow with the size
of what it handles. These rules keep it that way:

- **Read a document once per version.** Obsidian processes each section of a note on its own,
  and Live Preview decorates again whenever the cursor moves. What depends on the whole text
  comes from `DocumentScan` in Live Preview, and from `createDocumentCache()` or
  `createLinesCache()` in Reading mode. The results are shared, so nobody may change them.
- **Remember a search without a result.** Use `LineSearch`, `TextSearch`, `BracketReader`, or
  `getEnvironmentEnds()` to find the end of something, as they do not search twice.
- **Read elements once for all items.** Collect the elements first and look up items in the
  result, instead of querying the document for each item.
- **Ask Obsidian to render rarely.** Each call of its Markdown renderer takes about 0.35 ms,
  however short the text is. Join texts, or keep the result with `readRenderedText()`.
- **Limit nesting.** Recursive code stops at 100 levels, as in `MAX_BRACKET_DEPTH` and
  `MAX_CONTAINER_DEPTH`. Deeper content is left to Obsidian.
- **Limit observers.** A `MutationObserver` for the whole page gets all of its changes, so all
  who need one share it, and it is disconnected when nobody waits anymore.

`tests/unit/shared/corruptedDocuments.spec.ts` and the specs which are called
`longDocuments`, `longLists`, and `longPanels` check these rules.

## Component Inventory

### Live Preview Components

#### Structural Processors (`/live-preview/pipeline/structural/`)

All structural processors extend `BaseStructuralProcessor` which provides:
- `isCursorInMarker()`: Check if cursor is within marker range
- `isInvalidPandocListLine()`: Check whether Pandoc parses a candidate marker as paragraph text
- `createLineDecoration()`: Create standard line decorations
- `createContentMarkDecoration()`: Create content area decorations
- `createMarkerReplacement()`: Create marker replacement widgets
- `createContentRegion()`: Define regions for inline processing
- `setListContext()`: Update list context for continuation detection
- `processStandardList()`: Template method for standard list processing

| Processor | Priority | Purpose | Triggers On | Extends |
|-----------|----------|---------|-------------|---------|

* CustomLabelProcessor is modularized into `/customLabel/` subdirectory for better organization
| **HashListProcessor** | 10 | Auto-number `#.`, `#)`, and `(#)` lists | `ListPatterns.HASH_LIST` | BaseStructuralProcessor |
| **CustomLabelProcessor*** | 15 | Process `{::LABEL}` markers | `^\s*\{::` | StructuralProcessor |
| **FencedDivProcessor** | 18 | Render fenced div open/content/close lines | unindented `:::` with Pandoc-recognized attributes, plus readable shorthand when enabled, at block boundaries | BaseStructuralProcessor |
| **FancyListProcessor** | 20 | Letter/Roman lists | `^\s*[A-Za-z0-9]+[.)]` | BaseStructuralProcessor |
| **DefinitionProcessor** | 20 | Definition list items | `^:\s` or `^~\s` | StructuralProcessor |
| **ExampleListProcessor** | 30 | Example lists `(@label)` | `^\s*\(@` | BaseStructuralProcessor |
| **StandardListProcessor** | 25 | Adds source-marker classes to standard unordered lists when distinct marker rendering is enabled while preserving native rendering | `^\s*[-*+]\s+` | StructuralProcessor |
| **ListContinuationProcessor** | 100 | Indented continuations | Indented non-empty lines | StructuralProcessor |

Fancy, hash, and example structural processors recognize Pandoc task modifiers
after their base marker. They render the checkbox with Obsidian's native task
classes, attach task state to the editor line, and keep the task prefix outside
inline content regions. Native unordered and decimal task lists remain owned by
Obsidian. A validator-rejected marker suppresses list-specific decoration only;
the rest of the structural and inline pipeline still runs so fenced-div and
other container processors preserve that line as ordinary content.

Live Preview also registers `fencedDivDragExtension`, a small CodeMirror view
plugin that listens for left-button drags that begin on a fenced-div rail and
moves the matching source block as whole lines. It is intentionally separate
from `FencedDivProcessor`, which remains responsible only for parsing and
decorations.

#### Tables (`/live-preview/tables/`)

CodeMirror accepts decorations which replace whole lines only from a state
field, so `pandocTableExtension` is separate from the viewport-based pipeline.
Its field parses the document after each change and replaces every table with a
`PandocTableWidget`. A table stays rendered while one of its cells is edited, and
shows its styled source lines on request or while its text is being written.

| Module | Purpose |
|--------|---------|
| **tableExtension** | State field, decorations, and the `renderedTableLines` facet |
| **nativeTables** | Finds pipe tables which Obsidian shows like Pandoc, and leaves them to its table editor |
| **tableModel** | Facet, annotation, and effect which the other modules share |
| **tableWidget**, **tableView**, **tableCellView** | The widget and its elements, which are updated in place so that an open cell survives edits |
| **tableCellController** | Opens and closes cells, writes their text to the source, and follows other changes such as undo |
| **tableCellMapping**, **tableSourceMap** | Map text, selections, and changes between a cell, its table, and the document |
| **cellEditorHost**, **editableTable** | Boundary to Obsidian's cell editor, and the adapters which present a Pandoc table to it |
| **tableRenderContext** | Collects parser options, link definitions, footnotes, and references for a table |
| **tableInteractions** | Handles clicks on source lines, and opens internal links |
| **tableNavigation** | Keys in cells, and arrow keys which enter tables and reach dashed lines |
| **tableSource** | Shows literal source while editing, by undoing inline replacements of other extensions |

Three details of Obsidian matter here:

- Its own table widget replaces pipe tables as well. The first of two equal
  ranges wins, so the field has the highest precedence. The cells of these pipe
  tables are edited in place like those of any other table. The widget only steps
  aside when the source is requested, and Obsidian then shows its own table editor
  instead of plain source lines.
- It postpones decoration updates while a mouse button is down. Table clicks are
  therefore handled on `click` rather than `mousedown`.
- It handles the arrow keys at high precedence, so the table keymap needs the
  highest.

Editing a cell in place reuses the nested editor of Obsidian's own tables, which
is not a public API:

- `getCellEditorHost()` checks for its methods. Without them, a click shows the
  source of the table instead.
- The nested editor only talks to `EditableTable`, never to the document. The
  controller turns its text into an edit with the `cellEdit` annotation.
- Changes of the main editor inside an open cell, such as those of formatting
  commands, are redirected to the cell by a transaction filter. Written directly
  to the source, they could misalign a column.
- Obsidian keeps a hidden table object for each pipe table, which would open its
  own cell on any change. `reserveCellEditor()` prevents this while a cell is open.

The field parses the whole document in the same transaction as each change, whereas
the pipeline waits until typing pauses for 100 ms. Every keystroke therefore takes time
in proportion to the length of the note, about 10 ms for 10,000 lines on a desktop
computer. To keep it proportional, nothing which runs for each table may read the
document again:

- `parseTableDocument()` reads the document once for all tables.
- `TableRenderContextFactory` scans for references and counts footnotes only if a
  table needs it, and then once for all tables. `createNoteCounter()` in
  `/shared/tables/documentTables` does the latter for both modes.
- `getUsedLinkDefinitions()` looks up the labels in a table instead of searching the
  table for the label of each definition.
- Changes of the selection reuse the parsed tables.

The pipeline receives the lines in `renderedTableLines` and skips them, as their
text is not ordinary Markdown. Only processors with `decoratesTableLines`, such as
`FencedDivProcessor`, still style them.

#### Inline Processors (`/live-preview/pipeline/inline/`)

| Processor | Priority | Processes | Regions |
|-----------|----------|-----------|---------|
| **ExampleReferenceProcessor** | 10 | `(@ref)` → `(number)`, `@ref` → `number` | list-content, definition-content |
| **FencedDivReferenceProcessor** | 12 | `@id` → fenced-div `referenceText` such as `Proposition 1` or `Warning`, also in citations with other text such as `[see @a; @b, p. 3]`, whose source is shown as a whole at the cursor. Obsidian styles their text like that of links, as it is in brackets, so it gets the class of styled text and its formatting marks are hidden | normal, fenced-div-content, list-content, definition-content |
| **SuperscriptProcessor** | 20 | `^text^` → superscript | list-content, definition-content |
| **SubscriptProcessor** | 20 | `~text~` → subscript | list-content, definition-content |
| **SmartDashProcessor** | 35 | Pandoc smart dash runs: `--` → en dash and `---` → em dash; longer runs are consumed greedily as triples, then doubles, with a final single hyphen preserved | normal, fenced-div-content, list-content, definition-content |
| **CustomLabelReferenceProcessor** | 40 | `{::ref}` → processed | list-content, definition-content |

The browser needs long for a line with thousands of elements. If a line has more than 1,000
matches (`MAX_INLINE_MATCHES_PER_LINE`), only the first 1,000 visible ones are replaced.

#### Text Styles (`/live-preview/textStyles/`)

Underlined text and small caps enclose other syntax, and can continue on the next line.
They are therefore not inline processors, whose matches replace text of one line and
cannot overlap. The view plugin keeps their decorations in a second set with the lowest
precedence, and rebuilds and maps both sets together.

| Module | Purpose |
|--------|---------|
| **textStyleDecorations** | Marks the text of each visible span and hides its delimiters, unless a selection touches the span |
| **textStyleLinks** | Opens links in styled text which Obsidian does not recognize |
| **renderedContent** | Styles text in callouts and in cells of Obsidian's own tables, from the Markdown post-processor |

- `scanStyledText()` in `/live-preview/scanners/` finds the spans of the whole document
  once per version of the document. `/shared/textStyles/` does the parsing.
- Obsidian reads `[text]` as a link without a destination. Within it, Obsidian neither
  hides formatting characters nor recognizes math and links. The decorations add what is
  missing, and `styles.css` removes the link color. `hmd-barelink` tokens tell where.
- Spans which start in a token for code blocks or math stay as source, as Obsidian ends
  some of these blocks later than Pandoc does.
- Math over several lines stays as source, too. CodeMirror does not open a note in which a
  view plugin replaces a line break, so no decoration here may cross one.
- An error in a view plugin ends all rendering of this plugin in the editor.
  `scanStyledText()` therefore reports a document which it cannot parse, and shows its source.
- `STYLED_EXEMPT` marks visible source in styled text, whose case matters, and inline
  notes, which Pandoc moves out of the text. Neither is in small caps, nor is math.
- Superscripts and subscripts replace their text with a widget, so `findScriptMatches()`
  lets them contain whole spans, and the widget adds the elements of the styles.
- Cells and captions of Pandoc tables get these elements in their Markdown for every style
  in `TableRenderContext.textStyles`. Reading mode does not set it, and styles the
  rendered cell instead, after its other inline syntax.

#### Widgets (`/live-preview/widgets/`)

All widgets extend `BaseWidget` which provides:
- `eq()`: Whether CodeMirror can keep the element of an earlier widget
- `getPosition()`: Where the widget is now
- `toDOM()`: Template method for rendering
- `applyStyles()`: CSS class application
- `setContent()`: Content insertion
- `setupClickHandler()`: Cursor positioning
- `destroy()`: Cleanup with AbortController

`eq()` only compares what a widget shows. If it compared positions, each character which is
typed would replace the elements of all widgets after it. An element can therefore outlive its
widget, and event handlers have to use `getPosition()` instead of a stored position.

| Widget | Extends | Renders |
|--------|---------|---------|
| **FancyListMarkerWidget** | BaseWidget | `A.`, `i.`, `(a)` markers |
| **HashListMarkerWidget** | BaseWidget | Auto-numbered markers |
| **ExampleListMarkerWidget** | BaseWidget | `(@label)` → `(n)` with tooltip |
| **TaskCheckboxWidget** | BaseWidget | Interactive `[ ]`, `[x]`, and `[X]` task modifiers |
| **DuplicateExampleLabelWidget** | BaseWidget | Error styling for duplicates |
| **CustomLabelMarkerWidget** | BaseWidget | `{::LABEL}` processed markers |
| **CustomLabelPartialWidget** | BaseWidget | Partial label rendering |
| **CustomLabelPlaceholderWidget** | BaseWidget | `#a` → number |
| **CustomLabelProcessedWidget** | BaseWidget | Fully processed labels |
| **CustomLabelInlineNumberWidget** | BaseWidget | Inline number replacements |
| **CustomLabelReferenceWidget** | BaseWidget | `{::ref}` with hover preview |
| **DuplicateCustomLabelWidget** | BaseWidget | Error styling for duplicates |
| **DefinitionBulletWidget** | BaseWidget | Definition list bullets |
| **FencedDivHeaderWidget** | BaseWidget | Fenced div opener placeholder with generated theorem-style title text and optional id tooltip |
| **FencedDivClosingWidget** | BaseWidget | Hidden closing fence placeholder |
| **FencedDivReferenceWidget** | BaseWidget | `@id` → rendered fenced-div reference with hover preview |
| **FencedDivCitationTextWidget** | BaseWidget | Text between references which differs from its source, such as the comma of `@id [p. 3]` |
| **ExampleReferenceWidget** | BaseWidget | `(@ref)` → `(n)` with hover |
| **SuperscriptWidget** | BaseWidget | Superscript formatting |
| **SubscriptWidget** | BaseWidget | Subscript formatting |
| **SmartDashWidget** | BaseWidget | Rendered Pandoc smart dash text |
| **InlineMathWidget** | BaseWidget | Math in styled text |

### Reading Mode Components

Reading mode uses a small processor pipeline around rendered preview DOM. The public entrypoint remains `processReadingMode(element, context, config, app?)`; it builds a `ReadingModeContext` and runs the default registry from `/reading-mode/pipeline/registry.ts`.

#### Pipeline Core (`/reading-mode/pipeline/`)

| File | Purpose |
|------|---------|
| **ReadingModePipeline.ts** | Registers processors and runs enabled processors in priority order |
| **types.ts** | Defines `ReadingModeContext`, `ReadingModeProcessor`, `BlockDomProcessor`, `InlineTextProcessor`, and Obsidian app adapter types |
| **registry.ts** | Builds the default processor set and shared context |
| **shownSource.ts** | Reads the source of embeds and printed notes, which have no section info |

`ReadingModeContext` contains the rendered root element, Obsidian post-processor context, preview section and section info, source path, optional full source, processor config, render context, document counters, app adapter, and source lines used for Pandoc list validation.

#### Tables (`/reading-mode/features/tables/`)

`processReadingMode()` passes every element to `processWithTables()` before the
pipeline. Tables come first because Obsidian has parsed their lines as something
else: a simple table becomes a paragraph, a rule, and another paragraph, each in a
section of its own. These sections must not reach the other processors.

| Module | Purpose |
|--------|---------|
| **processor** | Entry point: chooses between sections, whole notes, and elements without a source |
| **tableSource** | Parses and caches a text as `SourceBlock`s: its tables, and the blocks of `sourceBlocks` |
| **sourceBlocks** | Finds the fenced divs, definition lists, and ordered lists which only their source can show: those in quotes, list items, and footnotes, definition lists which contain tables, ordered lists with further blocks in their items, and all lists of a note without sections |
| **tableRegions** | Maps blocks to the sections which cover their lines, and joins blocks which share a section |
| **tablePreview** | `TablePreview` tracks the sections of one preview, and decides which regions to show |
| **previewSection** | `PreviewSection` keeps what Obsidian rendered while a table takes its place, and restores it |
| **regionRenderer** | `RegionRenderer` shows a region in its last section, wherever a fenced div put the content of that |
| **readingTableRenderer** | Renders blocks, the Markdown around them, and the blocks in that of a fenced div |
| **documentRenderer** | Creates a `ReadingTableRenderer` for whole documents, which also renders definition lists |
| **placeholderSource** | Replaces the lines of blocks with `pre` elements, keeping all line numbers |
| **renderedNotes**, **listItems** | Carry footnote references and the source lines of list items over to new elements |
| **noteTables**, **fragmentTables** | Blocks in footnotes, and in the definitions of the definition list processor |
| **staticTables** | Embedded and printed notes, which Obsidian renders at once and without section info |
| **cellProcessor** | Runs the list and inline processors on the content of a cell, or on the terms and definitions of a list |

- The sections of a table are emptied one by one, and `RegionRenderer` shows the table in
  the last one. This is synchronous, so Obsidian measures the final height right
  after. A promise is only returned for content which loads later, such as embeds:
  when it resolves, Obsidian puts all section elements back in their places.
- A table on its own is placed directly in the section. If it is in a list or quote, or
  next to text, the lines of all its sections are rendered again with placeholders,
  processed by the pipeline, and then completed with the tables.
- A quote or list is a single section, and Obsidian makes paragraphs of the fences and definitions in
  it. They are therefore blocks as well, which `walkPandocBlocks()` finds. A block renders all of its
  lines, so a `SourcePart` with those of a div can contain further blocks, down to any depth. It tells
  where its first line is in the document, for the numbers of examples and the lines of checkboxes.
- `ListFinder` in `extended-lists/sourceLists` finds the ordered lists which Obsidian does not know and
  whose text is not enough. All others are left to `ExtendedListBlockProcessor`. The items of a list
  which are apart from each other are blocks of their own, since the sections of a long list would
  otherwise all be rendered again after an edit. Each part starts with the number of its first item.
- The first lines of a section stay in it if a block starts below them and goes on in the next section,
  as they can have the fence of a div (`TableRegion.sharedSection`).
- The original nodes of a section are kept, and return when its table is gone.
- Obsidian does not render sections whose HTML stays the same, although an edit may
  have moved a column border or removed a caption. `refreshTablePreviews()` runs on
  `layout-change`, and when the metadata of the shown file changes, to compare all
  regions with the current text. It does nothing if the text is the same as in the
  last refresh and no section was rendered since.
- `processWithTables()` tells the fenced divs about every section, as the sections of a table
  never reach their processor.
- `getSectionInfo()` goes through all sections of a note to find one. Calling it for
  every section takes about a second in a note with 10,000 of them, so
  `readSectionPositions()` in `/reading-mode/utils/previewSections` reads the same data from
  the renderer, which is not a public API. `TablePreview` falls back to `getSectionInfo()`
  if there is no such renderer.
- Tables have the class `pem-table`. Where there are no sections, fenced div processing treats
  them, like definition lists, as blocks which it moves into the open div, and does not look
  for fences in them.
- Tables which only Obsidian recognizes are left alone.

#### Text Styles (`/reading-mode/features/text-styles/`)

Obsidian renders `[*a* b]{.smallcaps}` as text with brackets around other elements.
`TextStyleProcessor` replaces the brackets with the elements which Pandoc creates.

| Module | Purpose |
|--------|---------|
| **textStyles** | Styles a section, a whole note, a cell, or a fragment which was rendered again |
| **styledElements** | Replaces HTML such as `<span class="underline">`, and joins adjacent underlined text |
| **sourceSpans** | Finds the spans of a document, and matches them with brackets in rendered text |

- Rendered text does not tell `[a]{.smallcaps}` from `\[a]{.smallcaps}`, and formatting
  changes attributes such as `k="*v*"`. `getSourceSpans()` therefore lists everything in
  the source which looks like a span once it is rendered. `matchSourceSpans()` assigns
  the rendered brackets to it in order, by their letters and digits. Only spans whose
  text the plugin has replaced, as in references, are matched by their attributes alone.
- Without a source, as in some views of other plugins, text is styled by its look.
- An error in a post-processor leaves the whole note empty. `findSourceSpans()` therefore
  reports a document which it cannot parse, whose brackets then stay in the text.
- Footnotes are in a section of their own, whose text is anywhere in the source.
- `renderMarkdownFragment()` renders source again for definition lists, native lists, and
  fenced divs. It writes the elements into the source, so there is nothing to match, and
  `finishStyledFragment()` only has to complete the rendered elements.
- These features compare rendered text with source or with other rendered text, which may
  be styled already. `removeStyleDelimiters()` makes both the same.
- To Pandoc, an HTML span with one of the classes is the same as a bracketed span.
  `styleHtmlSpans()` therefore creates the same elements for it, except in `<pre>`.
- Pandoc joins underlined text without anything in between, whichever syntax it has, but
  neither small caps nor `<u>` tags. `joinUnderlinedText()` runs last and from the end of
  the text, as Pandoc joins inner spans before outer ones, and never does so again.
- Fenced div openings keep brackets in their attributes, as Pandoc does.

##### Escaped Text

Obsidian removes the backslash from `\^a^` or `\--`, so that rendered text looks like syntax.
`EscapedTextProcessor` runs before all other processors. It puts each such character in a
`<span class="pem-escaped-text">`, whose content the inline processors skip.

- `markEscapedText()` (`/shared/textStyles/escapedText.ts`) finds the character by the source.
  Each rendered line belongs to the first line of the source with the same letters and digits
  which is left. A character is marked if it occurs as often between the same two words in
  both. Otherwise the text stays as it is.
- Only the source of the section is read, and only if it has a backslash before a character
  which the plugin can take for syntax. The section of footnotes uses `createDocumentCache()`.
- `.`, `#`, and `)` only matter in the marker of a list. `startsWithEscapedMarker()` keeps
  `\(a) x` in cells and definitions, whose lists are found by their text, from becoming a list.
- Cells, definitions, and fragments which are rendered again are marked by the code which
  renders them, as it knows their source.
- Live Preview reads the source itself, so its processors check for backslashes with
  `isEscaped()`. The cells of tables which Obsidian shows in Live Preview have no known source.

#### Block/DOM Processors (`/reading-mode/pipeline/processors/`)

| Processor | Priority | Purpose |
|-----------|----------|---------|
| **EscapedTextProcessor** | 10 | Marks characters after a backslash, which are no syntax |
| **UnorderedListMarkerProcessor** | 20 | Adds or clears source-marker classes on rendered unordered list items |
| **DefinitionListNormalizationProcessor** | 40 | Schedules delayed normalization/rebuild of rendered definition lists, using full source when available |
| **FencedDivBlockProcessor** | 60 | Tells the preview of a section that its fenced divs may have changed, or schedules the DOM-based rendering if there is none |
| **NativeListSpacingProcessor** | 70 | Reconciles assembled container DOM with Pandoc's `lists_without_preceding_blankline` block behavior |
| **ExtendedListBlockProcessor** | 120 | Preserves existing rendered behavior for hash, fancy, example, and source-backed definition list paragraphs. It leaves lines alone which Pandoc does not take for list items (`getTextMarkerLines()`), and notes without sections, whose lists are rendered from their source. Cells and captions with inline content only have no lists either: their paragraphs start with an empty span (`isInlineParagraph()`) |
| **CustomLabelListProcessor** | 130 | Shows the markers of custom label items, and gives each item in a paragraph its own one. Any label which is left is a reference for the inline processors |
| **InlineTextEngineProcessor** | 300 | Runs registered inline processors through the shared text-node replacement engine |
| **TextStyleProcessor** | 450 | Shows underlined text and small caps, after all processors which match their syntax in single text nodes |

Extended ordered-list rendering emits Pandoc-compatible task item content and
Obsidian task classes. Checkbox inputs carry section-relative source line
metadata so Reading Mode clicks use Obsidian's existing source-toggle handler.
Rendered extended markers are assigned to source lines by their section bounds
and document order before any DOM mutation. The shared validator exposes only
marker candidates reached outside opaque blocks, so duplicate text in fenced
code cannot capture a later rendered list. If a source-backed marker cannot be
located unambiguously, it remains untouched. Validation retains absolute source
indices; only final checkbox metadata is converted to the host block's relative
coordinate. `semanticBlockRenderer.ts` can split a validated trailing hash,
fancy, or example-list suffix from either a paragraph or an existing native
list item. It preserves the paragraph prefix or native item and inserts the
semantic list as a sibling or child, respectively, so extended children are not
flattened into native-parent text.
Before changing either container, `renderedLineProjection.ts` maps every rendered
list line to DOM boundaries and verifies the source marker prefix. It then moves
the existing rendered content into each new list item, preserving images, links, emphasis,
code, and host-rendered math. Unmappable lines leave the original DOM in place.
Task content moves inside the checkbox label, and raw math still uses the math
renderer. The inline pipeline processes moved example-list text while skipping
only generated marker spans. Parenthesized ordered lists use native list-item
markers with the list type and `start` value, keeping markers in the normal
list layout.

`ListBlockValidator` is the shared source-state analyzer for Live Preview and
Reading Mode. `enableListsWithoutPrecedingBlankline` is the direct, positive
representation of Pandoc's `lists_without_preceding_blankline` extension:
`true` targets `markdown+lists_without_preceding_blankline`, and `false` targets
`markdown-lists_without_preceding_blankline`. There is no separate strict-mode
switch. The same setting is passed through native, extended, and definition-list
recognition, including nested lists and container transitions, so disabling it
prevents a recognized list from interrupting an open paragraph wherever Pandoc
does. Paragraph and list state belong to their containers: a
physical blank can end lazy quote membership, whereas a deeper bare quote marker
within a list item can remain literal continuation text. Nested lists and text
following a valid list follow Pandoc's list grammar, not a blanket blank-line
rule. When the extension is enabled, a valid marker which returns from a rejected
deeper quote to the paragraph's container closes that rejected interruption and
is reconsidered as a new list block; when disabled, it remains part of the same
literal paragraph. Indentation is measured in visual columns throughout list parsing,
validation, continuation handling, and editor list structure. A tab advances to
the next four-column tab stop (`4 - column % 4`), rather than always adding four
columns; nested-list ownership is therefore relative to the parsed parent
marker's content column, including wide ordered markers such as `100.`.
The optional installed-Pandoc oracle suite checks both extension states across
block/container prefixes and compares nested-list classification and topology,
including wide ordered markers and mixed space/tab indentation. Pandoc remains a
development oracle rather than a runtime dependency.

The analyzer also recognizes Pandoc block boundaries such as headings, fenced code,
tables, HTML/native divs, fenced divs, line blocks, raw TeX commands, YAML
metadata, and definition lists so paragraph continuation text is not mistaken
for a standalone block. Raw TeX environments and indented multiline backtick
spans remain in paragraph state, as they do in Pandoc; list-looking text inside
those spans is kept opaque to list matching. Fenced-div delimiters establish
container boundaries, while each fenced-div body uses the same list-spacing
state machine as the document root.
Reference definitions are recognized as complete destination/title/attribute
ranges by `pandocReferenceDefinitions`, rather than by a prefix alone.
`pandocRawTexBlocks` uses balanced arguments and Pandoc's inline-command table
(`pandocTexCommandNames`) to distinguish raw blocks from paragraph content.
`PandocBlockEntryWhitespace` models reader-cursor indentation consumed after raw
TeX and at raw HTML body block entries. It does not dedent paragraph or list
continuations; normalized entry lines are returned in the analysis's source map.
Pandoc footnote definitions are projected into independent body regions with
their continuation indentation removed before that same state machine runs.
This keeps the setting effective for both indented and lazy unindented lists in
a note without allowing paragraph state to leak between the note and document.
`PandocListItemContinuations` also records source-owned literal continuations as
structured `literalListContinuations` ranges. Each range carries its parent line,
inclusive source bounds, the exact list-looking marker lines, and whether Pandoc
classifies the range as paragraph or code content. Footnote-body ranges are
projected back to their original document indices before `ListBlockAnalysis` is
returned.

When Obsidian has already emitted native list DOM for a list Pandoc keeps inside
a paragraph, `NativeListSpacingProcessor` escapes only the affected source
markers and renders that source through Obsidian's Markdown renderer. The
replacement is atomic and source-backed, preserving inline markup, task text,
lazy continuations, and every nested marker. Matches are ordered against the
full source and use renderer-derived lead-text signatures, so repeated or
prefix-matching item text cannot redirect a replacement to an earlier valid
list. Indented backtick spans that Obsidian initially materializes as fenced code
are normalized back to inline code during the paragraph render. Replacement
ranges stop at the analyzer's Pandoc block boundary, while an
indented block suffix that Obsidian materialized under the consumed item is retained.
Subtree ownership removes only the quote prefixes shared with the owning item, so
a nested block quote keeps its physical indentation instead of being mistaken for
a root sibling. When the first source-owned suffix block can be matched exactly,
the processor promotes that block and every following source-owned block sibling
intact. Otherwise it renders the complete source-owned subtree, preserving content
without guessing at DOM ownership. A following outer list tail is merged into a
promoted list only when Pandoc keeps both markers in the same group: unordered
markers are compatible, while ordered markers must have the same numeral style and
delimiter. Mixed list kinds and incompatible forms such as `1)` followed by `7.`
remain separate blocks.
Block-quote wrappers that Obsidian creates for a deeper marker inside an outer
Pandoc paragraph are reconciled at the paragraph's actual container depth, and
the excess quote markers remain literal text. DOM cleanup removes only matched
list blocks or an otherwise source-owned quote wrapper; it never consumes the
unmatched siblings between separate list segments. Paragraph replacements own
the exact matched paragraph, not its preview wrapper. Cleanup prunes empty
containers only, retaining unmatched wrapper children. Async replacements
revalidate individual matched item identities after rendering, not just list
or root membership.
For a literal paragraph continuation whose indent remains before its parsed
parent's content column, the processor passes the analyzer's structured range to
`literalContinuationReconciler.ts`. This is marker-width-relative behavior; a
wide ordered marker is one example, not a special case. The reconciler acts only
when an exact intervening host code block matches the source range. It renders
the escaped continuation as inline content, matches the parent and any following
same-list sibling by rendered source signature, and preflights every node before
mutation. The original parent item, following item, and compatible list nodes
are retained; only the matched code block and an emptied split-list wrapper are
removed. If source, topology, or a generation check no longer matches,
reconciliation is a no-op, so unrelated siblings and live event handlers are
never consumed.
Per-preview generations cancel stale asynchronous work after source, mode, or
setting changes. The plain-source fallback is used only when the application
renderer is unavailable. Fenced-div assembly moves a native list together with
its root list block, preserving nested list structure instead of detaching list
items from their container.
Captured fenced-div closings use a source-checked list-prefix split: only the
delimiter is removed, existing item subtrees move together, and a shared outside
list tail retains its original list/item nodes and ordered numbering. Native
list items never enter the paragraph-fragment splitter. Delimiter removal
preflights the entire text suffix before mutating live DOM.
Captured prefixes are matched against renderer-derived source signatures when
the application renderer is available, preserving inline-extension semantics.
Fenced-div coordination awaits actual section assembly, including its deferred
DOM pass, before native-list reconciliation starts.
Lazy quote normalization also runs when the host produced a code block and no
native list items. Whole source-region render signatures identify the owning
quote; only source-matched code blocks, thematic breaks, or excess quote
wrappers are reconciled. Literal quote-prefix restoration inserts text around
the original inline nodes, retaining links, widgets, and event listeners.
Footnote endnote-index lists are excluded from native-list matching; only a
list rooted in a footnote body is eligible. When Obsidian materializes a lazy
footnote list at the document root, its source label and generated reference
target identify the exact footnote item before matched list items are moved.
Strict paragraph demotion then runs inside that item, retaining the endnote
index, footnote item, backlink DOM, unmatched list tails, and event listeners.

Definition-list source parsing uses the same `ListBlockValidator` result and the
current extension setting instead of assuming lenient spacing. It parses
container-normalized source while retaining raw quote depths, which identifies
the Pandoc case where a definition marker joins a term from a lazy container.
Full-source Reading Mode normalization then source-matches the rendered term and
marker candidates before moving the generated definition list into the term's
container. For this cross-container replacement, `normalizer.ts` stores the
original term and marker nodes together with their parents and insertion anchors
in a `WeakMap`. When a later setting/source analysis deactivates the recorded
lazy replacement, it restores those exact nodes rather than reconstructing their
text. If that in-memory restoration is unavailable after a plugin reload, an
exact source/DOM signature can demote a canonical lazy definition list instead.
The cold fallback preflights container ownership before mutation, retains inline
descendants and soft breaks, renders block-valued definitions back to literal
marker text from source, and replaces only the matched list or its exclusive
paragraph so host-wrapper siblings are not consumed. Definition lists inside
native list items are projected relative to the parent marker's content column
and stop at that item's source boundary. Their exact-match reconciliation keeps
the native list and list-item nodes intact, and does not run when the outer list
is rejected by the current `lists_without_preceding_blankline` mode. The
standalone-root optimization is limited to root-container definitions; quoted
definitions are reconciled in place so every blockquote and layout wrapper keeps
its identity and unrelated wrapper children are never discarded. Definition
description bodies are projected relative to their marker's content column.
Definition markers in that owned indentation range become recursive block models,
so `definitionListElement.ts` constructs the same nested `dl` topology as Pandoc for both
root definitions and definitions owned by native list items. Non-definition body
regions are sent to the host renderer as complete Markdown fragments, so mixed
block sequences such as a plain paragraph followed by a nested list stay as sibling
block nodes inside the same `dd` instead of being flattened to text. Definition
bodies are host-rendered inside a synthetic outer list item and then unwrapped;
this preserves the list-item-relative indentation Pandoc assigns to description
content without retaining a synthetic list in the final DOM. At that single host
boundary, soft breaks become collapsible spaces while explicit Markdown/HTML
hard breaks remain `br` elements. Ordered lists and task lists are normalized to
Pandoc's HTML shape (`ol[type]`, `ul.task-list`, and a task `label`) without
replacing the host-rendered inline nodes. The
definition-list reconciliation controller waits for full source when the app is
available and uses generation checks so an older async pass cannot overwrite a
new toggle state. Source-backed definition structures delegate term fragments
and complete description-body fragments to Obsidian's Markdown renderer, rather
than maintaining a partial Markdown parser. Internal fragment targets are marked so this plugin's
own postprocessor does not recursively normalize them; the marker stays on the
temporary wrapper and is not moved into the resulting definition list.

A preview has one reconciliation controller for all of its sections. It runs after every
change of the preview, and Obsidian adds a long note in a hundred parts or more:

- `TimeBudget` lets it use a quarter of the time after the first 200 ms, and otherwise
  delays the next pass by up to 500 ms.
- A pass that finds all lists in place must not change anything. Otherwise its own changes
  start the next one, and it never ends.
- `HostDefinitionLists` renders a list only to insert it, and to learn its text the first time.
- `RenderedDefinitions` and `ElementTexts` read the preview once for all blocks, and match
  their text. It can differ from the source, for example because of an entity or another
  plugin, and a term with a blank line after it has a section of its own, which looks like any
  other paragraph. Blocks are then found by the lines of their sections. In a quote or a printed
  note, `findSeparateBlocks()` looks at the elements next to a definition instead.
- A list only takes sections which have lines of its block, as other text can be the same. It is
  taken back if its section does not have the block anymore, which can be after a change of
  another section. An embedded note has its own lists.
- Obsidian only keeps the sections near the visible part in the document. `selectShownBlocks()`
  shows a list as a whole if all of its sections are there, and otherwise item by item.
- A list takes the place of its first section. `emptySection()` empties the others instead of
  removing them, as Obsidian would add them again, and `restoreSection()` puts their content
  back when it is needed. `measureChanged()` then lets Obsidian measure the changed sections,
  without which it leaves room for the old ones or stops showing the rest of the note.
  `markLastList()` marks a list which only has emptied sections after it, so that it leaves no
  room at the end of an embed.
- Math, code, and images have no text in a rendered paragraph. A line with nothing but a
  definition marker is therefore left to the host renderer too, and not converted from its text.
- In a fenced div, a list replaces its own paragraphs only, and not the section of the div. The
  functions in `/reading-mode/utils/sectionContent` find the content of a section there.
- The parts of a list are internal fragments, which the pipeline skips. `hostRenderer.ts` runs
  `createDefinitionProcessors()` on each of them: only the inline processors on a term, and also
  the list processor on a definition, before its line breaks become spaces.
- `DefinitionNotes` puts the footnote references which Obsidian has rendered into the list.
- An embedded or printed note without sections has all of its lists rendered from its source by
  `staticTables`, since Obsidian takes the blocks in a definition for code. No other lines of it
  are definitions, even if they look like some.
- Lists in quotes, list items, and footnotes are blocks of their section, see
  [Tables](#tables-reading-modefeaturestables). `getSectionBlockSets()` leaves them out.
- A definition has the lines from the content column of its marker on (`: a` has those with two
  spaces). Four more columns are those of a code block.

#### Inline Text Processors (`/reading-mode/pipeline/inline/`)

Inline processors report text-node matches and create replacement nodes. They do not walk the DOM themselves; `textReplacementEngine.ts` collects text nodes once, applies shared skip rules, sorts matches, drops overlaps deterministically, and replaces each text node once.

| Processor | Purpose |
|-----------|---------|
| **ExampleReferenceInlineProcessor** | `(@ref)`, `@ref` → resolved example number with tooltip |
| **FencedDivReferenceInlineProcessor** | `@id`, `[see @a; @b]` → numbered fenced-div references with tooltips. A citation can be in several text nodes, and each replaced part keeps its source and the keys it needs, so that it can be restored when a div is removed |
| **SuperscriptInlineProcessor** | `^text^` → `<sup class="pem-superscript">` |
| **SubscriptInlineProcessor** | `~text~` → `<sub class="pem-subscript">` |
| **SmartDashInlineProcessor** | Pandoc smart dash runs: `--` → en dash and `---` → em dash; longer runs use the same greedy conversion as Live Preview |
| **CustomLabelReferenceInlineProcessor** | `{::ref}` → processed custom label reference |

The shared inline walker (`textReplacementEngine.ts`) gives processors each text node along with the text of the whole paragraph around it. It skips code, preformatted blocks, math containers, wikilinks, whose text is no Markdown, already rendered spans, fenced div headers, and plugin-rendered references/markers. Headings have the same inline syntax as other text, but no list items. The name of a note at the start of its PDF is no Markdown (`getPrintedTitle()`).

#### Feature Implementations (`/reading-mode/features/`)

Pipeline processors should orchestrate work only. Feature-specific parsing, rendering, DOM repair, and source matching live under `/reading-mode/features/`, grouped by the syntax they own. New reading-mode behavior should be added as a pipeline processor and registered in `registry.ts`; reusable feature logic belongs in the matching feature folder.

| Feature Folder | Purpose |
|----------------|---------|
| **example-lists/** | Numbers examples and their references, and updates them after edits, see [Example Numbers](#example-numbers) |
| **extended-lists/** | Parses and renders hash, fancy, example, and parsed-line definition-list content. `sourceLists` finds the lists which need their source, and `listElement` creates the elements of all |
| **definition-lists/** | Owns source-backed Pandoc definition-list parsing, rendering, parsed-line adaptation, and DOM normalization |
| **fenced-divs/** | Owns fenced-div scheduling, source-opening validation, DOM candidate splitting, block rendering, label hydration, and reference hydration |
| **custom-labels/** | Owns custom-label list parsing, marker rendering, definition paragraph rendering, and reference replacement |
| **native-lists/** | Reconciles native-list paragraphs and blockquote/footnote container placement without dropping source-backed content or live DOM tails |
| **tables/** | Shows Pandoc tables in place of the sections which Obsidian made of their lines, see [Tables](#tables-reading-modefeaturestables) |
| **super-sub/** | Provides the legacy whole-element superscript/subscript processor used by focused tests and compatibility paths |
| **text-styles/** | Shows underlined text and small caps in place of their brackets, see [Text Styles](#text-styles-reading-modefeaturestext-styles) |
| **unordered-lists/** | Styles unordered list items by their source markers, see [List Markers](#list-markers) |

Definition-list file names describe their data flow:

| File | Purpose |
|------|---------|
| **sourceRenderer.ts** | Renders the source blocks which `definitionListParser` in `/shared/utils/` finds, and surrounding paragraph content |
| **hostRenderer.ts** | Builds definition-list structure while rendering arbitrary inline fragments through Obsidian |
| **definitionNotes.ts** | Carries footnote references over to a list, as its parts are rendered without the footnotes |
| **definitionSignature.ts** | Builds normalized source/DOM signatures for deterministic candidate matching without coupling matching rules to DOM mutation |
| **definitionTextMatcher.ts** | Compares source-backed definition text with rendered DOM without owning candidate selection or mutation |
| **definitionCandidateMatcher.ts** | Finds candidates in lazy containers, and tells whether candidates show a complete block |
| **renderedDefinitions.ts** | Reads the lists and definition paragraphs of a preview once, and finds those of a block |
| **elementTexts.ts** | Index of the elements in a preview by their text, for blocks in native lists and lazy containers |
| **shownDefinitionBlocks.ts** | Selects the blocks and items whose sections are in the document, and remembers inserted lists |
| **emptiedSections.ts** | Empties sections whose content is part of a list in another section, and restores them |
| **definitionBlockLists.ts** | Provides the list and the signature of a block, rendered by Obsidian or from source |
| **inactiveLazyDefinitionDom.ts** | Plans and validates the DOM moves needed to split inactive lazy-container definitions safely |
| **inactiveLazyDefinitionNormalizer.ts** | Reconciles and restores inactive lazy-container definition lists while preserving DOM identity |
| **parsedLineAdapter.ts** | Adapts `ParsedLine[]` blocks into the canonical source-backed renderer |
| **normalizer.ts** | Orchestrates source-backed replacement and delegates candidate matching and lazy-container reconciliation |

Extended-list source/DOM responsibilities are similarly separated:

| File | Purpose |
|------|---------|
| **sourceDataLineResolver.ts** | Maps rendered list lines to validator-approved source coordinates without DOM mutation |
| **sourceBackedCandidate.ts** | Applies source ownership and definition-list boundaries to rendered candidates |
| **semanticBlockRenderer.ts** | Parses and renders semantic list paragraphs after source ownership is resolved |

Native-list files with source/DOM reconciliation responsibilities include:

| File | Purpose |
|------|---------|
| **nativeListDom.ts** | Centralizes direct-item lookup, Obsidian list-wrapper ownership, ordered-item numbering, and safe empty-list cleanup |
| **literalContinuationReconciler.ts** | Repairs source-proven literal paragraph continuations that Obsidian split into code/list blocks while preserving matched list-item identities |
| **sourceOwnedBlockSuffix.ts** | Plans every source-owned list/quote suffix block and its safe promotion or complete-render fallback |

Fenced-div file names describe their ownership:

| File | Purpose |
|------|---------|
| **divPreviews.ts** | One `DivPreview` for all sections of a preview: finds the sections of each div, and shows them again after edits |
| **shownDiv.ts** | `ShownDiv` adds sections to a div one after the other, and can give each one its content back |
| **sourceDivs.ts** | Gets the `DocumentDivs` of a note, which its sections share |
| **sectionSplitter.ts** | Takes the content of a section apart where its fences are |
| **sectionLines.ts**, **renderedLines.ts** | Find the source lines of rendered text, and split text into its lines |
| **staticDivs.ts** | Shows the divs of a note which Obsidian rendered at once, as in a PDF or an embed in one |
| **processor.ts** | Finds divs in rendered text, for elements which are not known to be in a note |
| **candidateDom.ts** | Splits and replaces rendered paragraph/list-item DOM candidates |
| **sourceOpenings.ts** | Validates which rendered openers are allowed by source block boundaries |
| **divContent.ts** | Adds lines to all open divs, and only joins the content of those with a reference |
| **listClosings.ts** | Finds the closing fences after lists in the source, by the words of each list |
| **capturedListSignatures.ts**, **capturedListClosing.ts** | Match closing fences which Obsidian took for list content, and split them off |
| **rendering.ts** | Updates titles, and hydrates labels and references. `fencedDivElement` in `/shared/rendering/` creates the DOM |
| **types.ts** | Shares fenced-div reading-mode implementation types |

An open or embedded note has sections, and Obsidian keeps the element of each one whose HTML
stays the same, with whatever is in it. `DivPreview` therefore shows divs by the lines of the
sections, and not by what is rendered:

- A div is shown in the section where it starts. The others give it their content, but stay where
  they are, as Obsidian puts their elements back. `moveSectionContent()` leaves a comment in front
  of the content, so that `PreviewSections.getSection()` still finds the section of an element, and
  `returnSectionContent()` can put back what is there by then.
- A section with fences is split, and a function which restores its nodes is kept.
- Every section remembers which divs are open after it. After an edit, sections are added again from
  the first one which is new, was rendered again, or has other fences. All divs first return the
  content which they do not keep, as it can be in another div now.
- Divs which share a section are one region. It ends before the first section which Obsidian has not
  rendered yet, and goes on when that is done.
- An edit which only removes a fence renders nothing. `DivPreview` observes the sections, and
  `refreshFencedDivPreviews()` runs for the same events as `refreshTablePreviews()`.
- Divs in quotes, list items, footnotes, and definitions are not shown by `DivPreview`, but with the
  tables. They end with their container. `DocumentDivs` lists them as `contained`, since all divs
  of a note are numbered together, and leaves their fences out of its `shownLines`.
- Titles come from the source, so that they have the right numbers in long notes too. References in
  other sections are updated if the text has changed.
- Obsidian adds the `data-line` of a checkbox to the line of the section which has it now, so it is
  shifted by the lines in between.
- As in Pandoc, an opening does not interrupt a paragraph, a closing fence in an Obsidian comment
  counts, and an open div ends with its note.

A printed note, and the embeds in it, have no sections. `showStaticDivs()` splits all of their blocks
at once in the same way, and matches the fences in the text with those in the source by their order.
Any other element, such as one of a view whose renderer cannot be found, is processed by its rendered
text. There a div which is not closed stays open for what is added later, but only takes what comes
after it.

Every note only has its own divs. An embedded note ends the ones which it leaves open, and is one
block for the note around it.

### Panel Modules (`/views/panels/modules/`)

All panels extend `BasePanelModule` which provides:
- Lifecycle management (activate/deactivate/update)
- State management (containerEl, activeView, abortController, note-local expansion)
- Context building (example labels, custom labels)
- Shared editor focus, source scrolling, highlighting, and clipboard actions
- Base update flow

`StructuredPanelCollection` renders all modules as an accessible `section`
containing an ordered list of article-style items. A `PanelItemSpec` supplies a
stable semantic key, `PanelIdentityPart[]`, a complete-content render callback,
and optional identity/content actions. One `ResizeObserver` measures actual
rendered overflow after asynchronous Markdown rendering and is disconnected
through the base module's abort lifecycle.

A panel is updated while the note is edited, so its items are kept:

- `PanelItemView` shows one item. An update reuses the views of all specs with the same
  `renderedText`, which is the text their content is rendered from, and only renders others.
  `renderMarkdown()` of the base module returns this text together with the callback.
- A callback gets a `Component` which ends with its view. Use it for everything that is
  rendered, as the module itself lives until the panel is closed.
- Long collections are rendered in steps, so that typing is not blocked.

| Module | ID | Identity | Body |
|--------|----|----------|------|
| **ExampleListPanelModule** | example-lists | Complete number and raw label | Example content |
| **CustomLabelPanelModule** | custom-labels | Complete processed label | Custom-label content |
| **DefinitionListPanelModule** | definition-lists | Rendered term | One definition or a multi-definition bullet list |
| **FencedDivPanelModule** | fenced-divs | Block title and citation label | Fenced-div content |
| **FootnotePanelModule** | footnotes | Reference label | Footnote definition |

Shared panel items place identity metadata above a full-width body at every
panel width, so long titles and labels wrap without entering the definition
area. Collapsed bodies retain complete rendered DOM
and constrain only visible height through `--pem-panel-preview-lines` (default
`3`). Overflowing content uses an alpha mask for its bottom fade so it blends
with the active theme's sidebar surface without assuming a background color.
Module-specific legacy class names remain compatibility hooks, but the old
`table`/`tr`/`td` element structure is not preserved.

### Editor Extensions

#### List Autocompletion (`/editor-extensions/listAutocompletion/`)

**Modular architecture for keyboard handling:**

```
listAutocompletion/
├── index.ts               # Main export, combines all handlers
├── types.ts               # All interfaces and types
├── handlers/
│   ├── enterHandler.ts    # Enter key logic
│   ├── tabHandler.ts      # Tab/Shift+Tab logic
│   ├── shiftHandlers.ts   # Shift+Enter logic
│   ├── emptyListHandler.ts    # Empty list handling
│   ├── listItemHandler.ts     # New list item creation
│   └── continuationHandler.ts # Continuation lines
└── utils/
    ├── lineInfo.ts        # Line information utilities
    ├── markerDetection.ts # List marker detection
    ├── standardListStructure.ts # Structural list owner/depth parsing and marker-family resolution
    ├── documentChanges.ts # Minimal text changes for line-oriented edits
    ├── orderedSiblingRenumbering.ts # Ordered sibling renumbering
    ├── listBlockReconciliation.ts # Post-transaction list repair
    └── debugNotice.ts     # Debug notices for failed standard resolution
```

| Component | Purpose | Max Lines |
|-----------|---------|----------|
| **handlers/** | Event-specific keyboard handlers | 135 |
| **utils/** | Reusable utility functions | 83 |
| **types.ts** | All TypeScript interfaces | 52 |
| **index.ts** | Factory function and exports | 23 |

### Shared Components

#### Extractors (`/shared/extractors/`)

| Extractor | Returns | Used By |
|-----------|---------|---------|
| **exampleListExtractor** | ExampleListItem[] | Panels |
| **customLabelExtractor** | CustomLabel[] | Panels, processing |
| **definitionListExtractor** | DefinitionListItem[] | Definition panel |
| **fencedDivExtractor** | FencedDivPanelItem[] | Fenced div panel |
| **footnoteExtractor** | FootnotePanelItem[] | Footnote panel, cursor positioning |

#### List Markers

Obsidian tells the line of each list item relative to the one of its section (`data-line`), also in
quotes, callouts, and footnotes. `applyMarkersOfLines()` reads the marker from that line, and does not
count markers, as the source can have others in code. Items which start on the same line are nested,
and have the markers of that line in turn. `MarkerPreview` reads them again after an edit, as
changing nothing but a marker leaves the HTML of a section as it is, which Obsidian then keeps.

Printed notes, definitions, and table cells have no lines. `applyMarkersOfSource()` pairs their items with
those of their source in order. If the source has more of them, such as in a comment, items are found by
the words of their first lines. Printed footnotes are found by their items, as they are in the order of
their references.

#### Hash Lists

`readHashMarkers()` in `/shared/utils/hashListMarkers` gives items such as `#. x` the markers of
Pandoc: they count within their list and continue the style of its first item. Live Preview shows
them, and does not count by itself, since a list can start before the visible lines. Reading mode
creates `<ol>` elements, which count on their own.

#### Fenced Divs

`DocumentDivs` in `/shared/utils/documentDivs` finds the divs of a whole document like Pandoc, and
gives them their titles, numbers, and labels. All views use it: Live Preview, Reading mode, the
panel, and the suggestions. Live Preview still finds the fences line by line, but shows the title
which the document has for the line. The divs in the cells of a grid table count along with the
others. They are only known by their table and cell (`getInTable()`), and not by a line. The renderer
of a table takes them in reading order for the titles.
`FencedDivExtendedSyntax.lua` counts them in the same order.

#### Example Numbers

`DocumentExamples` in `/shared/utils/exampleNumbers` reads the examples of a whole document and
gives them the numbers of Pandoc. All views use it: Live Preview, Reading mode, the panel, and the
suggestions. Numbers cannot be counted while elements are rendered. Obsidian renders sections in
any order, only those which an edit has changed, and some of them twice, as the hidden editor of a
note in Reading mode also renders its tables and callouts.

- Numbers follow the order of the source. An example with the label of an earlier one has the same
  number, and a reference can be before its example.
- The cells of a grid table have example lists, which count along with the others. The cells of
  other tables, and captions, only have inline content, where `(@a)` is a reference or text.
- In another list or in a definition, an example list has to start with the number one, so that it is
  the first one of the document, or repeats the label of the first example. In an example, `(@b)` is
  always text.

In Reading mode, `readDocumentExamples()` reads a text once for all of its sections, and the
`examples` of a `ReadingModeContext` tell the number of an item by its source line, or by its label
and text if the line is not known (tables, definitions, printed notes). `examplePreviews.ts` updates
the sections which Obsidian keeps after an edit (see `numberedPreview`). The counter and the labels in `pluginStateManager` only
remain for elements whose source cannot be found (`RenderedNumbering`).

The cells of a table in the editor pass the post-processor like any other Markdown. Their elements
come from `createExampleFragment()`, which tells the examples of the cell, so that they neither count
nor register anything. They are no internal fragments, as other syntax in them still has to be processed.

#### Custom Labels

`DocumentLabels` in `/shared/utils/documentLabels` does the same for custom labels. It finds the
items of a document like `CustomLabelList.lua` does, and all views use its numbers.

- An item starts at the beginning of a line of a paragraph, wherever the paragraph is: in lists,
  quotes, fenced divs, definitions, and cells. Lines in code and formulas start none, and neither do
  headings, terms, and verse.
- Placeholders are numbered in the order of the items. Those in a footnote count where the note is
  first referred to.
- `isDefined()` tells whether an item has a label, and `getLabel()` what a reference shows. The
  latter can also be an expression, or another item with more or fewer primes.

In Reading mode, `readDocumentLabels()` reads a text once for all of its sections, and
`labels` of a `ReadingModeContext` has the result. `labelItems.ts` replaces the markers in the text
which Obsidian rendered, so that the rest of an item stays as it is. Markers and references keep
their label in the source as `data-custom-label`, which `labelPreviews.ts` needs to update them after
edits. If the source is not known, the labels are those in the rendered element.

#### Tables (`/shared/tables/`)

These modules parse Pandoc tables without Obsidian, CodeMirror, or Pandoc. They
follow the behavior of Pandoc 3.11 and its `gridtables` 0.1.1.0 library.

| Module | Purpose |
|--------|---------|
| **documentTables** | Entry point: `parseTableDocument()` returns tables, link definitions, and footnote labels; `createNoteCounter()` counts the footnote references before each table |
| **blockWalker** | Finds blocks in the document and its containers, as a table can only start at a block boundary. In a list item, ordered lists have to start with the number one (`/shared/utils/pandocOrderedLists`). Lines in a formula, code, or a tag which goes on from an earlier line start no block (`spanningChunks`). `onInlines` receives every run of inline content, `onListItem` the lines of every list item, and `onHtml` the lines of every HTML tag which starts a block |
| **tableParser** | Tries each enabled table syntax and attaches captions |
| **pipeTable**, **dashTable**, **gridTable**, **gridTrace** | Parsers for pipe, simple and multiline, and grid tables |
| **tableSections** | Clips row and column spans to their section |
| **tableCaption**, **tableAttributes**, **htmlAttributes** | Captions, attributes, and their HTML names |
| **cellSource**, **noteReferences** | Prepare cell Markdown so that a CommonMark renderer produces Pandoc's blocks and line breaks. Tables, fenced divs, and definition lists in a cell become placeholders, which `TableContentRenderer` replaces |
| **fragmentStart** (`/shared/rendering/`) | Writes a rule at the start of a cell, definition, or other fragment as `***`. Obsidian takes `---` there for the start of properties, and `- ---` for a rule |
| **inlineChunks**, **sourceLines**, **textWidth** | Inline spans, line classification, and display width |
| **bracketReader** | Finds the end of brackets, link destinations, and attributes, for captions and [text styles](#text-styles-sharedtextstyles) |

`/shared/tables/editing/` rewrites the source of a table for the new text of a cell:

| Module | Responsibility |
|--------|----------------|
| **tableEditor** | Entry point: `PandocTableEditor` reads and writes cells and captions, and inserts rows |
| **pipeLayout**, **dashLayout**, **gridLayout**, **captionLayout** | Write text into each kind of table, moving as few characters as possible |
| **cellText**, **cellLocation** | Map between the source of a cell and the text which is shown for editing |
| **textWrapping** | Wraps text at the width of a column |

Each candidate is parsed again. It is only used if the edited cell contains the new
text and nothing else changed; otherwise the next one, with more escapes, is tried,
and `null` is returned if none fits. The controller then restores the previous text.

`/shared/rendering/tableRenderer` builds the same markup as Pandoc's HTML writer.
A callback fills the cells. Both modes pass `/shared/rendering/tableContentRenderer`,
which renders cells and captions with Obsidian's `MarkdownRenderer`; Reading mode adds
hooks for footnote references and for the syntax of this plugin. `renderTable()` renders up
to 200 cells in one call. Only cells whose text could affect others, such as those with
footnotes, math, comments, or embeds, are rendered on their own. Cells of pipe and simple tables
only have inline content, so what looks like a list marker is text there. `INLINE_START` in
`inlineParagraphs` tells this to Obsidian and to the post-processor of this plugin. A reference
in the hover previews of the list panel uses it too, as `(@a) x` becomes `(1) x`.
`createTableOptions()` in `/shared/utils/tableOptions` turns settings into parser options.

#### Text Styles (`/shared/textStyles/`)

| Module | Purpose |
|--------|---------|
| **textStyles** | Defines each style with its setting, element, and CSS classes, and reads the styles from the attributes of a span |
| **inlineSpans** | Reads brackets in the order of Pandoc's reader, and returns styled text with the links, wikilinks, math, and inline notes in it |
| **documentSpans** | Applies this to every run of inline content which `blockWalker` finds, and maps the result to document offsets per line |
| **styleElements** | Creates the elements of a span, with its other attributes on an element around them |
| **textStyleMarkup** | Writes these elements into Markdown or plain text |
| **renderedTextStyles** | Puts these elements into rendered content, whose brackets can be in different text nodes |
| **renderedText** | Tells which text Obsidian shows for a source, and where each character comes from |
| **scriptMatches** | Finds superscripts and subscripts which contain whole spans, for both modes |

A span can have several styles, which nest in the order of Pandoc. Only enabled styles
are passed to the parser. `tests/integration/pipeline/pandocTextStyleOracle.spec.ts`
compares it with the installed Pandoc.

The parser runs on the whole document after every edit, and on whatever a corrupted file
contains. `tests/unit/shared/textStyles/longDocuments.spec.ts` checks that this stays fast:

- An unclosed bracket is only recognized at the end of its paragraph. Use one
  `BracketReader` per text, which remembers all ends that it has passed.
- Text in more than `MAX_BRACKET_DEPTH` (100) nested brackets is not searched, as each
  level calls the parser again.
- Use `findLineIndex()` in `/shared/utils/lineStarts` to find the line of an offset,
  instead of reading all lines before it.
- The browser updates every `Range` object whenever the DOM changes. `renderedTextStyles`
  therefore splits text nodes at all delimiters at once, and moves the nodes between them.
  Only spans which overlap other formatting need a range, and all those in an element share it.

#### Utilities (`/shared/utils/`)

| Utility | Purpose | Used For |
|---------|---------|----------|
| **errorHandler** | Centralized error handling | All try-catch blocks |
| **mathRenderer** | LaTeX → Unicode conversion | Panel displays |
| **hoverPopovers** | Hover preview creation | References, tooltips |
| **contentTruncator** | Smart content truncation | Panel displays |
| **fencedDivReferenceMetadata** | Fenced-div title, numbering, and reference metadata | Live Preview, Reading mode, panels, export parity tests |
| **inlineText** | Text of inline Markdown without its markup, for the titles of shorthand openings | Fenced-div parser |
| **listHelpers** | List manipulation | Autocompletion |
| **pandocListMarkers** | Pandoc list-start grammar, ambiguity rules, and safe marker escaping | Shared list block validation and Reading mode source rendering |
| **pandocBlockBoundaries** | Pandoc paragraph-interrupting block, container, table, raw block, reference-definition, and block/inline fence recognition | Shared list block validation and Reading mode source rendering |
| **listBlockValidator** | Tracks Pandoc paragraph/list block state for `lists_without_preceding_blankline` | Live Preview and Reading mode |
| **pandocListItemContinuations** | Tracks nested-list item frames and reports literal paragraph/code continuation ranges in source coordinates | Shared list validation and Reading Mode reconciliation |
| **lineStarts** | Offsets of lines, and the line at an offset | Text styles |
| **lineSearch**, **textSearch** | Find the end of a block or of inline syntax, and remember what is never closed | Scanners of both modes, tables |
| **texEnvironments** | Last `\end` of each TeX environment in a text | Block scanners |
| **blockContent** | Lines of nested blocks, which are kept once and only joined to read them | Fenced divs |
| **documentChanges** | `changeManyNodes()` changes many nodes of an element without a layout for each | Reading mode inline processors, text styles |
| **citations** | Finds and replaces the references to examples and the citations which the Lua filter for fenced divs replaces | References to fenced divs and examples in both modes, hover previews |
| **citationReader** | Reads citations like Pandoc, with the text around their keys and the citations in it. A citation is only replaced if all of its keys are ids of divs. The rules for the shown text are the same as in `show_citation` of `FencedDivExtendedSyntax.lua` | citations |
| **inlineContent** | Reads the text of rendered paragraphs, which can be in many nodes | Reading mode inline processors, text styles |
| **placeholderProcessor** | Process `#a`, `#b` | Custom labels |
| **cursorUtils** | Cursor position calculations | Inline processors |
| **contextUtils** | Reference context building | Inline processors, widgets |

#### Reading Mode Utilities (`/reading-mode/utils/`)

| Utility | Purpose | Used For |
|---------|---------|----------|
| **domUtils** | DOM traversal helpers | Reading mode processors and feature implementations |
| **fragmentRenderer** | Renders source fragments through Obsidian, with the link definitions of their document. `readRenderedText()` keeps their text | Definition lists, native lists, fenced divs |
| **documentCache** | Keeps what was parsed from the last few documents | tables, text styles, definition lists |
| **documentAnalysis** | Lines, list blocks, definition lists, and footnotes of a document, for all of its sections | Block processors |
| **previewSections** | Finds the renderer of a note in a tab, an embed, or a card of a canvas, reads the positions of all its sections at once, and has changed ones measured again | Tables, definition lists, fenced divs |
| **sectionContent** | Moves the content of a section into another one, and finds, replaces, or returns it | Fenced divs, tables, definition lists |
| **movedContentScroll** | Wraps the methods of a preview for scrolling, so that links to headings, search results, and switches of the mode find the lines whose section is empty | Fenced divs |
| **numberedPreview** | Updates what sections show after an edit if its numbers depend on the whole note, as Obsidian only renders changed sections | Example lists, custom labels |
| **previewRefresh** | Updates a feature in all previews of a note after edits for which Obsidian renders nothing | Tables, fenced divs |
| **timeBudget** | Limits the time for work which is repeated after each change | Definition lists, fenced divs |
| **internalFragment** | Marks elements which this plugin renders into, so that its own post-processor skips them | fragmentRenderer, tables |

## Processing Pipeline Details

### Live Preview Processing Flow

#### Phase 0: Context Building
```typescript
1. Code Region Detection
   - Identify code blocks: ```...```
   - Identify inline code: `...`
   - Mark regions to skip

2. Document Scanning
   - Number examples (`DocumentExamples`) → Map<label, number>
   - Number custom labels (`DocumentLabels`) → Map<label, processed>
   - Extract labeled fenced divs, including readable shorthand title templates when enabled → Map<label, reference metadata>
   - Skip code regions

3. Validation (`lists_without_preceding_blankline` parity)
   - Track Pandoc paragraph and native-list boundaries
   - Mark lines that Pandoc keeps as paragraph text

   Steps 1 to 3 are only repeated when the document or the settings change (`DocumentScan`).
   `CodeRegionIndex` then finds the code around a position without reading all regions.

4. State Retrieval
   - Get definition state
   - Get placeholder context

5. Visible Range Planning
   - Intersect CodeMirror `visibleRanges` with the viewport
   - Keep folded/replaced source gaps as disjoint processing and decoration ranges
   - Merge adjacent fragments so inline replacement widgets do not fragment line processing
   - Retain lightweight state priming across skipped gaps for the fenced divs around a line
```

#### Phase 1: Structural Processing
```typescript
For each line in the disjoint visible processing ranges (top to bottom):
  1. Skip if in code block, or if the table extension renders the line
  2. Try processors by priority:
     - HashListProcessor (10)
     - CustomLabelProcessor (15)
     - FencedDivProcessor (18)
     - FancyListProcessor (20)
     - DefinitionProcessor (20)
     - StandardListProcessor (25)
     - ExampleListProcessor (30)
     - ListContinuationProcessor (100)
  3. First matching processor:
     - Creates structural decorations
     - Marks content regions
     - Updates state/counters
     - Can skip further processing
```

#### Phase 2: Inline Processing
```typescript
For each content region from Phase 1:
  1. All processors find matches:
     - ExampleReferenceProcessor
     - FencedDivReferenceProcessor
     - SuperscriptProcessor
     - SubscriptProcessor
     - SmartDashProcessor
     - CustomLabelReferenceProcessor
  2. Filter overlapping matches
  3. Skip matches in code regions
  4. Create decorations for valid matches
  5. Check cursor position (avoid replacing during edit)
```

#### Decoration Assembly
```typescript
1. Combine structural + inline decorations
2. Sort by position
3. Validate document bounds
4. Build RangeSet
5. Return to CodeMirror, with a second set for styled text
```

### Reading Mode Processing Flow

```typescript
1. Obsidian calls processReadingMode(element, context, config, app?)
2. createReadingModeContext() builds one shared context:
   - rendered root element and preview section
   - source path and section info
   - ProcessorConfig and RenderContext
   - document counters and label maps from PluginStateManager
   - source lines for Pandoc list validation
3. readShownSource() reads the file of an embedded or printed note, which has no section
   info, if its text may contain underlined text or small caps
4. processWithTables() replaces the tables, and decides what the pipeline processes:
   - sections without tables go to the pipeline as they are
   - sections of a table are emptied, and the last one shows the table
   - embedded and printed notes with tables are rendered again from their file
   - it returns a promise if some content loads later, which Obsidian waits for
5. createDefaultReadingModePipeline() registers block and inline processors
6. ReadingModePipeline runs enabled processors by priority:
   - source-aware marker classes
   - delayed definition list normalization
   - section-scoped fenced div rendering
   - Pandoc native-list/container reconciliation after fenced-div assembly
   - extended list paragraph rendering
   - custom label items
   - shared inline text replacement
   - underlined text and small caps, whose brackets can be in different text nodes
7. Processors own any required scheduling or source lookup
8. Idempotency is enforced with processed-element state and inline skip rules
```

### State Management Flow

```mermaid
graph TB
    Doc[Document Change] --> Scanner[Scanner]
    Scanner --> SM[StateManager]

    SM --> |Counters| LP[Live Preview]
    SM --> |Counters| RM[Reading Mode]
    SM --> |References| Panels[Panel Views]

    LP --> Decorations
    RM --> DOM
    Panels --> Display

    Mode[Mode Change] --> SM
    SM --> |Clear States| Reset[Reset Counters]
```

## Implementation Patterns

### Pattern 1: Adding a Live Preview List Type

**Already Implemented**: FancyListProcessor, ExampleListProcessor, CustomLabelProcessor

```typescript
// 1. Create processor extending BaseStructuralProcessor
class NewListProcessor extends BaseStructuralProcessor {
    name = 'new-list';
    priority = 25;

    canProcess(line: Line, context: ProcessingContext): boolean {
        // Check your pattern
        return /your-pattern/.test(line.text);
    }

    process(line: Line, context: ProcessingContext): StructuralResult {
        // Option A: Use the template method for standard lists
        const widget = new YourWidget(/* params */);
        return this.processStandardList(
            line, context, markerStart, markerEnd,
            contentStart, widget, 'new-list', listLevel
        );

        // Option B: Custom processing with base methods
        const decorations = [];
        decorations.push(this.createLineDecoration(line));
        if (!this.isCursorInMarker(start, end, context)) {
            decorations.push(this.createMarkerReplacement(start, end, widget));
        }
        // ... etc
    }
}

// 2. Create widget extending BaseWidget
class NewListWidget extends BaseWidget {
    protected applyStyles(element: HTMLElement): void {
        element.className = 'your-classes';
    }

    protected setContent(element: HTMLElement): void {
        // Set your content
    }
}

// 3. Register in extension.ts
pipeline.registerStructuralProcessor(new NewListProcessor());
```

### Pattern 2: Adding Live Preview Inline Syntax

**Already Implemented**: ExampleReferenceProcessor, SuperscriptProcessor

```typescript
// 1. Create inline processor
class NewInlineProcessor implements InlineProcessor {
    supportedRegions = new Set(['list-content', 'definition-content']);

    findMatches(text: string, region: ContentRegion, context: ProcessingContext) {
        // Find your syntax
        // Check cursor position to avoid edit interference
        // See ExampleReferenceProcessor for pattern
    }
}

// 2. Register in extension.ts
pipeline.registerInlineProcessor(new NewInlineProcessor());
```

### Pattern 2b: Adding Reading Mode Syntax

Reading mode has its own processor interface because it works against rendered DOM and partially available source text, not CodeMirror document offsets.

```typescript
// 1. Create a block/DOM processor when the syntax changes structure
class NewReadingBlockProcessor implements BlockDomProcessor {
    name = 'new-reading-block';
    phase = 'block';
    priority = 150;

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableYourFeature !== false;
    }

    process(context: ReadingModeContext): void {
        // Read context.element, context.sectionInfo, context.counters, etc.
        // Own any delayed scheduling here if Obsidian rendering is not settled.
    }
}

// 2. Or create an inline text processor when the syntax replaces text nodes
class NewReadingInlineProcessor implements InlineTextProcessor {
    name = 'new-reading-inline';
    phase = 'inline';
    priority = 350;

    findMatches(text: string, node: Text, context: ReadingModeContext): InlineTextMatch[] {
        // Return non-overlapping candidate ranges relative to this text node.
    }

    createReplacement(match: InlineTextMatch, context: ReadingModeContext): Node {
        // Return a DOM node or nodes. The shared engine handles replacement.
    }
}

// 3. Register in /reading-mode/pipeline/registry.ts
pipeline.registerProcessor(new NewReadingBlockProcessor());

const inlineProcessors = [
    // ...
    new NewReadingInlineProcessor()
];
```

Keep reading-mode processors DOM/source-oriented. Do not port CodeMirror decorations, document offsets, or cursor editing behavior into reading mode.

### Pattern 3: Adding a Panel Module

**Already Implemented**: ExampleListPanelModule, CustomLabelPanelModule

```typescript
// 1. Extend BasePanelModule
class NewPanelModule extends BasePanelModule {
    id = 'new-panel';
    displayName = 'New Panel';
    icon = ICONS.NEW_ICON;

    private data: YourDataType[] = [];

    protected extractData(content: string): void {
        this.data = extractYourData(content);
    }

    protected renderContent(activeView: MarkdownView): void {
        this.renderCollection({
            title: this.displayName,
            items: this.data.map(item => ({
                key: item.semanticIdentity,
                identityParts: [{ text: item.title, kind: 'title' }],
                // Sets renderContent, and renderedText so that unchanged items are kept.
                ...this.renderMarkdown(item.completeMarkdown)
            }))
        });
    }

    protected cleanupModuleData(): void {
        this.data = [];
    }
}

// 2. Register in ListPanelView.ts
const module = new NewPanelModule(this.plugin);
availablePanels.push({...});
```

### Pattern 4: Cross-Reference Processing

**Already Implemented**: Example references, Custom label references

```typescript
// Pattern: Build context → Process references → Update display
1. Extract labels during scanning
2. Build Map<label, value> in context
3. Processors use context to resolve references
4. Panels use context while rendering their complete item bodies
```

### Pattern 5: Modular File Organization

**Already Implemented**: listAutocompletion module, CustomLabelProcessor, reading-mode feature folders

**Pattern for breaking down large files (>400 lines):**

```typescript
// Example 1: listAutocompletion refactoring
// Original: single file with all handlers
// Refactored:
listAutocompletion/
├── index.ts        # Main export
├── types.ts        # Interfaces
├── handlers/       # Event handlers
│   └── *.ts
└── utils/          # Utilities
    └── *.ts

// Example 2: CustomLabelProcessor refactoring
// Original: one large processor
// Refactored:
CustomLabelProcessor.ts  # Main processor
customLabel/
├── types.ts        # Interfaces
├── parser.ts       # Parsing logic
└── decorations.ts  # Decoration creation

// Example 3: reading-mode feature refactoring
// Original: mixed parser/renderer/normalizer files
// Refactored:
reading-mode/
├── pipeline/       # Orchestration and inline engine
├── features/       # Feature-owned implementation modules
└── utils/          # Shared DOM utilities
```

**Refactoring Techniques Applied:**
- **Extract Method**: Break large functions into smaller focused ones
- **Extract Module**: Move related functions to separate files
- **Single Responsibility**: Each file has one clear purpose
- **Preserve Behavior**: All tests pass after refactoring

### Pattern 6: Error Handling

**Standard Pattern**: Use centralized error handling utilities

```typescript
// For synchronous operations
import { withErrorBoundary } from '../shared/utils/errorHandler';

function myFunction() {
    return withErrorBoundary(() => {
        // Your code here
        return result;
    }, fallbackValue, 'operation context');
}

// For asynchronous operations
import { withAsyncErrorBoundary } from '../shared/utils/errorHandler';

async function myAsyncFunction() {
    return await withAsyncErrorBoundary(async () => {
        // Your async code here
        return await result;
    }, fallbackValue, 'async operation context');
}
```

## Extension Guide

### Where to Add Features

| Feature Type | Location | Extend/Implement | Register In |
|--------------|----------|------------------|-------------|
| Live preview list syntax | `/live-preview/pipeline/structural/` | StructuralProcessor | extension.ts |
| Live preview inline formatting | `/live-preview/pipeline/inline/` | InlineProcessor | extension.ts |
| Live preview reference type | `/live-preview/pipeline/inline/` | InlineProcessor | extension.ts |
| Widget display | `/live-preview/widgets/` | BaseWidget | Used by processor |
| Panel content | `/views/panels/modules/` | BasePanelModule | ListPanelView.ts |
| Data extraction | `/shared/extractors/` | Function | Used by panels |
| Reading mode block behavior | `/reading-mode/pipeline/processors/` | BlockDomProcessor | reading-mode/pipeline/registry.ts |
| Reading mode inline behavior | `/reading-mode/pipeline/inline/` | InlineTextProcessor | reading-mode/pipeline/registry.ts |

### Common Tasks

#### Task: Support a New List Marker Style
1. Check `FancyListProcessor` - it likely already handles it
2. If not, add pattern to `ListPatterns.FANCY_LIST`
3. Gate it through `isSyntaxFeatureEnabled()` if it should be user-toggleable
4. Test with `tests/unit/processors/structural/FancyListProcessor.spec.ts`

#### Task: Add Hover Preview to Something
1. Use `setupRenderedHoverPreview()` from `hoverPopovers.ts`
2. Pass context with label maps
3. See `CustomLabelReferenceWidget` for example

#### Task: Process Content with Math
1. Use `renderContentWithMath()` from `views/panels/utils/viewInteractions.ts`
2. It handles markdown, math, and references and returns the rendering promise
3. Await or return that promise before measuring rendered layout
4. See panel modules for examples

#### Task: Add New Panel Tab
1. Extend `BasePanelModule`
2. Implement `extractData()` and map data to `PanelItemSpec` entries, with `renderMarkdown()`
   for their content
3. Register in `ListPanelView.initializePanels()`
4. Add icon to `constants.ts`

---

## Quick Reference

### File Map
```
/core/main.ts           → Plugin entry, lifecycle
/core/settings.ts       → User preferences
/core/state/            → State management
/core/constants.ts      → Constants aggregate and re-export surface
/core/constants/        → Split constant modules
  listConstants.ts      → List markers, types, indentation
  cssConstants.ts       → CSS classes, styles
/editor-extensions/     → Editor enhancements
  /listAutocompletion/  → Modular keyboard handlers
    /handlers/          → Event-specific handlers
    /utils/             → Shared utilities
  /suggestions/         → Autocomplete suggestions
/live-preview/          → CodeMirror integration
  /pipeline/            → Two-phase processing
    /structural/        → Structural processors
      customLabel/      → CustomLabelProcessor modules
    /inline/           → Inline processors
  /tables/              → Table widgets, source view, and editing
  /textStyles/          → Decorations and links of underlined text and small caps
  /widgets/             → DOM decorations
/reading-mode/          → Post-processing
  /pipeline/            → DOM/source processor pipeline
    /processors/        → Block and orchestration processors
    /inline/            → Inline text processors and replacement engine
  /features/            → Feature-owned parsing, rendering, DOM repair, and source matching
    /tables/            → Tables in sections, embeds, printed notes, definitions, and footnotes
    /text-styles/       → Underlined text and small caps in rendered content
  /utils/               → DOM utilities
/views/panels/          → Sidebar panels
/pandoc/                → Optional desktop-only Pandoc export backend
/shared/                → Cross-mode utilities
  /tables/              → Pandoc table parsers
  /textStyles/          → Styled span parser and markup
  /utils/               → Shared utilities
  /patterns.ts          → All regex patterns
```

### Key Interfaces
```typescript
interface StructuralProcessor {
    canProcess(line: Line, context: ProcessingContext): boolean;
    process(line: Line, context: ProcessingContext): StructuralResult;
}

interface InlineProcessor {
    findMatches(text: string, region: ContentRegion, context: ProcessingContext): InlineMatch[];
    createDecoration(match: InlineMatch, context: ProcessingContext): Decoration;
}

interface PanelModule {
    onActivate(containerEl: HTMLElement, activeView: MarkdownView | null): void;
    onUpdate(activeView: MarkdownView | null): void;
}

interface ReadingModeProcessor {
    name: string;
    phase: 'setup' | 'block' | 'inline' | 'cleanup';
    priority: number;
    isEnabled?(context: ReadingModeContext): boolean;
    process(context: ReadingModeContext): void;
}

interface InlineTextProcessor extends ReadingModeProcessor {
    phase: 'inline';
    findMatches(text: string, node: Text, context: ReadingModeContext): InlineTextMatch[];
    createReplacement(match: InlineTextMatch, context: ReadingModeContext): Node | Node[];
}
```

### Testing
- **Unit tests**: `/tests/unit/` - Mock `obsidian`, but use the real CodeMirror packages, with the helpers in `/tests/helpers/codemirror.ts`
- **Integration tests**: `/tests/integration/` - Component interaction
- **E2E tests**: `/tests/e2e/` - Real Obsidian environment
- **Pandoc table fixture**: `/tests/fixtures/pandocTables.txt` - Documents with the tables Pandoc made of them. `pandocTables.spec.ts` compares the parsers with this recording, and `pandocTableOracle.spec.ts` compares them with the installed Pandoc, if there is one. `pandocTablesReadingMode.e2e.ts` compares the complete DOM of the same documents in Reading mode with the installed Pandoc.

## Pandoc Export Module

The Pandoc export backend lives in `/src/pandoc/` and is intentionally isolated from the Live Preview and Reading mode pipelines. Existing rendering features must keep working when Pandoc is missing, the export setting is disabled, or the plugin is running on mobile.

For the current layer design, export flow, preview registries, and development guide, see [Pandoc Module Architecture](pandoc-architecture.md).

### Runtime Boundaries

- Commands are registered only when `Platform.isDesktop` is true.
- Settings are normalized under `settings.pandocExport`, so missing export settings do not affect rendering defaults.
- Node, Electron, and filesystem APIs are loaded lazily through the Pandoc module.
- Pandoc profiles build argument arrays and execute without shell-string construction.
- Raw shell strings are restricted to advanced custom profiles with `type: "custom"` and `shell: true`.
- Post-export open/reveal actions are best-effort and must not turn a successful conversion into a failed export.

### Module Map

| File | Responsibility |
| --- | --- |
| `PandocService.ts` | Low-level process runner, version check, and conversion API. |
| `PandocExportManager.ts` | Export orchestration, profile selection, overwrite handling, settings persistence, and post-export actions. |
| `ExportModal.ts` | Desktop export dialog for profile, output path, overwrite, and extra args. |
| `registerPandocCommands.ts` | Desktop-gated command and file-menu registration. |
| `defaultProfiles.ts` | Built-in profile list and default export settings. |
| `profileArgs.ts` | Converts Pandoc profiles plus variables into argument arrays. |
| `variables.ts` | Builds export variables from vault, metadata, current file, and output path. |
| `environment.ts` | Merges platform defaults, user environment overrides, and rendered variables. |
| `resources.ts` | Releases bundled Lua filters into the installed plugin folder. |
| `nodeModule.ts` | Desktop module loader for Electron/Node contexts. |
| `desktopAdapter.ts` | Lazy Electron dialog, open, and reveal helpers. |
| `fileSystem.ts` | Desktop filesystem checks and output-directory creation. |
| `shellRunner.ts` | Advanced custom shell profile execution. |
| `template.ts` | Simple `${name}` substitution. |

### Lua Filter Deployment

The repository source filters live in `/lua_filter/`. `esbuild.config.mjs` loads `.lua` files as text, embeds them into `main.js`, and `releaseBundledPandocLuaFilters()` writes them into `<pluginDir>/lua_filter/` during plugin load. This mirrors the resource-release pattern used by export-focused plugins while keeping the installed release compatible with Obsidian's normal `main.js`, `manifest.json`, and `styles.css` asset model.

The default export profiles reference:

```text
${luaFilterDir}/FencedDivExtendedSyntax.lua
${luaFilterDir}/CustomLabelList.lua
```

`core/args/bundledSyntax.ts` shares the bundled filter templates with default
profiles. Argument construction automatically adds missing bundled filters for
`markdown` input, selects `${luaFilterDir}/CustomLabelReader.lua` with the same
extension suffix, and supplies `--preserve-tabs`. Configured filter order is
retained, missing filters respect the bundled order, and explicit filter paths
in extra arguments prevent automatic duplicates. Export and preview use the
same construction without migrating saved profiles, including empty filter
lists. Other readers and custom shell profiles retain their configured behavior.
The reader and shared helper are bundled and released beside the filters.

The reader also reads readable fenced-div openings as fences. It loads
`read_readable_opening()` from the sibling `FencedDivExtendedSyntax.lua`, gives each
opening a one-word class which Pandoc knows, and puts the attributes back on the
resulting divs. Openings which did not become a div are text or code: the source is
read again with their original lines.

See [Pandoc variables and Lua filters](pandoc-variables-and-filters.md) for the variable list and filter behavior.

### Custom Label Lua Filter Pipeline

`lua_filter/CustomLabelList.lua` is paired with `CustomLabelReader.lua` for
source-aware parity. Both load the sibling `CustomLabelSupport.lua` relative to
their script path, independently of the working directory. Bundled deployment
includes all three files; copied CLI scripts must keep the helper beside them.
The helper owns the annotation contract (kinds, attributes, construction, syntax
text, and cleanup) and shared `TextRun` operations (prefix, slicing, and mapping
contiguous runs). It owns no document state. Reader decoding maps plain text
runs; filter parsing also includes whitespace/separator annotations and treats
escaped openings as boundaries. Marker grammar and numbering remain in the filter.
The reader shields exact label whitespace, escaped openings, and following
whitespace before delegating to Markdown parsing. Its document-local tokens use
zero-width format characters with original whitespace padding so fixed-width
tables retain their boundaries and column widths. The reader expands ordinary
tabs at their original columns; `--preserve-tabs` is required to receive raw
tabs from Pandoc in the first place.

Opaque AST strings and URL destinations are restored before filtering through
a JSON traversal that leaves syntax-bearing Str nodes for inline decoding.
Internal spans retain exact whitespace identity while displaying normal Space
nodes, record separator presence, and isolate escaped openings. They are
unwrapped after reference resolution, preserving unmatched display nodes and
preventing protection artifacts from reaching writers. Metadata and code never
define labels. The source-aware path is verified with Pandoc 3.10.2; other
versions may work but have not been tested. Filter-only CLI use remains available
with the limitations of normalized input.

The filter stages have distinct responsibilities:

1. `TextRun` and `MarkerParser` parse syntax across contiguous `Str`/`Space`
   nodes and reader-generated whitespace/separator spans without inline-count
   limits. A shared Unicode whitespace predicate
   mirrors JavaScript `\s` for markers and expressions. Definitions require line-start markers
   and following whitespace. Marker extraction returns the raw label and a
   separate body sliced from the original AST, preserving rich inline nodes.
2. `DocumentScanner` traverses body containers top-down to register definitions.
   It scans paragraph lines and their inline notes in order, preventing later
   lines from allocating numbers before earlier footnotes. Metadata and code
   do not define labels.
3. A document-local `LabelRegistry` owns placeholder allocation and exact raw
   definitions. Only registration mutates numbering. Read-only lookup rejects
   unknown placeholders, validates the entire expression against the shared
   TypeScript grammar, and matches prime variants by exact base equality.
4. `BlockTransformer` uses Pandoc's bottom-up `Blocks` traversal to transform
   each original block sequence inside its parent. It preserves leading prose,
   attaches non-marker continuation lines to the current item with their
   original breaks, and groups adjacent items only within that sequence.
   `OutputFormatter` receives separate labels and bodies rather than trying to
   recover a label from already formatted text.
5. A final `Inlines` walk resolves references everywhere, preserving unmatched
   nodes, adjacent text, and syntax boundaries. It does not allocate state or
   perform structural definition detection.

The Lua reference grammar and ASCII prime matching stay aligned with
`src/shared/utils/placeholderProcessor.ts` and `ListPatterns`. Prime variants
share an exact base; arbitrary prefixes are never references to longer labels.
Real-Pandoc integration coverage lives in
`tests/integration/pandoc/customLabelListFilter.spec.ts`, including HTML container
topology, document-order numbering, shared-reference parity, content conservation,
and DOCX/ODT/RTF/LaTeX output. These tests skip when Pandoc is absent, keeping it
an optional development dependency.

### Code Standards Summary
- **File Size**: Maximum 400 lines (split larger files into modules)
- **Function Size**: Maximum 50 lines (use Extract Method pattern)
- **Import Order**: External → Types → Constants → Patterns → Utils → Internal
- **Constants**: All hardcoded values must be in constants files
- **Type Safety**: Avoid `any` type; use proper TypeScript interfaces
- **Naming**: PascalCase for classes/interfaces, camelCase for functions/variables, UPPER_SNAKE_CASE for constants

---

*This is a living document. Update it when adding significant features or changing architecture.*
