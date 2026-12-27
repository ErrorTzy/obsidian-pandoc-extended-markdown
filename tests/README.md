# Tests

| Folder | What it tests | Runs with |
| --- | --- | --- |
| `unit/` | One module. The folders are those of `src/`, and `docs/` runs the examples of the documents and checks the names in them. Inside of `unit/pandoc/`, the folders are features, and a spec has the name of the file which it tests | `npm test` |
| `integration/` | A whole feature, and `*Oracle` and `*Parity` specs compare it with the installed Pandoc | `npm test` |
| `e2e/specs/` | The plugin in a real Obsidian, with the vault in `e2e/vaults/` | `npm run test:e2e:hidden` |
| `fixtures/` | Documents and recordings which several specs read | |
| `helpers/` | Functions which several specs share | |

```bash
npm test -- tests/unit/shared            # One folder or file
npm test -- -t 'nested lists'            # Tests with this name
npm run build                            # E2E tests load main.js
npm run test:e2e:hidden -- --spec tests/e2e/specs/fencedDivPanel.e2e.ts
```

Jest specs end with `.spec.ts`, and those of WebdriverIO with `.e2e.ts`. `e2e/hidden-desktop.sh` runs E2E tests
in an invisible desktop, so that they neither take the focus nor receive keys.

Jest does not check types. `npm run typecheck` checks those of `src/`, and `npm run typecheck:tests` those of the specs and fixtures in `unit/` and `integration/`. `tests/tsconfig.json` leaves out `unit/reading-mode` and `unit/editor-extensions`, which still have errors, and `e2e/`.

Several of these desktops can run at the same time, one for each spec. On a graphics card they make your own
desktop stutter, even if the card has little to do. Let the CPU render them, and only when it is idle:

```bash
E2E_GPU=cpu LP_NUM_THREADS=2 chrt -i 0 npm run test:e2e:hidden -- --spec <file>
```

Specs whose name has `Performance` in it measure times, so run them alone and on a graphics card.

## What The Pandoc Specs Need

Pandoc and LaTeX are optional. A test which needs a program or a font which is missing is skipped. Its name then
ends with `[skipped: needs …]`, and the output has one line for the spec which starts with `SKIPPED`.
`integration/pandoc/tools.ts` has `itWithPandoc`, `describeWithPandoc`, `itWithLatex`, and `itUnless()` for this, so
use them in a new spec which runs a program.

| Specs | Need |
| --- | --- |
| `*Oracle` in `integration/pipeline/`, and those in `integration/pandoc/` which export or run a filter | Pandoc. The plugin follows version 3.14 |
| the comparison of the style samples in `citations.spec.ts` | Pandoc 3.14 exactly |
| the PDF tests in `citations.spec.ts` | `xelatex`, `pdflatex`, and `pdftotext` |
| `pdfExport.spec.ts`, `pdfCharacters.spec.ts` | `pdflatex`, `xelatex`, `lualatex`, the tools of Poppler, `fc-list`, and the fonts which each spec names at its top |
| `fontFile.spec.ts` | `fc-match` of fontconfig |
| `cancelledRun.spec.ts`, and the tests of own commands in `exportConversion.spec.ts` | Linux or macOS |

GitHub has Pandoc 3.14 and no LaTeX, so it skips the PDF tests. Run them on a computer with TeX Live after a change
of `src/pandoc/core/pdf/`. The unit tests in `unit/pandoc/` need none of these programs.
[Pandoc module architecture](../docs/pandoc-architecture.md#tests) lists the fixtures.

## Helpers

Prefer these over your own setup, as their tests show what a user sees:

- `showLivePreview(text)` in `helpers/livePreview.ts` gets the shown text and the classes of each line.
- `edit(text, keys)` in `helpers/listEditing.ts` presses keys in a list. `|` is the cursor.
- `readDocsTable(file, heading)` in `helpers/docsTables.ts` reads the examples in a document.
- `FakePreview` in `unit/reading-mode/fakePreview.ts` is an open note in Reading mode. It calls the plugin for each
  section like Obsidian, also after an edit. `fakeMarkdown.ts` next to it renders the blocks which Obsidian knows.
- `helpers/codemirror.ts` creates editors, and lists their decorations and widgets.

## Mocks

`__mocks__/obsidian.ts` replaces `obsidian`, which has no code outside of the app, and
`__mocks__/luaFilter.ts` the Lua filters, which esbuild includes as text. So only the specs in
`integration/pandoc/` run a real filter. `jestSetup.ts` gives the window the `require` of Node, with which the export
loads modules in Obsidian. CodeMirror is not mocked, but some
things differ from the editor in Obsidian:

- The cursor is at the start of the document by default, and syntax at the cursor shows its source.
  `createRenderedView` puts the cursor on an empty line below the text.
- jsdom has no layout, so an editor cannot measure what is visible. `setVisibleRanges` tells it.
- The syntax tree is empty without the parser of Obsidian. The extension `syntaxNodes` adds nodes
  with the names which Obsidian uses, such as `HyperMD-codeblock-begin`.
- `createCommandView` creates an editor for commands, which keeps the last transaction.
