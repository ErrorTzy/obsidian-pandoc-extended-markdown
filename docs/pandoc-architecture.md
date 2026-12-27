# Pandoc Module Architecture

How the optional export with Pandoc in `src/pandoc/` works, and where to change it.
[Pandoc export](pandoc-export.md) says how to use it, and what the Lua filters do.

Nothing outside `src/pandoc/` needs Pandoc. On mobile there are no commands, and the settings only say that
the export needs a desktop. Modules of Node and Electron are only loaded when they are used.

## Layers

| Folder | Holds | May not use |
| --- | --- | --- |
| `core/` | What can run without Obsidian and a computer: profiles, arguments, variables, validation, the option catalog, and the steps of an export and a preview. | Obsidian, the DOM, Node, Electron, the other layers |
| `gui/obsidian/` | Commands, settings, dialogs, preview renderers, and what is read from the vault. | Node, Electron, `os/` |
| `os/common/` | Processes, files, environment variables, and the dialogs of Electron. | Obsidian, `gui/` |

ESLint checks the imports between the layers. Core may import `src/shared/`, which reads the syntax of the notes.
Core reaches the outside through the interfaces in `core/ports.ts`:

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

## Where Things Are

`src/core/main.ts` knows the module in four places:

- `releaseFilesAtStart()` writes the Lua filters into the folder of the plugin, on desktop only. If the export is
  on, it also writes the citation styles. The start of Obsidian does not wait for it.
- `registerPandocExportCommands()` adds the commands and the entry in the menu of a note. It does nothing on mobile.
- `getPandocDependencies()` calls `createPandocDependencies()` once, when a command or the settings first need it.
- `onunload()` calls `dispose()` of the dependencies, which removes the files of the previews.

