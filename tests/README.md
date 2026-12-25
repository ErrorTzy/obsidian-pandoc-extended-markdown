# Tests

| Folder | What it tests | Runs with |
| --- | --- | --- |
| `unit/` | One module. The folders are those of `src/`, and `docs/` runs the examples of the documents | `npm test` |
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

Jest specs end with `.spec.ts`, and those of WebdriverIO with `.e2e.ts`. Without Pandoc, the specs which
need it are skipped. `hidden-desktop.sh` runs E2E tests in an invisible desktop, so that they neither
take the focus nor receive keys.

## Helpers

Prefer these over your own setup, as their tests show what a user sees:

- `showLivePreview(text)` in `helpers/livePreview.ts` gets the shown text and the classes of each line.
- `edit(text, keys)` in `helpers/listEditing.ts` presses keys in a list. `|` is the cursor.
- `readDocsTable(file, heading)` in `helpers/docsTables.ts` reads the examples in a document.
- `helpers/codemirror.ts` creates editors, and lists their decorations and widgets.

## Mocks

`__mocks__/obsidian.ts` replaces `obsidian`, which has no code outside of the app, and
`__mocks__/luaFilter.ts` the Lua filters, which esbuild includes as text. CodeMirror is not mocked, but some
things differ from the editor in Obsidian:

- The cursor is at the start of the document by default, and syntax at the cursor shows its source.
  `createRenderedView` puts the cursor on an empty line below the text.
- jsdom has no layout, so an editor cannot measure what is visible. `setVisibleRanges` tells it.
- The syntax tree is empty without the parser of Obsidian. The extension `syntaxNodes` adds nodes
  with the names which Obsidian uses, such as `HyperMD-codeblock-begin`.
- `createCommandView` creates an editor for commands, which keeps the last transaction.
