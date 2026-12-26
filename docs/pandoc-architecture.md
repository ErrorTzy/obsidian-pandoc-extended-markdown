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
| `PandocNoticePort` | progress, errors, and problems with buttons | `gui/obsidian/notices.ts` |
| `PandocFontPort` | the installed fonts, where fontconfig is missing | `gui/obsidian/workspace/localFonts.ts` |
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
what can be restored. Both dialogs extend `PresetModal`, which asks before unsaved changes are lost, and lets
Escape first close what is open inside of the dialog (`escapeKey.ts`).
`core/validation.ts` finds their problems. Errors prevent an export and a preview, warnings do not.
`describeErrors()` lists them for notices and the preview, so write them for people who do not know
Pandoc.

Pandoc gets a list of arguments and no shell command. `buildCommandLine()` only makes the text which
the dialogs show. A shell runs only for profiles with `type: 'custom'` and `shell: true`, and to read
`man pandoc`.

`core/export/fileTypes.ts` has the types of files. A profile belongs to the type of its output format, and
`profileChoice.ts` remembers the last one of each type. `profileUpdates.ts` changes stored profiles once for a new
`presetsVersion`. New built-in profiles need an entry in `NEW_PRESETS` there, or users with stored settings do not
get them. They cannot be added whenever they are missing, because the user may have deleted them.

## The Export Dialog

`PandocExportModal` puts together what is in `gui/obsidian/exportDialog/`:

```text
FileTypeTiles        the types of files
OptionsColumn        the switch between both views, warnings, and problems of the options
  PresetBar          the presets of the type, if they matter
  SimpleOptions      a few plain controls, one SimpleControlView each
  AllOptions         categories, search, and one OptionRowView for each option
ExportPreviewPane    the preview
ExportStatusBar      progress, or why the export has failed
ExportFooter         the name and the folder of the file, and Export
```

All parts get the same `ExportDialog`. Those for the options of a preset only know the `OptionsDialog` in it, as the
preset editor has them too. `onChange()` updates them where they are, for example while the user
types. `render()` draws the options anew, for example when another preset is selected.

Both views only read and write `optionRows` of the draft, so that they always agree. What the rows mean is in
`core/options/`:

| File | Has |
| --- | --- |
| `optionRows.ts` | finding the rows of an option, however it is written |
| `simpleControls.ts`, `simpleValues.ts` | the plain controls, and their values in the rows. A value which a control does not know is *custom*, and only an action of the user replaces it |
| `optionInfo.ts`, `knownVariables.ts` | names, categories, and defaults of options and variables |
| `optionEntries.ts` | what "All options" lists and finds, from the catalog and these names |
| `pastedArguments.ts` | rows from a typed option or a pasted command |
| `usedOptions.ts` | which options the command has: those of the preset, and those which the export plans for the note. Removing them, and bringing them back |
| `rowOrder.ts` | when the order of the rows counts, so that an option which was taken out and put back is no unsaved change |
| `plannedValues.ts` | what the plugin or the note uses for an option which the preset does not set |

`PdfWarnings` shows the warning and the notice of a `PdfPlan`. It is above the options of both views, does not
scroll with them, and is kept when they are drawn anew. `SimpleOptions` has `PdfFontOptions` and `CitationOptions`.

"In use" lists the arguments of all plans like the rows of the preset. A planned row gets into the draft once the
user changes it, and wins against the plan there. A removed one is kept in `withoutArgs` of the profile, and a removed
bundled filter in `withoutPluginSyntax`, after which the profile names all of its filters.

## The Preset Editor

`PresetEditorModal` in `gui/obsidian/presetEditor/` edits all presets. `PresetList` and `PresetHead` are its own, and the
options are the `OptionsColumn` of the export dialog, so that both always look and work the same. It gets a
`PresetEditorDialog`, whose `kind` leaves out what belongs to one note: the fonts, the citations, and `PresetBar`.
`PresetStyleOption` and `OwnCommandOptions` are only shown there.

It has a `PandocExportController` too, but without the functions which plan for a note. `PandocPresetManager` keeps
deleted drafts until `saveAll()`, so that the list can take a deletion back.

Each dialog has its own drafts, so only one of them is open. `closeThen()` of `PresetModal` goes from the export dialog to
the editor once the question about unsaved changes is answered, and the editor opens the export dialog again.

## An Export From Click To File

```text
PandocExportModal            the dialog
  PandocExportController     validates the draft, stops the preview, shows notices
    PandocExportManager      reads the settings and the vault, saves settings
      PandocExportWorkflowService   decides the path, runs Pandoc, opens the file
```

The command "Export with previous pandoc settings" starts at `PandocExportManager`. Both show their
notices with `runExportWithNotices()`.

1. The *requested* path is the output folder with the name of the note: `${outputPath}`. If the
   export would then overwrite a file which its command reads, `outputPlans()` in
   `core/export/outputPlan.ts` tries `<name> (export)`, `<name> (export 2)` and so on.