`src/core/settings.ts` calls `renderPandocExportSettingsSection()`, and `normalizeSettings()` in
`src/shared/types/settingsTypes.ts` calls `normalizePandocExportSettings()` ([below](#stored-settings)).

| In `core/` | Has |
| --- | --- |
| `index.ts` | what `gui/` and `os/` may import. Export there what they newly need. Tests import the files themselves |
| `ports.ts`, `types.ts` | the ports, and the types of drafts and of the catalog |
| `profileDraft.ts`, `presetManager.ts`, `validation.ts` | drafts: making them of profiles and back, the drafts of one dialog, and their issues |
| `pandocCall.ts` | finding and running Pandoc |
| `args/` | from a profile to arguments (`profileArgs.ts`), the bundled reader and filters (`bundledSyntax.ts`), the option `-o` (`outputOption.ts`), arguments as rows (`argRows.ts`), and the text of the command (`commandLine.ts`) |
| `catalog/` | the options, formats, and extensions of the installed Pandoc |
| `citations/`, `formats/`, `pdf/` | the plans: what an export adds for one note |
| `export/` | the steps of an export, the variables, the paths, and the types of files |
| `options/` | what the rows of a draft mean |
| `preview/`, `problems/` | the steps of a preview, and the explanations of errors |
| `settings/` | defaults, checks, and updates of what is stored |
| `templates/` | texts with `${name}`. `renderExportTemplate()` fills them in, and leaves a name without a value as it is. `shellCommand.ts` is for commands of the user |
| `utils/` | paths with `/` and `\`, as core cannot use `path` of Node (`pathUtils.ts`), and the parts of a note: properties, text, code blocks, and inline code (`noteText.ts`) |

| In `gui/obsidian/` | Has |
| --- | --- |
| `exportPlugin.ts`, `dependencies.ts` | what the UI needs of the plugin (`PandocExportPlugin`) and of the computer (`ObsidianPandocGuiDependencies`) |
| `pandocCalls.ts` | the path and the environment for every call of Pandoc, and `loadPandocCatalog()` |
| `PandocExportManager.ts` | exports for the dialog and for the command without it |
| `commands/`, `settings/` | the commands, and the section in the settings |
| `exportDialog/`, `presetEditor/`, `modals/` | both dialogs, and the controls which they share |
| `renderers/` | the previews |
| `workspace/` | what comes from the vault or goes into the folder of the plugin: variables (`exportVariables.ts`), filters and styles (`resources.ts`), reveal.js and the Word file (`formatFiles.ts`, `revealFiles.ts`), styles and sources of the user (`citationFiles.ts`), fonts (`localFonts.ts`), the cache of the options (`catalogCache.ts`), and formulas (`obsidianMath.ts`) |

| In `os/common/` | Has |
| --- | --- |
| `desktopSystem.ts`, `electronDesktop.ts` | the two ports |
| `processes.ts` | starting and stopping programs |
| `programs.ts` | the folders in which installers put Pandoc and LaTeX |
| `tempFolder.ts` | the folder of the previews |
| `environment.ts` | the platform, and the environment of Obsidian |
| `nodeModule.ts` | `loadDesktopModule()`, which loads a module of Node or Electron with `window.require` when it is used |

Outside of these layers, `src/pandoc/metadata/` has the text of the manual of Pandoc and the samples of the citation
styles. `lua_filter/`, `csl/`, and `reveal/` in the root have what the build puts into `main.js` as text, and `build/`
what the build checks ([Development](development.md#the-build)).

The styles are the sections `Pandoc Export: …` at the start of `styles.css`. The class names are written where
they are used. They start with `pem-export-` in the export dialog, `pem-preset-` in the preset editor, and
`pem-pandoc-` elsewhere. Tests look for them.

A dialog can be in a popout window. So the UI asks an element for its document and its window, with the functions in
`modals/ownWindow.ts`, and does not use the global ones. `showFailure()` in `notices.ts` shows what work throws which
nothing waits for.

## Profiles

A **profile** is what the settings store. The UI calls it a **preset**. Dialogs edit a **draft** of
it, which has one row for each option of Pandoc:

```text
ExportProfile  -- createProfileDraft() -->     ProfileDraft
ProfileDraft   -- compileProfileDraft() -->    ExportProfile
ExportProfile  -- buildPandocProfileArgs() --> string[]
```

In the names of the code, “Profile” is the stored object and “Draft” the edited one. “Preset” and the comments
mean either, as the user does.

`PandocPresetManager` holds the drafts of one dialog: which one is selected, what is not saved, and
what can be restored. Both dialogs extend `PresetModal`, which asks before unsaved changes are lost, and lets
Escape first close what is open inside of the dialog (`escapeKey.ts`).
`core/validation.ts` finds their issues. Errors prevent an export and a preview, warnings do not.
`describeErrors()` lists them for notices and the preview, so write them for people who do not know
Pandoc.

Pandoc gets a list of arguments and no shell command. `buildCommandLine()` only makes the text which
the dialogs show. A shell runs only for profiles with `type: 'custom'` and `shell: true`, and to read
`man pandoc`.

A profile with `type: 'custom'` runs a command of the user instead of Pandoc. Its draft has no rows, only
`customCommandTemplate` and `customShell`. It gets no plans, no bundled filters, and no preview, as its command
would write the real file. The check for files which would be overwritten only knows the command if it names
`${outputPath}` or the name of the output. The UI can edit such a profile (`OwnCommandOptions`), but it can only be
added by hand to the stored settings. [Below](#an-export-from-click-to-file) is how its command gets the variables.

`core/export/fileTypes.ts` has the types of files. A profile belongs to the type of its output format
(`fileTypeOf()`), and `core/export/profileChoice.ts` remembers the last one of each type.

### Words

- An **argument** is one text for Pandoc. An **option** is a flag with its value, so one or two arguments. A **row**
  is an option in a draft.
- A **type of file** (`FileType`) is what the user chooses, such as “Web slides”. The **output format** is what
  Pandoc gets after `-t`, such as `revealjs`. `core/formats/` is about types of files.
- A **variable** is a `${name}` in a **template**, which is any text of a profile or of the settings. The variables
  of Pandoc's own templates (`-V`) are “variables of Pandoc” here.
- A **plan** is what an export adds to a profile for one note. An **issue** is something wrong in a draft, a
  **problem** something wrong in a run.

## Stored Settings

Everything is under `pandocExport` in `<plugin folder>/data.json`, as a `PandocExportSettings` in
`core/export/types.ts`. The defaults are `DEFAULT_PANDOC_EXPORT_SETTINGS` in `core/settings/defaultProfiles.ts`.

| Field | Is |
| --- | --- |
| `enabled` | whether the commands export. It is off at first |
| `pandocPath` | the file of Pandoc, or nothing for the one which is found |
| `defaultOutputFolderMode`, `customOutputFolder` | where files go: `last`, `current`, `vault`, or `custom` |
| `lastOutputFolder` | the folder of the last export, for `last` and for the command without the dialog |
| `env` | variables for the process of Pandoc, as templates |
| `suggestRuntimeEnvVariables` | whether templates may use the variables of the environment of Obsidian, and fields suggest them |
| `profiles` | the presets |
| `unreadProfiles` | what is stored as a preset but cannot be used |
| `presetsVersion` | the version of the built-in presets which `profiles` had last |
| `lastExportProfileId` | the preset of the last export, for the command without the dialog |
| `lastProfileIds` | the last preset of each type of file, by the id of the type. Under `slides`, the id of the type of the last slides |
| `showOverwriteConfirmation` | whether the export asks before it replaces a file |
| `afterExport` | `message`, `open`, or `folder` |
| `pdfFonts` | the font which the user has chosen for each script of `SCRIPTS` |
| `citations` | `bibliography` and `style` for notes and presets which name none, and `styleFiles`, the styles which the user has added |
| `preview` | `debounceMs`, how long the preview waits after a change (250 to 5000) |

A profile has the options of Pandoc (`to`, `from`, `inputPath`, `outputPath`, `standalone`, `resourcePaths`,
`luaFilters`, `metadata`, and all others in `extraArgs`, which come last in the command), and:

| Field | Is |
| --- | --- |
| `id`, `name`, `extension` | the extension has its dot |
| `afterExport` | wins over the setting for all exports |
| `keepsCitations` | citations stay as they are written |
| `withoutPluginSyntax` | only the filters in `luaFilters` are used |
| `withoutArgs` | what a plan would add, but the user has removed |
| `commandTemplate`, `shell` | the command of a profile with `type: 'custom'`, which only runs with `shell: true` |

`normalizePandocExportSettings()` in `core/settings/settings.ts` reads all of it when the plugin loads, and before
each save:

- It checks each field which it names, and gives it its default if the stored value is of the wrong kind. A key
  which it does not know stays as it is, as a newer version of the plugin can have written it.
- `isProfile()` in `core/settings/storedProfiles.ts` checks each profile: the fields which the code reads, and their
  kinds. Other fields of a profile stay. A profile which fails goes to `unreadProfiles`, and is tried again at each
  load. `registerPandocExportCommands()` then shows a notice with what `describeUnreadProfiles()` says, so that
  somebody who writes a preset by hand learns what is wrong.
- `updateBuiltInProfiles()` in `core/settings/profileUpdates.ts` brings the profiles from the stored
  `presetsVersion` to `PRESETS_VERSION`, which is in `defaultProfiles.ts`. A stored built-in profile which is still
  as an entry of `OLD_BUILT_INS` describes it becomes the built-in profile of now, and one which the user has changed
  stays. The profiles in `NEW_PRESETS` are added if they came with a higher version than the stored one. They cannot
  be added whenever they are missing, because the user may have deleted them.
- The settings of older versions are read once: `openOutputFile` and `revealOutputFile` become `afterExport`, and
  `odtAddon` in `preview` becomes `removeOdtAddonFiles`. `workspace/oldOdtAddon.ts` then removes the folder
  `pandoc-preview-addons` from the configuration folder of the vault when the export is first used. Older
  versions could download WebODF into it.

## The Export Dialog

`PandocExportModal` puts together what is in `gui/obsidian/exportDialog/`:

```text
FileTypeTiles        the types of files
OptionsColumn        the switch between both views, warnings, and problems of the options
  PresetBar          the presets of the type, if they matter
  SimpleOptions      a few plain controls, one SimpleControlView each
  AllOptions         categories, search, and one OptionRowView for each option
    FileOptions      the note, the formats, and the output file, at the top of "In use"
  CommandView        the command which runs, with Copy. Both views have it
ExportPreviewPane    the preview
ExportStatusBar      progress, or why the export has failed
ExportFooter         the name and the folder of the file, and Export
```

`PandocExportModal` makes one `ExportDialog` (`dialog.ts`) for `OptionsColumn`, which hands it down. The parts for
the options of a preset only know the `OptionsDialog` in it, as the preset editor has them too. The other parts get
what they use: `FileTypeTiles` the controller, `ExportFooter` and `ExportPreviewPane` a config with functions, and
`ExportStatusBar` the notices. `onChange()` updates the parts where they are, for example while the user
types. `render()` draws the options anew, for example when another preset is selected. The parts know a row by its
object, so call `render()` after rows were added, removed, or replaced.

The dialog makes the plans anew 150 ms after the last change, and the search of “All options” looks 100 ms after the
last key. The preview waits as long as `debounceMs` of the settings says.

Both views only read and write `optionRows` of the draft, so that they always agree. What the rows mean is in
`core/options/`:

| File | Has |
| --- | --- |
| `optionRows.ts` | finding the rows of an option, however it is written |
| `simpleControls.ts`, `simpleValues.ts` | the plain controls, and their values in the rows. A value which a control does not know is *custom*, and only an action of the user replaces it |
| `optionInfo.ts`, `knownVariables.ts` | names, categories, and defaults of options and variables. Also `words`, which the search finds although Pandoc does not use them, and `usedFor`, the types of files for which an option does something |
| `optionEntries.ts` | what “All options” lists and finds, from the catalog and these names |
| `pastedArguments.ts` | rows from a typed option or a pasted command |
| `usedOptions.ts` | which options the command has: those of the preset, and those which the export plans for the note. Removing them, and bringing them back |
| `rowOrder.ts` | when the order of the rows counts, so that an option which was taken out and put back is no unsaved change |
| `plannedValues.ts` | what the plugin or the note uses for an option which the preset does not set |

`PdfWarnings` shows the warning and the notice of a `PdfPlan`. It is above the options of both views, does not
scroll with them, and is kept when they are drawn anew. `SimpleOptions` has `PdfFontOptions` and `CitationOptions`.

“In use” lists the arguments of all plans like the rows of the preset. A planned row gets into the draft once the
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

The button is in `ExportFooter`. The command “Export with previous pandoc settings” starts at
`PandocExportManager`. Both show their notices with `runExportWithNotices()`. The controller runs one export at a
time.

1. `planRun()` reads the note with `readNoteSource()`. If Pandoc is installed, `planExport()` in
   `core/export/plans.ts` makes the plans: `planCitations()` ([below](#citations)), then `planPdf()` for PDF files
   ([below](#pdf-files)), which also gets the cited entries, as the fonts need their characters too, and then
   `planFormat()` ([below](#types-of-files)). The plans come first, because they name files which the output must
   not replace.
2. The *requested* path is the output folder with the name of the note: `${outputPath}`. If the user has typed a
   name in the dialog, it is `outputName` of the request, and no other name is tried. `applySaveAs()` in
   `core/export/saveAs.ts` makes a profile with its own `-o` follow the name and the folder of the dialog.
3. `buildExportVariables()` makes all variables, and `buildPandocEnv()` the environment. Previews,
   dialogs and settings use the same functions.
4. The `-o` option of the profile makes the *profile* path of it. For example, the built-in profile for PDF slides
   writes `${outputDir}/${outputFileName}.pdf`.
5. `outputPlans()` in `core/export/outputPlan.ts` lists all files which the command reads: the note, the values of
   the options, the files of the citations, and what the plans add. If the export would overwrite one of them, it
   tries `<name> (export)`, `<name> (export 2)` and so on.
6. If the file exists, the user can choose another one. This is the *written* path. The workflow refuses a file which
   the command reads. It compares the text of the paths, as the dialogs do, and then asks `isSameFile()`, which also
   knows links. Any new way to choose the output must go through this check. Options of the profile such as
   `--extract-media` and `--log` write more files. The check knows those of `--log`.
7. If a plan has a problem, the export stops here, before the folder of the output is created.
8. `applyPlans()` adds what the plans need to the `extraArgs` of a copy of the profile: the format first, then the
   citations, then the engine and the fonts. Extra arguments come last in the command, so `--citeproc` is after all
   filters. The stored profile does not change.
9. `buildPandocProfileArgs()` makes the arguments of this copy. For `markdown` input, `bundledSyntax.ts` adds the
   bundled reader and filters here, so that stored profiles do not change. It also leaves out those
   which the text of the note does not need, so the dialog reads the note for the command it shows.
10. `runPandoc()` runs Pandoc in the folder of the note, with the folder of the engine in its `PATH`. PDF slides go
    the same way, with the format `beamer` and an output file which ends with `.pdf`.
11. For web pages and web slides with formulas, `drawFormulas()` then changes the file. The profile and the folder
    are remembered, and the file is opened or shown, as `afterExport` says. After Pandoc succeeded, problems such as
    a file which cannot be opened do not make the export fail. They go to the console.

The dialog makes the same plans with `planExport()` and applies them with `applyPlans()`, for the command which it
shows and for the rows in “In use”. So do not plan or apply in another place.

A profile with `type: 'custom'` has no plans. `buildShellCommand()` in `core/templates/shellCommand.ts` makes its
command, and `runShell()` runs it. The values of the variables are never text of the command, as the name of a note
could then run a program. They are in the environment of the shell:

- On Linux and macOS, `${name}` stays in the command, and the shell reads it.
- On Windows, it becomes `%name%`. The Command Prompt puts the value into the text before it reads the command. So
  the export does not start if a value has `"` or a line break, or, where the variable is not in double quotes,
  one of `& | < > ^ ( )`.

An export can take minutes, so it has no time limit. Instead, the user can cancel it. An `AbortSignal`
goes down to `PandocSystemPort`, and `processes.ts` ends Pandoc together with the programs which it has
started, such as LaTeX. On Linux and macOS, the group of the process gets `SIGINT`, after which Pandoc removes its
temporary files, then `SIGTERM`, and then `SIGKILL`, one second apart, as long as a process is left. On Windows,
`taskkill` ends them at once, so Pandoc can leave files there. A cancelled run has always failed, whatever the
process says. Cancelling also stops an export which runs again after a problem was solved. Calls which only
ask Pandoc something have the limit `QUERY_TIMEOUT_MS`.

## Types Of Files

`core/formats/` has what the note and the type of file need. Stored profiles do not change, and nothing is downloaded.

- `detectNoteFormat()` makes the variable `fromFormat` from the text of the note, without its code.
- `planFormat()` makes a `FormatPlan` with arguments. Options of the user win, and with a file of defaults, which the
  plugin does not read, it adds nothing.
- `FormatFiles` in `gui/` writes the files for these arguments into the folder of the plugin once they are used:
  [reveal.js](../reveal/README.md), and the Word file of the installed Pandoc with lines for tables.
- For formulas, Pandoc writes MathML with the TeX code inside. The option for it is `--math-method=mathml` from
  Pandoc 3.11 on, and `--mathml` before. After Pandoc, `drawFormulas()` replaces the MathML with what the
  MathJax of Obsidian draws, and puts the fonts which are used into the page. It draws in turns, so that the window
  can do other work, and each formula once. If that fails, the MathML stays, which browsers can show too.

## PDF Files

`core/pdf/` decides how a note becomes a PDF. Stored profiles do not change.

```text
readPdfOptions()        what the preset and the properties of the note already say, which always wins
readNoteCharacters()    the characters which the fonts of LaTeX lack, by script
findLatexEngines()      pdflatex, xelatex, lualatex
PdfFontLibrary          the installed fonts which have these characters
planPdf()  ->  PdfPlan  arguments, fonts with the reason for them, a warning, or a problem
```

- pdfLaTeX is chosen if it can set every character where it stands: in the text, in code, or in a formula. Code
  and formulas have fewer characters. `noteCharacters.ts` has the characters of pdfLaTeX and of the Latin Modern
  fonts as they were measured with TeX Live 2026. It splits the note with `core/utils/noteText.ts`, and remembers
  its answer for the last text.
- XeLaTeX sets the text in one font, and uses others only for CJK and code. So this font needs all
  letters of the note, also the Latin ones. LuaLaTeX has fonts to fall back on for single characters.
- A font which the user has set stays, also without all characters. `describeMissingCharacters()` makes
  the warning of the plan from what the fonts lack. It only counts fonts which the plugin knows.
- `planPdf()` changes from XeLaTeX to LuaLaTeX if that shows more characters, and explains it in
  `PdfPlan.notice`. It does not guess what the packages of the user need.
- The plugin adds no fonts if the note sets its own: with a `\set…font` command or a font package such as `xeCJK` in
  `header-includes`, or with such a class in `documentclass`. It adds none for an engine which is not XeLaTeX or
  LuaLaTeX either, such as `tectonic`.
- A file of `--metadata-file` is not read. A preset with one gets XeLaTeX or LuaLaTeX if one is installed, as the
  file can name fonts, and no fonts from the plugin, as they would replace those of the file.
- `mathCharacters.ts` knows what formulas show. Their letters depend on the engine and not on the font,
  and the symbols on the font, which needs a table `MATH`. Fontconfig does not know this table, so that
  it is also read from the file on Linux. `pdfCharacters.spec.ts` compares all warnings with LaTeX.
- On Linux, `fc-list` tells the characters of all fonts. Elsewhere, `queryLocalFonts()` of Chromium
  gives their files, and `fontFile.ts` reads the table `cmap`. If both are missing, `knownFonts.ts`
  has fonts which each system surely has.
- `isUsableFontName()` protects LaTeX, CSS, and the settings from names with special characters.
- `PdfFontOptions` shows a `FontPicker` for each font of a plan which the user can choose. The choice
  is stored per script in `pdfFonts` of the settings. Neither knows the dialog around it.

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
  properties in Markdown would else have the paths of the style and the sources. A Lua filter which the user has put
  after `--filter` or `--citeproc` in a preset stays there.
- `readBibliographyFile()` returns nothing if it does not surely understand a file. Then nothing is
  said to be missing. Pandoc reads the file itself, and `explainProblem.ts` explains its errors.
- `--citeproc` has no opposite, so “off” is `keepsCitations` of the profile. Pandoc’s own style has no
  name. In settings it is `PANDOC_STYLE`, and as an option `-M csl=false`, which hides that of a note.
- Styles are stored as templates such as `${pluginDir}/csl/apa.csl`, and own files in
  `citations.styleFiles` of the settings. `CitationFiles` in `gui/` changes them.
- `sourceSuggestion.ts` finds the file of the vault which has most of the cited sources. It looks into the first 40
  files, and reads none which is larger than 50 MB.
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
  has the real output. The first row which matches explains the failure, and all that it returns is shown, also an
  `installCommand`.
- `LATEX_FAILURES` is checked before `incompatibleEngine.ts` and `FAILURES`. It has what LaTeX writes if the engine
  is surely not the reason.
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
renderer, and the next one is used if it fails. ODT has two, as no renderer shows ODT files
(`core/preview/odtPreview.ts`): Pandoc makes a DOCX file of the ODT file, which the renderer for DOCX shows, or else
a web page.

The files are in a folder of their own for each process of Obsidian, `<tmp>/obsidian-pandoc-<pid>-<random>`.
`TempFolder` in `os/common/tempFolder.ts` makes it so that only the user can read it. When it is first used, it
removes such folders of processes which have ended, and the folder `obsidian-pandoc-extended-markdown` of older
versions. `dispose()` removes the folder when the plugin unloads. `PandocPreviewSession` ends the process of a run
when the next one begins or the dialog closes, and removes the files of its runs.

A preview runs the options of the preset, which can write more than the output, such as the images of
`--extract-media`. So the variables of a preview name a file in the folder `pandoc-preview-files` next to the
preview file, with the name of the real output (`createPreviewContext()`). Nothing is written beside the note.

The renderers are in `gui/obsidian/renderers/`:

| ID | Shows | How |
| --- | --- | --- |
| `html` | web pages and slides | in a frame which runs no scripts. It loads the images and styles which the page links to |
| `chunkedhtml` | the archive of pages which Pandoc writes for this format | `chunkedHtmlRenderer.ts` and `archivePage.ts` make one page of it, in a frame like that of `html` |
| `epub` | e-books | `epubDocument.ts` and `archivePage.ts` make one page of the documents of the book, without pages, as a book has none. The frame loads nothing from elsewhere |
| `pdf` | PDF files | with the PDF.js of Obsidian (`loadPdfJs()`), so the plugin has none of its own |
| `docx` | Word files, and ODT files as DOCX | docx-preview, see below |
| `pptx` | PowerPoint files | pptxviewjs. `pptxRenderer.ts` keeps its globals off the window, except while it works |
| `text`, `unsupported` | all others | the text, or a message |

fflate unpacks the archives. reveal.js needs scripts, which a preview cannot run. `slideList.ts` has styles which
show all slides one below the other instead.

DOCX files have no pages until something lays them out. docx-preview draws the document into a frame without
scripts (`docxFrame.ts`), so that the styles of the file do not reach the app. `docxSafety.ts` first takes out what
a file could use to put markup into the app, and links which do not lead to the web. `docxPagination.ts` then
measures where the pages end, with the rules in `shared/pageSlices.ts`. It copies and moves nothing: each page
says which part of the document it shows, and the frame moves the document there. The pagination works on the
document of the frame from outside, so the frame needs `allow-same-origin`.

## Lua Filters

The filters in `lua_filter/` do for Pandoc what `src/shared/` does for the views. They cannot share code, so a rule
of the syntax is written twice. Change both, and compare them with the specs in `tests/integration/pandoc/`.
[Fenced divs](fenced-divs.md#development) lists the files for divs.

Core knows four things about the filters, which must stay true when a filter changes:

- which text needs a filter: `findUnusedFilters()` in `core/args/bundledSyntax.ts` looks for `:::`, `<div`, and `{::`
- that `CustomLabelList.lua` needs `CustomLabelReader.lua` as the reader, and the reader `--preserve-tabs`
- their order: the filters of the syntax, then `--citeproc`, then `CitationOutput.lua`
- what a citation is: `readCitedKeys()` reads it with `src/shared/inline/citationReader.ts`, and
  `FencedDivExtendedSyntax.lua` has its own copy

`resources.ts` writes a file only if it is missing or has changed, so that tools which sync the vault do not see new
files at each start.

## Finding A Bug

- **The command.** **Command** in the export dialog shows what runs, with all that the plans add for this note.
  **Copy** copies it for a terminal. If the command is right and the file is wrong, look at the filter in `lua_filter/`.
  If the command is wrong, look at `core/args/` and at the plan which adds the option.
- **What Pandoc and LaTeX wrote.** A failed export has it in `details` of its `PandocProblem`. **Copy details**
  copies it.
- **The console of Obsidian.** The module writes there only what does not stop an export, with `console.warn`: files
  which could not be written at the start, the cache, the list of fonts, the Word file, and what fails after Pandoc.
- **Old options.** Delete `<plugin folder>/pandoc-options-cache.json`.
- **What is stored.** See [Stored Settings](#stored-settings).
- **Types.** Neither the build nor Jest checks them. Run `npm run typecheck`, which checks `src/` and not the specs.

## How To Add

**An action for problems.** Add it to `PandocProblemAction` and `problemActionLabel()`, and to the `actions` of the
problem which offers it. Where it is done depends on what it changes:

- The computer or the settings: `PandocExportManager.solveProblem()`, which returns whether to try again. The dialog,
  the command without the dialog, and the settings all end there.
- The citations: add it to `CITATION_ACTIONS` instead, and do it in `solveCitations()`, which returns a `CitationChange`.
- The preset: twice. `PandocExportController.solveProblem()` changes the draft of the dialog, and `createSolvedRun()`
  of `PandocExportManager` a copy of the stored profile, for an export without the dialog. The actions in
  `ENGINE_ACTIONS` are an example.

**An explanation of an error.** Add a row to `FAILURES` in `core/problems/explainProblem.ts`, before the general row
for LaTeX, and its id to `PandocProblemId`. An id about LaTeX also goes into `isAboutLatex()`, so that
“Use automatic” is offered. An id which ends with `-missing` gets the button “Check again”, and others “Try again”.
Test it in `explainProblem.spec.ts` with the real output.

**A citation style.** See [csl/README.md](../csl/README.md).

**A script for PDF files.** Add it to `SCRIPTS` in `core/pdf/scripts.ts`. With a `tag`, the plugin prefers
`Noto Serif`, `Noto Sans`, and `Noto Naskh` with the name of the script in Unicode, which is `unicode` of the entry,
or else its `name`. If its best fonts have other names, or it has no `tag`, add them to `PREFERRED_FONTS` in
`core/pdf/knownFonts.ts`.

**A plain control.** Add its id to `SimpleControlId` and the control to `SIMPLE_CONTROLS`, both in
`core/options/simpleControls.ts`, and the id to the `controls` of the types in `core/export/fileTypes.ts` for which
Pandoc really uses the option. The order there is the order in the dialog. The citations come after `numbers`.
Without the id in `SimpleControlId`, only `npm run typecheck` fails.

**A built-in preset.** Add it to `DEFAULT_EXPORT_PROFILES` in `core/settings/defaultProfiles.ts`. Raise
`PRESETS_VERSION` there, and add the id with this version to `NEW_PRESETS` in `core/settings/profileUpdates.ts`.
Without the entry, only new users get it. Without the higher version, it comes back after the user has deleted it.
`profileUpdates.spec.ts` fails for both.

**A change of a built-in preset.** Raise `PRESETS_VERSION`, and add what the preset had before to `OLD_BUILT_INS` in
`profileUpdates.ts`, with the new version. Stored copies which the user has not changed then become the new preset.

**A type of file.** Add it to `FILE_TYPES` in `core/export/fileTypes.ts`, with the id of its preset as `builtInId`,
and add this preset as above. A test fails for a type without one.

- `fileTypeOf()` finds the type of a preset by its output format, and takes the first type which has it. So two types
  cannot share a format.
- Add the id to `ALWAYS_COMPLETE_TYPES` if Pandoc always writes a complete document of it.
- A type under “More” counts as a text for other programs, for which options with `source` in their `usedFor` do
  something. If it is a document for readers, add its id to `DOCUMENT_TYPES` in `core/options/optionInfo.ts`.
- Add the id to the `usedFor` of the options and variables which do something for it, in `optionInfo.ts` and
  `knownVariables.ts`.
- Check the preview and the extension as for an output format.

**An output format.** Add it to `OUTPUT_FORMATS` in `core/catalog/bundledCatalog.ts`, or the tests do not see it.
Then add it to a list or a `createFormat()` call in `core/preview/previewFormats.ts`,
and its file extension to `core/export/outputExtension.ts`. A format without an entry in `FILE_TYPES` is under
“Other formats”.

**A preview renderer.** Add an ID to `PandocPreviewRendererId`, write the renderer in
`gui/obsidian/renderers/`, and add it to `RENDERERS` in `rendererPort.ts`. For pages, put one on the
`stage` of a `PreviewPager`, and call `setPageCount()` and `setPageSize()`. For other documents, use
`createFlowPreview()`. Register with `onDispose()` what must be freed. Then name the ID in a `createFormat()` call
or a stage in `core/preview/previewFormats.ts`, or nothing uses it. Its styles go to `Pandoc Export: Preview` in
`styles.css`. A file decides what a preview shows, so show it in a frame without scripts, and check a new library
with `npm run review:bundle` ([Development](development.md#the-build)).

**An option of Pandoc.** Usually there is nothing to do. `loadPandocOptionCatalog()` asks the installed Pandoc for
its options with `--help`, and for its formats, extensions, and highlight styles. `--help` says which options there
are, and describes none. The descriptions come from `man pandoc`, and from `metadata/pandoc-options.man.txt` where
the manual has none, as on Windows. `man` runs with the fixed layout in `MAN_ENV`, and the parser reads its columns.
The answers are kept in the `CACHE_FILE` of `catalogCache.ts`, in the folder of the plugin, until the version of
Pandoc or of the plugin changes. So for the options, opening a dialog only starts `pandoc --version`. Delete this
file after changes of the parsers in `core/catalog/`. For a new version of Pandoc:

1. Replace `metadata/pandoc-options.man.txt` with the section OPTIONS of
   `MANWIDTH=80 MANROFFOPT=-rHY=0 man pandoc | col -b`.
2. Update the lists in `core/catalog/bundledCatalog.ts`, and the descriptions in
   `core/catalog/extensionDescriptions.ts`.
3. Run the tests. They fail for output formats without a preview or a file extension, and for options without a
   name in `core/options/optionInfo.ts`. Only write a `standard` there which the manual states. Users of a newer
   Pandoc see its new options with their flag and the text of the manual.
4. An option which does more if it is there several times goes into `REPEATABLE_OPTIONS`, and one which a profile
   stores in a field of its own into `FIELDS_BY_NAME`, both in `core/catalog/optionSpecs.ts`.
5. Set the version in `.github/workflows/check.yml` and in `citations.spec.ts`, which else skips the comparison of
   the samples without a word. Make the samples anew ([csl/README.md](../csl/README.md)), and
   `THIRD-PARTY-NOTICES.md` with `npm run notices`.
6. Change the version in [Development](development.md) and [Pandoc export](pandoc-export.md).

Words which newcomers look for, but which are in no name of an option, are the `words` of the option in
`core/options/optionInfo.ts`, or of the variable in `core/options/knownVariables.ts`.

A new type of value, such as `FILE` or `NUMBER`, gets its kind in `OptionValueKind` (`core/types.ts`) and in
`core/catalog/valueSyntax.ts`, and the name of its control in `core/catalog/valueWidgets.ts`. `renderValueControl()`
in `gui/obsidian/modals/PandocCommandValueControls.ts` draws the controls.

**A variable.** Add it to `ExportVariables` and `buildExportVariables()`, and describe it in
[Pandoc export](pandoc-export.md). If it is a path, add it to `withBackslashes()` in
`gui/obsidian/workspace/exportVariables.ts`, which is for Windows. Add it to `VARIABLES` in
`tests/unit/pandoc/draftFixture.ts`.

**A setting of the export.** Add it to `PandocExportSettings`, its default to `DEFAULT_PANDOC_EXPORT_SETTINGS`, and a
line to `normalizePandocExportSettings()`. Without this line, the setting has no default, and a stored value of the
wrong kind is not corrected. `normalizePreviewSettings()` and `normalizeCitationSettings()` only keep the fields which
they name. The control goes to `gui/obsidian/settings/`. Test it in `pandocExportSettingsSection.spec.ts`, and
describe it in [Pandoc export](pandoc-export.md). “Add a setting” in [Architecture](architecture.md#add-a-setting) is
about the other settings of the plugin.

**A field of a profile.** Add it to `PandocExportProfile` and to `ProfileDraft`, and to both `createProfileDraft()`
and `compileProfileDraft()` in `core/profileDraft.ts`, or the dialogs lose it when they save. Add its kind to the
fields in `core/settings/storedProfiles.ts`, so that a stored value of another kind is reported.

**A method of a port.** Add it to the interface in `core/ports.ts`, to the class which implements it,
and to the fake in `tests/unit/pandoc/guiFixture.ts`. Functions ask only for what they use, as in
`Pick<PandocSystemPort, 'readText'>` in `core/export/noteSource.ts`, which keeps their tests short. The specs are not
type-checked, so nothing tells you if the fake lacks the method.

**A Lua filter.** Add it to `lua_filter/`, and to `LUA_FILTER_RESOURCES` in `gui/obsidian/workspace/resources.ts`,
which writes the files into the folder of the plugin. Add its name to the pattern for errors of
our filters in `FAILURES`, and a row to the table in [Pandoc export](pandoc-export.md#lua-filters).

- If only some exports need it, a plan adds it. Name it with `${luaFilterDir}`, like `SLIDE_FILTER` in
  `core/formats/formatPlan.ts`.
- If all Markdown exports need it, add it at the end of `BUNDLED_SYNTAX_FILTERS` in `core/args/bundledSyntax.ts`.
  Pandoc runs the filters in this order, and `findUnusedFilters()` and `readerForFilters()` know the first two by
  their place. Say in `findUnusedFilters()` which notes do not need the new one. Stored presets then differ from the
  built-in ones, so raise `PRESETS_VERSION` and update them in `profileUpdates.ts`.

Jest replaces `.lua` files with one line, so only the specs in `tests/integration/pandoc/` run a filter.

## Tests

- `tests/unit/pandoc/` runs without Pandoc. A spec has the name of the file which it tests. The folders there are
  features and not layers, so look for the name.
- The fixtures: `guiFixture.ts` has fakes for the ports, `exportDialogFixture.ts` opens the export dialog and uses it
  like a person, `draftFixture.ts` is for drafts, and `catalogFixture.ts` for the catalog. `desktopFixture.ts` puts
  fakes in the place of modules of Node, and `popoutFixture.ts` moves an element into the document of another window.
  `pdf/pdfFixture.ts` and `citations/citationFixture.ts` are for these two plans.
- The code in `os/` loads modules with `window.require`, which Jest gets from `tests/jestSetup.ts`.
- `tests/integration/pandoc/` calls the installed Pandoc with the built-in profiles and the filters.
  `createRealManager()` in `managerFixture.ts` makes a `PandocExportManager` which exports the files of a folder
  without a window of Obsidian. A test whose programs or fonts are missing is skipped, and says what it needs
  (`tools.ts`):

  | Spec | Needs |
  | --- | --- |
  | all which export or run a filter | Pandoc |
  | `citations.spec.ts` | for its PDF tests `xelatex`, `pdflatex`, and `pdftotext`. For the samples of the styles Pandoc 3.14 |
  | `pdfExport.spec.ts` | `pdflatex`, `xelatex`, `lualatex`, the tools of Poppler, `fc-list`, and the fonts which the spec names at its top |
  | `pdfCharacters.spec.ts` | `xelatex`, `lualatex`, `fc-list`, and its fonts. Some tests also `pdflatex` |
  | `fontFile.spec.ts` | `fc-match` of fontconfig |
  | `cancelledRun.spec.ts` | Linux or macOS |

  GitHub only has Pandoc 3.14. So the PDF tests only run on a computer with TeX Live. After a change of
  `core/pdf/`, look at the lines which start with `SKIPPED` in the output of `npm test`.
- `tests/e2e/specs/` tests dialogs and previews in Obsidian: `pandocExport*`, `pandocPreset*`,
  `pandocPdfGuidance`, `pandocCitations`, and `pandocPagePreviewShapes`. Run them after
  changes of the layout, the renderers, or texts and class names which they look for.
