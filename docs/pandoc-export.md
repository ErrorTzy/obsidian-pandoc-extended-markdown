# Pandoc Export

The plugin can export notes with [Pandoc](https://pandoc.org). The export is optional: it is off by default, works only on desktop, and nothing else in the plugin needs Pandoc. On mobile, the settings only say so, and the commands are not there.

1. Turn on **Enable Pandoc export** in the settings of the plugin.
2. The settings then show whether Pandoc was found, and LaTeX, which PDF files need. If not, they help you to [install it](#what-you-need).
3. Open a note, and run the command **Export with pandoc**, or choose it in the menu of the note. If the export is still off, the command offers to switch it on.
4. Choose what kind of file you want, and press **Export**. The first time, it is a Word file.

**Export with previous pandoc settings** exports the active note with the preset and the folder of your last export, without the dialog. It uses the preset as it is saved. Before your first export, or if that preset is gone, it opens the dialog. Both commands are only offered for Markdown notes.

## The Export Dialog

- **Word**, **PDF**, **Web page**, **Slides**, and **More** at the top choose the kind of file. **More** has e-books, LibreOffice, Markdown, LaTeX, wikis, and others. Slides can be a PowerPoint file, PDF slides made with LaTeX Beamer, or web slides made with reveal.js.
- **Simple** has the choices which most people need for this kind of file, such as the paper size, a table of contents, or the look of a Word file.
- **All options** has [everything which your Pandoc can do](#all-options).
- **Save as** at the bottom has the name and the folder of the file. A name which you type there is only for this export.
- **After the export** says whether the plugin opens the file, shows it in its folder, or only shows a message. It opens the file until you choose something else. The last choice stays for all exports, unless a preset has one of its own.

The dialog starts with the kind of file which you exported last. For each kind, and for the three kinds of slides, it remembers the last preset.

Both views change the same options. If an option has a value which **Simple** does not offer, it shows **Custom:** and the value there, and the value stays until you choose something else.

There is no need to set up filters. Exports and previews of notes in Pandoc's `markdown` add the [bundled filters](#lua-filters) which the note needs by themselves.

## What You Need

The plugin installs nothing by itself. Where a program is missing, it shows a link, and **Check again**, which finds the program without a restart of Obsidian. It also shows a command to copy if it knows the package manager of your system.

| | For | Windows | macOS | Linux |
| --- | --- | --- | --- | --- |
| [Pandoc](https://pandoc.org/installing.html) | all exports | installer | installer | package `pandoc` (`pandoc-cli` on Arch and openSUSE) |
| LaTeX | PDF files and PDF slides | [MiKTeX](https://miktex.org/download) | [BasicTeX](https://www.tug.org/mactex/morepackages.html) | [TeX Live](https://www.tug.org/texlive/) with XeTeX, from the packages of your system |

Programs are found in your `PATH` and in the usual folders of their installers. For another place, enter **Pandoc path**, or press **Locate it…** where Pandoc is missing, which saves the file as **Pandoc path**. If the file in **Pandoc path** does not exist any more, the export uses the Pandoc which it finds.

BasicTeX has no package for Chinese, Japanese, and Korean. Install it with `sudo tlmgr install xecjk`.

If Obsidian is installed as a Flatpak, it cannot use the LaTeX of the system. The plugin then names TeX Live for Flatpak instead, which is a large download.

The export needs Pandoc 3.0 or newer, and is tested with Pandoc 3.14. An older Pandoc lacks some options, so the dialog only offers those which your Pandoc has. If an export fails for this reason, the plugin says that Pandoc is too old, and links to the newest one.

## PDF Files

The preset **PDF**, like the one for PDF slides, chooses the program and the fonts for each note, from its text and properties:

- pdfLaTeX if its fonts have all characters of the note where they stand. Its fonts for code and for formulas have fewer characters than the font for the text.
- XeLaTeX for others, such as Chinese, Cyrillic, or Greek.
- LuaLaTeX for emoji, and for scripts whose letters change their shape, such as Arabic, Hebrew, Hindi, or Thai.

If one is not installed, the next one is used as far as it has the characters.

If it takes LuaLaTeX because XeLaTeX would lose characters, the dialog says so, and offers **Use XeLaTeX**.

Some LaTeX packages and classes only work with one of these programs. The plugin does not guess this: if an export or a preview fails, it reads from the message of LaTeX which program is needed, and offers to use it. If LaTeX does not say it, the plugin suggests another program which is installed.

When LaTeX lacks characters, the export dialog shows a list of fonts for them. It only has installed fonts with all of these characters, and the plugin remembers your choice for each script. Formulas do not count, as LaTeX has a font of its own for them. If no font fits, the plugin links to free ones. On Windows and macOS, an old installer of Obsidian only knows the fonts of the system. The dialog then says so: download Obsidian again and install it.

Before the export, the dialog warns of characters which the PDF will lack, such as emoji without a font for them, or Chinese in a font which you have set yourself and which does not have it. Your font stays as it is. If LuaLaTeX is installed, it takes other letters and symbols which your `mainfont` or `monofont` lacks from another font.

The warning also covers code and formulas:

- Words in formulas need `\text{…}`, such as `$\text{скорость} = 5$`. Without it, only Chinese, Japanese, and Korean are shown, and only by LuaLaTeX, which the plugin then takes if it is installed. In a note with such text, LuaLaTeX also shows Cyrillic in formulas.
- A `mathfont` must be made for formulas, such as STIX Two Math. LaTeX ignores others, and uses its own.

For Chinese characters, the property `lang` such as `zh-TW` or `ja` decides which variant they get. Without it, the plugin finds it out from the text.

What you set yourself wins, in the options of the preset, or else in the properties of the note:

```yaml
---
pdf-engine: lualatex
CJKmainfont: Noto Serif CJK SC
mainfont: Libertinus Serif
---
```

In `pdf-engine`, a note can only name `pdflatex`, `xelatex`, `lualatex`, `tectonic`, `typst`, or `weasyprint`, so that a note from someone else cannot run other programs. If the program which a note or a preset names is not installed, the plugin says who names it.

The plugin adds no fonts in these cases:

- The property `header-includes` sets a font with a command such as `\setmainfont`, or loads a package for fonts, such as `xeCJK`.
- The property `documentclass` is a class with its own fonts, such as `ctexart`.
- The program is not XeLaTeX or LuaLaTeX. This is so for pdfLaTeX, `tectonic`, and programs which are not LaTeX.
- The preset has a file with properties (`--metadata-file`). The plugin does not read this file, which can name fonts. It then takes XeLaTeX or LuaLaTeX if one is installed.

If you name pdfLaTeX yourself and it lacks characters of the note, the failed export offers **Use XeLaTeX** or **Use LuaLaTeX**.

A few words from right to left in a text from left to right can come in the wrong order.

## Citations

Citations such as `[@smith, p. 3]` and `@smith` become text in the style which you choose, and the list of references goes to the end. This works for all kinds of files except **Bibliography (BibTeX)**, which lists the sources themselves, and commands of your own. The note must be read as Pandoc's `markdown`, or with the extension `citations`. The export dialog shows it under **Citations** if the note cites sources. References to [fenced divs](fenced-divs.md) and numbered examples are not citations.

**Sources from** is the file with your sources: BibTeX or BibLaTeX (`.bib`), CSL (`.json`, `.yaml`), or RIS (`.ris`), such as Zotero writes. Sources in the property `references` of the note are always used. The files come from the first of these which exists:

1. The options `--bibliography` of the preset.
2. The property `bibliography` of the note.
3. The file in the settings under **Citations**, but only if the note has no `references` either. It is only used if it has at least one of the cited sources, so that a name such as `@someone` stays as it is.

Without any, citations stay as written. The dialog then offers a `.bib` or `.json` file of the vault which has some of the sources. For this, it looks into 40 such files at most, and into none which is larger than 50 MB. The file which you choose there becomes the file in the settings, so it is used for all notes which name none.

The dialog also names sources which are missing in the file.

**Style** has the common styles and your own files, each with a sample:

- 15 styles come with the plugin: two of Chicago, four of GB/T 7714 (2025 and 2015), APA, MLA, IEEE, Vancouver, Harvard, Nature, AMA, ACS, and AMS.
- **Add a .csl file…** adds another one. [zotero.org/styles](https://www.zotero.org/styles) has thousands. The plugin only remembers where the file is. Some of them only refer to another style, whose file you need instead.

What you set in the preset wins, then the property `csl` of the note, and then the style in the settings. Without any, it is GB/T 7714—2025 with numbers for notes in Chinese, and Chicago with author and date for all others. The property `lang`, or else the text, says whether a note is in Chinese.

```yaml
---
bibliography: Papers/library.bib
csl: styles/institute.csl
nocite: "@jones, @miller"
---
```

If the file of the style or of the sources is gone, the export stops before it writes anything, and asks what to do.

The list gets the heading “References”, unless the property `reference-section-title` has another one, or the note ends with a heading. The plugin knows this heading in Chinese, Japanese, Korean, German, French, Spanish, Italian, Dutch, Polish, Portuguese, and Russian, and writes it in English for all other languages. For another place, put `::: {#refs}` and `:::` there, below a heading of your own. The plugin then adds none.

Switch **Citations** off to keep them as written, for example for a program which reads them itself. The plugin also leaves them alone if a preset has `--natbib`, `--biblatex`, a defaults file, a file with properties (`--metadata-file`), or a citeproc filter of its own.

## If An Export Fails

The plugin says what is wrong, and has buttons for what helps, such as **Use automatic** for a **PDF program** of the preset which is missing or cannot set the note. **Details** has the message of Pandoc or LaTeX, and **Copy details** copies it, for example for a bug report. An export which succeeds also tells you about characters, images, and cited sources which are missing in the file.

After an export which has failed, the dialog stays open, and shows the reason above the name of the file.

## Output Files

**Default output folder** in the settings says where files go: **Folder of the note**, **Folder of the last export**, **Vault**, or **Another folder**, which is the **Custom output folder**. A relative one is a folder in the vault, and `~` at its start is your home folder. In the dialog, the button next to the name chooses another folder. For a path with variables, change **Save to** at the top of **In use** in **All options**.

If the file exists, you can replace it or choose another file, unless **Ask before replacing files** in the settings is off.

An export never replaces the note or another file which its command reads, such as a list of sources, a citation style, a file which the plugin adds for this note, or the lists of sources which you chose in the settings. It does not know the files which a defaults file (`-d`) names. Where the output would have the path of the note, as for the preset **Markdown** in the folder of the note, it is called `<name of the note> (export).md`, or `(export 2)` if the command reads that file too. If you or the option `-o` of a preset choose such a file yourself, the export does not start. In a command of your own, this protects only the file in `${outputPath}`.

The preset **LaTeX** also copies the images of the note into the folder `<name of the file>-media` next to the `.tex` file, which then names them there.

One export runs at a time. A long export can be stopped with **Cancel** in its message or **Cancel export** in the dialog. The output file can then be missing or incomplete, and on Windows, Pandoc can leave temporary files.

## Preview

The dialog shows what Pandoc writes:

| Format | Preview |
| --- | --- |
| HTML and slides in HTML | The page. Slides made with reveal.js are shown one below the other, as the preview runs no scripts |
| PDF | The pages, drawn by the PDF viewer of Obsidian |
| DOCX, PPTX | The pages, drawn by JavaScript libraries in the plugin |
| EPUB, and web pages in several files (`chunkedhtml`) | All chapters or pages as one page to scroll |
| ODT | The pages of a Word version which Pandoc makes of the file, else an HTML version by Pandoc |
| All others | The text |

Word and LibreOffice can break lines and pages at other places.

A preview is written to a temporary folder of your system, with all files which its options write, and never beside the note. The plugin deletes these files.

A button hides the preview, which then does not run, and makes place for **All options**.

A change of the command stops a preview which is not finished, and starts a new one. **Stop** only stops it.

## All Options

The options are in categories. **In use** has all options of the command with their values, sorted by category. Each category shows how many of its options are in use. In a category, the names of options in use are bold, and the others are grey.

- Each option has a name in plain words, and shows in grey what Pandoc does without it. Click the name for a description, its name in Pandoc, and the line in the command. Fields for files and folders have a folder button to choose one. `$` suggests the [variables](#variables), whether you type it or click it at the end of the field.
- Set a value to use an option. **Reset** takes it back. Options which Pandoc accepts several times, such as filters, have **+ Add another**.
- The search looks into all categories, and also knows words which Pandoc does not use, such as `page size` or `Word template`. It shows the 40 best options. It also takes an option as in a terminal, such as `--dpi=300`, or a whole command. The input, the formats, and the output file of a pasted command are left out, and so is what the export has anyway.
- **In use** starts with the note, the formats with their extensions, and the output file. Relative paths start in the folder of the note.
- **In use** also has what the plugin sets for this note: its [filters](#lua-filters), the folders of the images, the options for [citations](#citations) and formulas, and the program and fonts of a PDF. You can change them like any other option, and remove those which are not needed for a file. **Bring back removed options of the plugin** undoes that.
- **Command** shows what runs. **Copy** copies it for a terminal, on Windows for the Command Prompt.

An option which your Pandoc does not know stays in the preset, and is used as it is written.

## Presets

A preset is a set of options for one kind of file. The plugin has one for each kind. As long as you change nothing, you do not see them.

- After a change, **Save as preset…** keeps it under a new name. **Undo changes** goes back to what was saved last. An export can also use changes which are not saved, and then offers to save them.
- If a kind of file has several presets, or one which you have changed, the dialog shows them. The menu next to them can save, rename, duplicate, and delete the preset. For a preset of the plugin, **Restore built-in version** brings back its options, which is not saved before you save the preset.
- The dialog asks before it deletes a preset, and then deletes it immediately. The last preset cannot be deleted.

**Manage presets** in the settings, or **Manage presets…** in the menu of the export dialog, opens an editor for all presets. It lists them by their kind of file, and has the same **Simple** and **All options** as the export dialog.

- **New preset** asks for the kind of file, and starts with the options which it needs.
- Click the name above the options to change it. The menu next to it can undo your changes, duplicate or delete the preset, or, for a preset of the plugin, bring back its options with **Restore built-in version**.
- **Citation style** and **After the export** are only for this preset. Leave them as they are to use what the note, the settings, or your last export say.
- Nothing changes before you click **Save**, which saves all presets. A deleted preset stays in the list until then, with **Undo**.
- **Bring back built-in presets** is there if you have deleted presets of the plugin.

The paths and the command are examples for the note which is open. If you came from the export dialog, it opens again when you close the editor.

Both dialogs ask before they close with unsaved changes.

A preset can also run a command of your own. The editor can change it, but it can only be added in `data.json` in the folder of the plugin, in `profiles` of `pandocExport`:

```json
{
    "id": "my-command",
    "name": "My command",
    "type": "custom",
    "shell": true,
    "extension": ".pdf",
    "commandTemplate": "my-script \"${currentPath}\" \"${outputPath}\""
}
```

It is then below **More**, as **Your command**. It has no preview, because it would write the real output file, and the plugin adds no filters to it.

- The command only runs with `"shell": true`, which is **Allow this command to run** in the editor. A shell runs it, so it can do anything on your computer.
- The values of the [variables](#variables) are not put into the text of the command. The shell gets them as environment variables, so that the name of a note cannot run a program. Write each variable in double quotes, as in `"${currentPath}"`.
- On Windows, the Command Prompt runs the command. The export does not start if a value has a double quote or a line break, or if a variable outside of double quotes has a value with one of `& | < > ^ ( )`.

If the plugin cannot read a preset in `data.json`, it says so in a notice when it starts, with the reason. The preset stays in the file under `unreadProfiles`, and is read again once it is right. Settings which a newer version of the plugin has written stay in the file too.

## Variables

Options, commands, and environment variables can contain variables such as `${currentDir}`. A variable which does not exist stays as it is.

| Variable | Value |
| --- | --- |
| `vaultDir` | Folder of the vault |
| `pluginDir` | Folder of the plugin |
| `luaFilterDir` | Folder of the bundled filters |
| `currentPath`, `currentDir` | The note, and its folder |
| `currentFileName`, `currentFileFullName` | Name of the note without and with extension |
| `outputPath`, `outputDir` | The output file, and its folder |
| `outputFileName`, `outputFileFullName` | Name of the output file without and with extension. It differs from the name of the note if the output would replace the note |
| `outputExtension` | Extension of the output file |
| `attachmentFolderPath` | Folder for attachments in the settings of Obsidian |
| `embedDirs` | Folders of all files embedded in the note, as a list for `--resource-path` |
| `fromFormat` | `markdown` with the extensions which the note needs ([below](#what-is-detected)) |
| `metadata` | Properties of the note as JSON |

All paths of folders and files are absolute.

**Advanced Pandoc settings** has three more things:

- **Preview refresh delay** is how long the preview waits after a change before it runs again: 700 milliseconds, or any time from 250 to 5000.
- **Pandoc process environment** sets environment variables for Pandoc. The values can also contain those of your system, for example `/opt/pandoc/bin:${PATH}` for `PATH`. On macOS, `${PATH}` there also has the folders of Homebrew and MacTeX, which Obsidian does not get from the system. Without a value of yours, `TEXINPUTS` has the folder `textemplate` in the folder of the plugin before the folders of your system. Put LaTeX classes and packages of your own there (`.cls`, `.sty`). The plugin does not make this folder.
- **Use environment variables in presets** allows the variables of your system in presets too, and suggests them with their values. It is off by default, because the values can be secret.

### What Is Detected

Pandoc's `markdown` already reads all of its kinds of tables, and most other syntax. The presets read notes as `${fromFormat}`, which adds an extension only if the note uses it:

| Extension | If the note has |
| --- | --- |
| `wikilinks_title_after_pipe` | `[[Note]]` or `[[Note\|text]]` |
| `mark` | `==highlights==`. For PDF files and LaTeX only if all of them are in plain English letters, as LaTeX cannot set others |
| `autolink_bare_uris` | web addresses without brackets |
| `lists_without_preceding_blankline` | a list directly below a line of text. A numbered list counts there only if it starts with `1.` or `1)` |

Code in fences and in backticks is not looked at, so `[[ -f x ]]` in a code block does not count as a link. To choose the extensions yourself, change **Read the note as** in **All options**.

The plugin also adds what some kinds of files need:

- **Web pages and web slides**: formulas look like in Obsidian, and need no script. **Everything in one file** puts the images and styles of a web page into the file, and reveal.js into web slides, so that the file works without internet and can be mailed. It is on until you switch it off.
- **Word**: tables get lines. Pandoc's own Word file has almost none. If you choose a Word file under **Look**, or have a `reference.docx` in the data folder of Pandoc, that is used instead. The plugin also adds none if the preset names a data folder (`--data-dir`).
- **PowerPoint**: a table and a code block with several lines on one slide get a slide each, as Pandoc would put one on top of the other.

With a defaults file (`-d`) in the preset, the plugin adds none of these, as it does not read this file.

## Lua Filters

Pandoc does not know the syntax which this plugin adds. On desktop, the plugin writes these files to the folder `lua_filter` in its own folder when it starts, also while the export is off, so that you can use them on the command line. It only writes those which are missing or have changed. They are also in `lua_filter/` of the repository:

| File | Purpose |
| --- | --- |
| `FencedDivExtendedSyntax.lua` | Filter for the titles, numbers, references, and shorthand of [fenced divs](fenced-divs.md) |
| `CustomLabelList.lua` | Filter for custom label lists such as `{::P(#a)} text` and their references |
| `CustomLabelReader.lua` | Reader which replaces `-f markdown`, and keeps what the filters need from the source |
| `SlideTables.lua` | Filter which starts a new PowerPoint slide between a table and a code block with several lines |
| `CitationOutput.lua` | Filter which exports with [citations](#citations) run last. It keeps the paths of your files out of the output, and citations readable in OPML |
| `CustomLabelSupport.lua` | Part of the reader and `CustomLabelList.lua`, which has to be in the same folder |

### On the Command Line

Keep the files in one folder, and give Pandoc the reader and the filters in this order:

```bash
pandoc input.md --preserve-tabs -f lua_filter/CustomLabelReader.lua \
    --lua-filter=lua_filter/FencedDivExtendedSyntax.lua \
    --lua-filter=lua_filter/CustomLabelList.lua \
    -o output.docx
```

- For citations, add `--citeproc` after the filters. Before them, it would take references to divs for missing sources.
- Extensions follow the reader like a format, for example `-f lua_filter/CustomLabelReader.lua-smart`, which also keeps straight quotes in labels like `{::P'}`.
- `--preserve-tabs` is necessary for labels with a tab in them, because Pandoc converts tabs before it calls the reader. The reader itself makes spaces of all other tabs, also in code. So **Keep tabs in code** in **All options** changes nothing for notes which this reader reads.
- For fenced divs alone, `--lua-filter=lua_filter/FencedDivExtendedSyntax.lua` with `-f markdown` is enough in most cases. Only the reader finds a list or another block directly below a shorthand opening such as `::: Theorem #thm`.
- Without the reader, `CustomLabelList.lua` misses labels without text after them, does not know escaped ones, and takes labels such as `{::A B}` and `{::A  B}`, which only differ in the number of spaces, for the same.
- Pandoc's `smart` extension, which `markdown` has by default, makes curly quotes of the primes in `{::A'}`. Only the reader keeps them, so use `-f markdown-smart` without it.

The export of the plugin does the same for the input format `markdown` with any extensions. It adds only filters which the preset does not have, and leaves other input formats and custom commands alone.

It leaves out a bundled filter which the note does not need, even if the preset has it: `FencedDivExtendedSyntax.lua` without `:::` or `<div` in the note (or `[!` if you read it with the extension `alerts`), and `CustomLabelList.lua` without `{::`. Only the text of the note itself counts, not that of other input files in the options. If the preset has filters of your own, both stay, because yours could add divs or labels. The editor in the settings is not about a certain note, so its command has both.

### What They Do

Known references become the text which Obsidian shows, also if the div or label comes later. Unknown ones stay as they are, so `[@smith]` is still a citation.

Lists of custom labels become definition lists. In DOCX, ODT, and RTF, they are paragraphs with a bold label and a tab.

A reference to a custom label is known in one of two cases:

- It has the label of an item, apart from primes at the end. With the item `{::Theorem10} text`, `{::Theorem10'}` is a reference, but `{::Theorem1}` is not.
- It is an expression with placeholders which all have a number. Apart from these, it can have one letter at the start, digits, spaces, `+`, `-`, `*`, `/`, commas, parentheses, and primes. So `{::P(#a),(#b)}` becomes `(P1,2)` without an item with this label, but `{::UNDEFINED+(#a)}` stays as it is.

## Files Of The Plugin

Besides the filters, the plugin keeps these in its own folder. It writes them again when they are missing:

| Folder or file | Has | Is written |
| --- | --- | --- |
| `csl` | the citation styles, and two sample notes | when the plugin starts if the export is on, else at the first export |
| `web` | reveal.js | when web slides in one file first need it, for an export or a preview |
| `word` | a Word file with lines for tables, for your version of Pandoc | when a Word file first needs it |
| `pandoc-options-cache.json` | the options of your Pandoc | when a dialog first asks Pandoc for them. Delete it if the options look wrong |
| `data.json` | all settings of the plugin, with the presets under `pandocExport` | when a setting changes |