2. `buildExportVariables()` makes all variables, and `buildPandocEnv()` the environment. Previews,
   dialogs and settings use the same functions.
3. The `-o` option of the profile makes the *profile* path of it. For example, TextBundle writes
   `<name>.textbundle/text.md`.
4. If the file exists, the user can choose another one. This is the *written* path. Pandoc writes
   there and nowhere else. The workflow refuses a file which the command reads. It compares the text
   of the paths, as the dialogs do, and then asks `isSameFile()`, which also knows links. Any new way
   to choose the output must go through this check.
5. `buildPandocProfileArgs()` makes the arguments. For `markdown` input, `bundledSyntax.ts` adds the
   bundled reader and filters here, so that stored profiles do not change. It also leaves out those
   which the text of the note does not need, so the dialog reads the note for the command it shows.
6. `planFormat()` decides what the note and the type of file need ([below](#types-of-files)).
7. `planCitations()` decides about the citations ([below](#citations)), and `applyCitationPlan()` adds
   its arguments after all filters.
8. For PDF files, `planPdf()` chooses the engine and the fonts ([below](#pdf-files)), and `applyPdfPlan()`
   adds them to the arguments. The dialog does the same for the command which it shows. PDF slides go
   the same way, with the format `beamer` and an output file which ends with `.pdf`.
9. After Pandoc succeeded, problems such as a file which cannot be opened do not make the export fail.

If a plan has a problem, the export stops before the folder of the output is created.

An export can take minutes, so it has no time limit. Instead, the user can cancel it. An `AbortSignal`
goes down to `PandocSystemPort`, and `processes.ts` ends Pandoc together with the programs which it has
started, such as LaTeX. A cancelled run has always failed, whatever the process says. Calls which only
ask Pandoc something have the limit `QUERY_TIMEOUT_MS`.

## Types Of Files

`core/formats/` has what the note and the type of file need. Stored profiles do not change, and nothing is downloaded.

- `detectNoteFormat()` makes the variable `fromFormat` from the text of the note.
- `planFormat()` makes a `FormatPlan` with arguments. Options of the user win, and with a file of defaults, which the
  plugin does not read, it adds nothing.
- `FormatFiles` in `gui/` writes the files for these arguments into the folder of the plugin once they are used:
  [reveal.js](../reveal/README.md), and the Word file of the installed Pandoc with lines for tables.
- For formulas, Pandoc writes MathML with the TeX code inside. After it, `drawFormulas()` replaces that with what the
  MathJax of Obsidian draws, and puts the fonts which are used into the page. If that fails, the MathML stays, which
  browsers can show too.

## PDF Files

`core/pdf/` decides how a note becomes a PDF. Stored profiles do not change.

```text
readPdfOptions()        what the preset and the properties of the note already say, which always wins
readNoteCharacters()    the characters which the fonts of LaTeX lack, by script
findLatexEngines()      pdflatex, xelatex, lualatex
PdfFontLibrary          the installed fonts which have these characters
planPdf()  ->  PdfPlan  arguments, fonts with the reason for them, a warning, or a problem
```

- XeLaTeX sets the text in one font, and uses others only for CJK and code. So this font needs all
  letters of the note, also the Latin ones. LuaLaTeX has fonts to fall back on for single characters.
- A font which the user has set stays, also without all characters. `describeMissingCharacters()` makes
  the warning of the plan from what the fonts lack. It only counts fonts which the plugin knows.
- `planPdf()` changes from XeLaTeX to LuaLaTeX if that shows more characters, and explains it in
  `PdfPlan.notice`. It does not guess what the packages of the user need.
- `mathCharacters.ts` knows what formulas show. Their letters depend on the engine and not on the font,
  and the symbols on the font, which needs a table `MATH`. Fontconfig does not know this table, so that
  it is also read from the file on Linux. `pdfCharacters.spec.ts` compares all warnings with LaTeX.
- `noteCharacters.ts` has the characters of pdfLaTeX and of the Latin Modern fonts as they were
  measured with TeX Live 2026.
- On Linux, `fc-list` tells the characters of all fonts. Elsewhere, `queryLocalFonts()` of Chromium
  gives their files, and `fontFile.ts` reads the table `cmap`. If both are missing, `knownFonts.ts`
  has fonts which each system surely has.
- `isUsableFontName()` protects LaTeX, CSS, and the settings from names with special characters.
- `PdfFontOptions` shows a `FontPicker` for each font of a plan which the user can choose. The choice
  is stored per script in `pdfFonts` of the settings. Neither knows the dialog around it.

The built-in PDF preset had `--pdf-engine=pdflatex` before `presetsVersion` 2. `profileUpdates.ts`
removes it once from stored presets which are otherwise unchanged.

## Citations

`core/citations/` decides how the citations of a note are written. Stored profiles do not change.

```text
readCitedKeys()         the sources which a note cites, by the rules of src/shared/inline/citationReader.ts
readCitationOptions()   what the preset and the properties of the note already say, which always wins
CitationLibrary         reads lists of sources and styles, and makes samples of styles
planCitations()  ->  CitationPlan  sources and style with their origin, missing keys, arguments, or a problem
```

- `--citeproc` must come after the filters of the plugin. They replace references to divs first, which
  citeproc would take for missing sources. `CitationOutput.lua` runs after it, as DOCX files and
  properties in Markdown would else have the paths of the style and the sources.
- `readBibliographyFile()` returns nothing if it does not surely understand a file. Then nothing is
  said to be missing. Pandoc reads the file itself, and `explainProblem.ts` explains its errors.
- `--citeproc` has no opposite, so “off” is `keepsCitations` of the profile. Pandoc’s own style has no
  name. In settings it is `PANDOC_STYLE`, and as an option `-M csl=false`, which hides that of a note.
- Styles are stored as templates such as `${pluginDir}/csl/apa.csl`, and own files in
  `citations.styleFiles` of the settings. `CitationFiles` in `gui/` changes them.
- `withCitedText()` adds the cited entries to the text for which `planPdf()` finds fonts.
- `CitationOptions` shows a plan, and calls `onChange` with a `CitationChange`. It does not know the
  dialog around it. `changeDraftCitations()` makes option rows of the change, and `changeCitations()`
  does the same to a copy of a stored profile. `solveCitations()` asks what an action after a problem needs.
- Pandoc makes the samples of bundled styles ahead ([csl/README.md](../csl/README.md)), and one of each
  file of the user when the list opens. `renderStyleSample()` shows them as elements.

## Problems

`core/problems/` explains what is wrong. A `PandocProblem` has a title, an explanation, *actions*, and
the raw output as `details`.

- `explainFailure()` finds the reason in what Pandoc and LaTeX wrote, `explainWarnings()` what a file
  lacks although the export succeeded. New messages go into the table `FAILURES`, with a test which
  has the real output.
- `incompatibleEngine.ts` reads from an error of LaTeX that a package needs another engine. It was
  compared with the errors of all packages for XeLaTeX and LuaLaTeX in TeX Live 2026.
- `installGuides.ts` has the links and commands to install programs, LaTeX packages, and fonts.
- `checkPandocStatus()` is for the settings.

`renderProblem()` shows a problem in the preview, in notices, and in the settings. It opens links and
copies by itself. All other actions go to `solve` of the `PandocExportResult`, or to `solveProblem()`
of the controller, which do what the user chose and say whether to try again.

`runPandoc()` looks for the program with `findProgram()` of the system each time, so that nothing has
to be loaded again after an installation. `os/common/programs.ts` lists the usual folders, because
Obsidian keeps the `PATH` which it had at its start. The folder of the chosen engine is added to the
`PATH` of Pandoc, as LaTeX starts other programs too.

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

reveal.js needs scripts, which a preview cannot run. `slideList.ts` has styles which show all slides one below
the other instead.

`PandocPreviewSession` ends the process of a run when the next one begins or the dialog closes, and
removes the temporary files.

DOCX and ODT files have no pages until something lays them out. `docxPagination.ts` cuts what
docx-preview draws, and `odtPagination.ts` what WebODF draws. `shared/pageSlices.ts` has the rules for
both. WebODF runs in a frame, with the script in `odtFrameSource.ts`, which says when the document is
painted. The pagination then works on the document of the frame from outside, so the frame needs
`allow-same-origin`.

## How To Add

**An action for problems.** Add it to `PandocProblemAction` and `problemActionLabel()`, and do it in
`PandocExportManager.solveProblem()`, or in `solveCitations()` if it is one of `CITATION_ACTIONS`.

**A citation style.** See [csl/README.md](../csl/README.md).

**A script for PDF files.** Add it to `SCRIPTS` in `core/pdf/scripts.ts`, and its best fonts to
`knownFonts.ts` if they are not named like `Noto Serif <script>`.

**A plain control.** Add it to `SIMPLE_CONTROLS` in `core/options/simpleControls.ts`, and to the `controls` of the
types in `fileTypes.ts` for which Pandoc really uses the option.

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
3. Run the tests. They fail for output formats without a preview or a file extension, and for options without a
   name in `core/options/optionInfo.ts`. Only write a `standard` there which the manual states. Users of a newer
   Pandoc see its new options with their flag and the text of the manual.

Words which newcomers look for, but which are in no name of an option, are the `SYNONYMS` in
`core/catalog/search.ts`.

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

- `tests/unit/pandoc/` runs without Pandoc. `guiFixture.ts` has fakes for the ports, `exportDialogFixture.ts`
  opens the export dialog and uses it like a person, `draftFixture.ts` is for drafts, and `catalogFixture.ts` for the catalog.
- `tests/integration/pandoc/` calls the installed Pandoc with the built-in profiles and the filters.
- `tests/e2e/specs/` tests dialogs and previews in Obsidian: `pandocExport*`, `pandocPreset*`,
  `pandocPdfGuidance`, `pandocCitations`, `pandocOdtPreviewImages` and `pandocPagePreviewShapes`. Run them after
  changes of the layout, the renderers, or texts and class names which they look for.
