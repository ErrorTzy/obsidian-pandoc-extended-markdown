# Pandoc Export

The plugin can export notes with [Pandoc](https://pandoc.org). The export is optional: it is off by default, works only on desktop, and nothing else in the plugin needs Pandoc.

1. Turn on **Enable pandoc export** in the settings of the plugin.
2. The settings then show whether Pandoc was found, and LaTeX, which PDF files need. If not, they help you to [install it](#what-you-need).
3. Open a note, and run the command **Export with pandoc**, or choose it in the menu of the note. If the export is still off, the command offers to switch it on.
4. Choose a preset, and press **Export**. The first time, it is the one for Word.

**Export with previous pandoc settings** exports the active note with the last preset and folder, without the dialog. Both commands are only offered for Markdown notes.

There is no need to set up filters. Exports and previews of notes in Pandoc's `markdown` add the [bundled filters](#lua-filters) which the note needs by themselves.

## What You Need

The plugin installs nothing by itself. Where a program is missing, it shows a link, a command to copy, and **Check again**, which finds the program without a restart of Obsidian.

| | For | Windows | macOS | Linux |
| --- | --- | --- | --- | --- |
| [Pandoc](https://pandoc.org/installing.html) | all exports | installer | installer | package `pandoc` |
| LaTeX | PDF files | [MiKTeX](https://miktex.org/download) | [BasicTeX](https://www.tug.org/mactex/morepackages.html) | [TeX Live](https://www.tug.org/texlive/) with XeTeX, from the packages of your system |

Programs are found in your `PATH` and in the usual folders of their installers. For another place, enter **Pandoc path**, or press **Locate it…** where Pandoc is missing. If the file in **Pandoc path** does not exist any more, the export uses the Pandoc which it finds.

BasicTeX has no package for Chinese, Japanese, and Korean. Install it with `sudo tlmgr install xecjk`.

## PDF Files

The preset **PDF** chooses the program and the fonts for each note, from its text and properties:

- pdfLaTeX if its fonts have all characters of the note.
- XeLaTeX for others, such as Chinese, Cyrillic, or Greek.
- LuaLaTeX for emoji, and for scripts whose letters change their shape, such as Arabic, Hebrew, Hindi, or Thai.

If one is not installed, the next one is used as far as it has the characters.

When LaTeX lacks characters, the export dialog shows a list of fonts for them. It only has installed fonts with all of these characters, and the plugin remembers your choice for each script. Characters in formulas do not count, as LaTeX has a font of its own for them. If no font fits, the plugin links to free ones.

For Chinese characters, the property `lang` such as `zh-TW` or `ja` decides which variant they get. Without it, the plugin finds it out from the text.

What you set yourself always wins, in the options of the preset, or else in the properties of the note:

```yaml
---
pdf-engine: lualatex
CJKmainfont: Noto Serif CJK SC
mainfont: Libertinus Serif
---
```

In `pdf-engine`, a note can only name `pdflatex`, `xelatex`, `lualatex`, `tectonic`, `typst`, or `weasyprint`, so that a note from someone else cannot run other programs. If the property `header-includes` loads a package for fonts, such as `xeCJK`, the plugin adds no fonts. It also adds none for pdfLaTeX, or for programs which are not LaTeX.

A few words from right to left in a text from left to right can come in the wrong order.

## If An Export Fails

The plugin says what is wrong, and has buttons for what helps, such as **Use automatic** for a PDF engine which is missing or cannot set the note. **Details** has the message of Pandoc or LaTeX. An export which succeeds also tells you about characters and images which are missing in the file.

## Output Files

**Default output folder** in the settings says where files go. A relative **Custom output folder** is a folder in the vault. For another path, edit the option `-o` in the dialog.

If the file exists, you can replace it or choose another file, unless **Confirm before replacing files** is off.

An export never replaces the note or another file which its command reads. Where the output would have the path of the note, as for the preset **Markdown** in the folder of the note, it is called `<name of the note> (export).md`. If you or the option `-o` of a preset choose such a file yourself, the export does not start. In a custom command, this protects only the file in `${outputPath}`.

A long export can be stopped with **Cancel** in its message or in the dialog. The output file can then be missing or incomplete.

## Preview

The dialog shows what Pandoc writes:

| Format | Preview |
| --- | --- |
| HTML and slides in HTML | The page |
| PDF, DOCX, EPUB, PPTX | The pages, drawn by JavaScript libraries in the plugin |
| ODT | The pages if **ODT preview support** is installed in the settings, else an HTML version by Pandoc |
| All others | The text |

Word and LibreOffice can break lines and pages at other places.

A change of the command stops a preview which is not finished, and starts a new one. **Stop** only stops it.

## Presets

A preset has the options for one kind of output. You can change them in the export dialog, or all of them with **Edit pandoc export** in the settings.

- **Preset Options** is about the preset itself: its name, and buttons to add, save, or delete it. **Discard unsaved changes** goes back to what was saved last, and **Restore built-in version** to what a preset of the plugin was at first.
- The export dialog asks before it deletes a preset, and then deletes it immediately. In the settings, deletions wait for **Save and close**, and **Bring back built-in presets** adds the presets of the plugin which you have deleted.
- **Command Options** has one row for each option of Pandoc. Relative paths start in the folder of the note. The button `...` searches the options by words in any order, and also knows some words which Pandoc does not use, such as `page size` or `Word template`.
- **Preview command** shows the command. An export can use changes which are not saved, and then offers to save them.

Both dialogs ask before they close with unsaved changes.

A preset can also run a command of your own. It can only be added in `data.json` in the folder of the plugin, in `profiles` of `pandocExport`:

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

The command only runs with `"shell": true`. It has no preview, because it would write the real output file, and the plugin adds no filters to it.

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
| `fromFormat` | `markdown+wikilinks_title_after_pipe`, or `markdown` if Obsidian is set to use Markdown links |
| `metadata` | Properties of the note as JSON |

All paths of folders and files are absolute.

**Advanced Pandoc settings** has two more things:

- **Pandoc process environment** sets environment variables for Pandoc. The values can also contain those of your system, for example `/opt/pandoc/bin:${PATH}` for `PATH`. Without a value of yours, `TEXINPUTS` includes the folder `textemplate` in the folder of the plugin, where LaTeX finds your templates.
- **Suggest runtime environment variables** allows the variables of your system in presets too, and suggests them with their values. It is off by default, because the values can be secret.

## Lua Filters

Pandoc does not know the syntax which this plugin adds. The plugin writes these files to the folder `lua_filter` in its own folder when it starts, and they are also in `lua_filter/` of the repository:

| File | Purpose |
| --- | --- |
| `FencedDivExtendedSyntax.lua` | Filter for the titles, numbers, references, and shorthand of [fenced divs](fenced-divs.md) |
| `CustomLabelList.lua` | Filter for custom label lists such as `{::P(#a)} text` and their references |
| `CustomLabelReader.lua` | Reader which replaces `-f markdown`, and keeps what the filters need from the source |
| `CustomLabelSupport.lua` | Part of the reader and `CustomLabelList.lua`, which has to be in the same folder |

### On the Command Line

Keep the four files in one folder, and give Pandoc the reader and the filters in this order:

```bash
pandoc input.md --preserve-tabs -f lua_filter/CustomLabelReader.lua \
    --lua-filter=lua_filter/FencedDivExtendedSyntax.lua \
    --lua-filter=lua_filter/CustomLabelList.lua \
    -o output.docx
```

- Extensions follow the reader like a format, for example `-f lua_filter/CustomLabelReader.lua-smart`, which also keeps straight quotes in labels like `{::P'}`.
- `--preserve-tabs` is necessary, because Pandoc converts tabs before it calls the reader.
- For fenced divs alone, `--lua-filter=lua_filter/FencedDivExtendedSyntax.lua` with `-f markdown` is enough in most cases. Only the reader finds a list or another block directly below a shorthand opening such as `::: Theorem #thm`.
- Without the reader, `CustomLabelList.lua` misses labels without text after them, does not know escaped ones, and takes labels such as `{::A B}` and `{::A  B}`, which only differ in the number of spaces, for the same.
- Pandoc's `smart` extension, which `markdown` has by default, makes curly quotes of the primes in `{::A'}`. Only the reader keeps them, so use `-f markdown-smart` without it.

The export of the plugin does the same for the input format `markdown` with any extensions. It adds only filters which the preset does not have, and leaves other input formats and custom commands alone.

It leaves out a bundled filter which the note does not need, even if the preset has it: `FencedDivExtendedSyntax.lua` without `:::` or `<div` in the note, and `CustomLabelList.lua` without `{::`. Only the text of the note itself counts, not that of other input files in the options. If the preset has filters of your own, both stay, because yours could add divs or labels. The editor in the settings is not about a certain note, so its command has both.

### What They Do

Known references become the text which Obsidian shows, also if the div or label comes later. Unknown ones stay as they are, so `[@smith]` is still a citation.

Lists of custom labels become definition lists. In DOCX, ODT, and RTF, they are paragraphs with a bold label and a tab.

A reference to a custom label is known in one of two cases:

- It has the label of an item, apart from primes at the end. With the item `{::Theorem10} text`, `{::Theorem10'}` is a reference, but `{::Theorem1}` is not.
- It is an expression with placeholders which all have a number. Apart from these, it can have one letter at the start, digits, spaces, `+`, `-`, `*`, `/`, commas, parentheses, and primes. So `{::P(#a),(#b)}` becomes `(P1,2)` without an item with this label, but `{::UNDEFINED+(#a)}` stays as it is.

The plugin is tested with Pandoc 3.14.
