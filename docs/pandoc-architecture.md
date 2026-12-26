# Pandoc Module Architecture

How the optional export with Pandoc in `src/pandoc/` works, and where to change it.
[Pandoc export](pandoc-export.md) says how to use it, and what the Lua filters do.

Nothing outside `src/pandoc/` needs Pandoc. On mobile there are no commands and no settings for it,
and modules of Node and Electron are only loaded when they are used.

## Layers

| Folder | Holds | May not use |
| --- | --- | --- |
| `core/` | What can run without Obsidian and a computer: profiles, arguments, variables, validation, the option catalog, and the steps of an export and a preview. | Obsidian, the DOM, Node, Electron, the other layers |
| `gui/obsidian/` | Commands, settings, dialogs, preview renderers, and what is read from the vault. | Node, Electron, `os/` |
| `os/common/` | Processes, files, environment variables, and the dialogs of Electron. | Obsidian, `gui/` |

ESLint checks the imports between the layers. Core reaches the outside through the interfaces in
`core/ports.ts`:

| Port | For | Implemented in |
| --- | --- | --- |
| `PandocSystemPort` | processes, files, platform | `os/common/desktopSystem.ts` |
| `PandocDesktopPort` | choosing files, asking before one is replaced, opening the result | `os/common/electronDesktop.ts` |
| `PandocNoticePort` | progress and errors | `gui/obsidian/notices.ts` |
| `PandocCatalogCachePort` | keeping the options which Pandoc has listed | `gui/obsidian/workspace/catalogCache.ts` |
| `PandocPreviewRendererPort` | showing a preview | `gui/obsidian/renderers/rendererPort.ts` |

`createPandocDependencies()` in `obsidianDependencies.ts` is the only code which knows both `gui/` and
`os/`. The plugin calls it when a command or the settings first need the result.

## Profiles

A **profile** is what the settings store. The UI calls it a **preset**. Dialogs edit a **draft** of
it, which has one row for each option of Pandoc:

```text
ExportProfile  -- createProfileDraft() -->     ProfileDraft
ProfileDraft   -- compileProfileDraft() -->    ExportProfile
ExportProfile  -- buildPandocProfileArgs() --> string[]
```

`PandocPresetManager` holds the drafts of one dialog: which one is selected, what is not saved, and
what can be restored. `core/validation.ts` finds their problems. Errors prevent an export and a
preview, warnings do not.

Pandoc gets a list of arguments and no shell command. `buildCommandLine()` only makes the text which
the dialogs show. A shell runs only for profiles with `type: 'custom'` and `shell: true`, and to read
`man pandoc`.

## An Export From Click To File

```text
PandocExportModal            the dialog
  PandocExportController     validates the draft, stops the preview, shows notices
    PandocExportManager      reads the settings and the vault, saves settings
      PandocExportWorkflowService   decides the path, runs Pandoc, opens the file
```

The command "Export with previous pandoc settings" starts at `PandocExportManager`. Both show their
notices with `runExportWithNotices()`.

1. The *requested* path is the output folder with the name of the note: `${outputPath}`.
2. `buildExportVariables()` makes all variables, and `buildPandocEnv()` the environment. Previews,
   dialogs and settings use the same functions.
3. The `-o` option of the profile makes the *profile* path of it. For example, TextBundle writes
   `<name>.textbundle/text.md`.
4. If the file exists, the user can choose another one. This is the *written* path. Pandoc writes
   there and nowhere else.
5. `buildPandocProfileArgs()` makes the arguments. For `markdown` input, `bundledSyntax.ts` adds the
   bundled reader and filters here, so that stored profiles do not change. It also leaves out those
   which the text of the note does not need, so the dialog reads the note for the command it shows.
6. After Pandoc succeeded, problems such as a file which cannot be opened do not make the export fail.

An export can take minutes, so it has no time limit. Instead, the user can cancel it. An `AbortSignal`
goes down to `PandocSystemPort`, and `processes.ts` ends Pandoc together with the programs which it has
started, such as LaTeX. A cancelled run has always failed, whatever the process says. Calls which only
ask Pandoc something have the limit `QUERY_TIMEOUT_MS`.

## Preview

```text
ExportPreviewPane                   waits after changes, shows the status
  PandocExportController            validates the draft
    PandocPreviewWorkflowService    exports to a temporary file, and chooses how to show it
      ObsidianPandocPreviewRendererPort   calls the renderer
```

`selectPreviewFormat()` finds the entry of `PREVIEW_FORMATS` for the output format, or else for the
file extension. An entry has *stages*. Each makes an *artifact*, which is a file and the ID of a
renderer, and the next one is used if it fails. ODT has two: with the WebODF add-on, and as HTML
which Pandoc makes of the ODT file.

`PandocPreviewSession` ends the process of a run when the next one begins or the dialog closes, and
removes the temporary files.

DOCX and ODT files have no pages until something lays them out. `docxPagination.ts` cuts what
docx-preview draws, and `odtPagination.ts` what WebODF draws. `shared/pageSlices.ts` has the rules for
both. WebODF runs in a frame, with the script in `odtFrameSource.ts`, which says when the document is
painted. The pagination then works on the document of the frame from outside, so the frame needs
`allow-same-origin`.

## How To Add

**An output format.** Add it to a list or a `createFormat()` call in `core/preview/previewFormats.ts`,
and its file extension to `core/export/outputExtension.ts`.

**A preview renderer.** Add an ID to `PandocPreviewRendererId`, write the renderer in
`gui/obsidian/renderers/`, and add it to `RENDERERS` in `rendererPort.ts`. For pages, put one on the
`stage` of a `PreviewPager`, and call `setPageCount()` and `setPageSize()`. For other documents, use
`createFlowPreview()`. Register with `onDispose()` what must be freed.

**An option of Pandoc.** Usually there is nothing to do: `loadPandocOptionCatalog()` reads the
options from `man pandoc`, and asks Pandoc for its formats and extensions. The answers are kept in
the `CACHE_FILE` of `catalogCache.ts`, in the folder of the plugin, until the version of Pandoc or of
the plugin changes. So opening a dialog only starts `pandoc --version`. Delete this file after
changes of the parsers in `core/catalog/`.
`metadata/pandoc-options.man.txt` fills gaps, and replaces the manual where there is none, as on
Windows. For a new version of Pandoc:

1. Replace this file with the section OPTIONS of `man pandoc | col -b`.
2. Update the lists in `core/catalog/bundledCatalog.ts`.
3. Run the tests. They fail for output formats without a preview or a file extension.

A new type of value, such as `FILE` or `NUMBER`, gets its kind in `core/catalog/valueSyntax.ts` and
its control in `core/catalog/valueWidgets.ts`.

**A variable.** Add it to `ExportVariables` and `buildExportVariables()`, and describe it in
[Pandoc export](pandoc-export.md).

**A method of a port.** Add it to the interface in `core/ports.ts`, to the class which implements it,
and to the fake in `tests/unit/pandoc/guiFixture.ts`. Functions ask only for what they use, as in
`Pick<PandocSystemPort, 'exists'>`, which keeps their tests short.

**A Lua filter.** Add it to `lua_filter/` and to `LUA_FILTER_RESOURCES` in
`gui/obsidian/workspace/resources.ts`, which writes the files into the folder of the plugin when it
loads. If all Markdown exports need it, add it to `BUNDLED_SYNTAX_FILTERS` too.

## Tests

- `tests/unit/pandoc/` runs without Pandoc. `guiFixture.ts` has fakes for the ports, `draftFixture.ts`
  for drafts, and `catalogFixture.ts` for the catalog.
- `tests/integration/pandoc/` calls the installed Pandoc with the built-in profiles and the filters.
- `tests/e2e/specs/` tests dialogs and previews in Obsidian: `pandocExport*`, `pandocPreset*`,
  `pandocProfileEditor*`, `pandocOdtPreviewImages` and `pandocPagePreviewShapes`. Run them after
  changes of the layout, the renderers, or texts and class names which they look for.
