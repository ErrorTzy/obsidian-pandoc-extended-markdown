# Pandoc Extended Markdown

Pandoc Extended Markdown is an Obsidian plugin that makes common [Pandoc Markdown extensions](https://pandoc.org/MANUAL.html#pandocs-markdown) readable in Live Preview and Reading mode while preserving the original Markdown source.

It focuses on syntax that is useful while writing notes: fancy lists, definition lists, example lists, fenced divs, tables, custom label lists, superscripts, subscripts, list editing helpers, and an optional sidebar panel for navigating structured list-like content.

## Highlights

| Feature | Example | What it does |
| --- | --- | --- |
| Superscript and subscript | `2^10^`, `H~2~O` | Renders Pandoc-style inline super/subscripts. |
| Smart dashes | `--`, `---` | Shows en and em dashes. |
| Underline | `[text]{.underline}` | Underlines Pandoc's `underline` and `ul` spans in Live Preview and Reading mode. |
| Small caps | `[text]{.smallcaps}` | Shows Pandoc's `smallcaps` spans in small caps in Live Preview and Reading mode. |
| Fancy lists | `A.`, `a)`, `(iv)`, `#.` | Renders alphabetic, Roman numeral, and hash auto-numbered lists. |
| Unordered list markers | `-`, `+`, `*` | Keeps `-` as the default round marker, renders `+` as a square, and renders `*` as a hollow round marker. |
| Definition lists | `Term` followed by `: definition` | Renders Pandoc definition lists in Live Preview and Reading mode. |
| Example lists | `(@label) Example` and `(@label)` | Numbers examples and resolves local example references. |
| Fenced divs | `::: {.theorem #thm title="Theorem &"}` | Renders Pandoc fenced divs with optional titles, numbering, local `@id` references, and rail-drag block moves in Live Preview. |
| Tables | Grid, multiline, simple, and pipe tables with `: Caption {#id}` | Renders Pandoc's table syntax in Live Preview and Reading mode, including captions, attributes, spans, and relative column widths. In Live Preview, cells are edited in place. |
| Custom label lists | `{::P} Premise` | Adds custom labels, references, and placeholder numbering. |
| List editing helpers | Enter, Tab, Shift+Tab | Continues lists, cycles ordered marker styles by context, and can renumber affected list items. |
| List panel | Command: `Open list panel` | Shows expandable custom labels, examples, definition lists, fenced divs, and footnotes from the active note. Long labels wrap above their content. |

In Reading mode, extended list items retain rendered images, links, formatting,
code, and math. Parenthesized markers such as `a)` follow the list's numbering
style and starting value.

## Quick Start

Paste this into a note and switch to Live Preview.

```markdown
Water is H~2~O, and 2^10^ is 1024.

A.  First point
B.  Second point
    a. Third point
    b. Fourth point

#. Auto-numbering list
#. Auto-numbering list

- Default round unordered marker
	+ Square unordered marker
		* Hollow round unordered marker

Term
:   A definition list item.

(@) This is a numbered example.
(@intro) This is a citable numbered example

{::P} A custom-labeled premise.
{::Q(#step)} A custom label with placeholder numbering.

See example (@intro), premise {::P}, and step {::Q(#step)}.

::: {.theorem #compact title="Theorem &"}
Every compact metric space is complete.
:::

::: theorem &.& #thm2
This is a sub theorem, using shortcut syntax
:::

See @compact and @thm2

```

Preview:

![Rendering preview](docs/assets/rendering-preview.png)

## Documentation

Start here if you want more than the quick start:

- [Documentation index](docs/README.md)
- [Syntax reference](docs/syntax-reference.md)
- [Customizing CSS](docs/customizing-css.md)
- [Fenced divs](docs/fenced-divs.md)
- [List panel](docs/list-panel.md)
- [Pandoc export](docs/pandoc-export.md)
- [Development](docs/development.md)
- [Architecture](docs/architecture.md)

## Modes And Settings

- Live Preview shows the source of a syntax only where the cursor or the selection is.
- Reading mode shows the same syntax. Tables get the same HTML structure as in Pandoc's output.
- Source mode shows plain Markdown.

Each syntax and each editing helper has a switch in the settings. Two of them change what is read as syntax:

- **Pandoc list lenient spacing** is Pandoc's extension `lists_without_preceding_blankline`: a list can directly follow a line of text.
- **Readable fenced div shorthand** allows `::: Theorem #thm`, which Pandoc only reads with the filter below.

See the [syntax reference](docs/syntax-reference.md) for all settings and commands.

## Pandoc Export

On desktop, the plugin can also export notes to DOCX, PDF, HTML, LaTeX, and all other formats of [Pandoc](https://pandoc.org), and to slides, with a preview. This is optional: turn on **Enable Pandoc export** in the settings, and run the command **Export with pandoc**.

Titles, references, and labels look like in Obsidian, because the export adds the Lua filters of the plugin. You can also use them on the command line. See [Pandoc export](docs/pandoc-export.md).

[Citations](docs/pandoc-export.md#citations) such as `[@smith]` are formatted in one of 15 common styles, such as APA, Chicago, and GB/T 7714, or in one from a file of yours.

## Network Use And Files Outside The Vault

The plugin has no telemetry, needs no account, and costs nothing. Only Pandoc export, which is off by default and works only on desktop, uses the network, files outside of the vault, or other programs. Until you turn it on, it only writes its Lua filters into its own folder inside the vault, on desktop, so that you can use them with Pandoc on the command line.

**Network**

- **Addresses in your notes**: for most formats, Pandoc downloads the images which a note links to, as it puts them into the exported file. The previews of web pages, also of those in several files (`chunkedhtml`), can load the images and styles which a page links to, as a browser would. They run no scripts. The preview of e-books loads nothing.
- **Pandoc, LaTeX, and fonts**: if one is missing, the plugin shows links to download it, which open in your browser, and commands which you can copy. It does not download or install any of them itself.
- **Web slides**: the plugin has [reveal.js](https://revealjs.com) inside, so that exports and previews download nothing. Only if you turn off **Everything in one file**, the slides load it from unpkg.com when somebody opens them.
- **Formulas**: Obsidian draws those of web pages and web slides itself, so that they need no download. If you choose another way under **Formulas in web pages** in **All options**, such as MathJax, Pandoc or the page loads what that needs from the internet.
- **Lists of sources and citation styles**: if a note or a preset names one by its web address, Pandoc downloads it. The plugin itself downloads no styles. Some `.csl` files only refer to another style, which Pandoc would download, so that the plugin stops the export and asks for the file of that style. Its link to [zotero.org/styles](https://www.zotero.org/styles) opens in your browser.

The preview runs the same command as the export, so these downloads also happen when the export dialog is open. The plugin itself downloads nothing, and does not upload your notes.

**Files outside of the vault**

- Exports are written where you choose, which can be any folder. Pandoc also reads the files which the options of a preset name, such as templates.
- For citations, the plugin and Pandoc read the lists of sources and the `.csl` files which you, a preset, or a note name. To suggest a list of sources, the plugin reads up to 40 `.bib` and `.json` files in the vault.
- For PDF files, the plugin reads the installed fonts, to offer those which have the characters of your note.
- For Word files, the plugin asks Pandoc for its folder with your own defaults, and looks whether it has a `reference.docx`.
- Previews are written to a folder of their own in the temporary folder of your system, which only you can read. Its name starts with `obsidian-pandoc-`. What the options of a preview write besides the file, such as images, goes there too, and never beside the note. The plugin deletes the files of a preview when the dialog closes, and the folder when it unloads. If Obsidian has ended without this, the next preview deletes what is left.
- On Linux, when LaTeX is missing, the plugin reads the file `/.flatpak-info` to see whether Obsidian is a Flatpak, as a Flatpak needs another LaTeX.
- Older versions could download WebODF into the folder `pandoc-preview-addons` in the configuration folder of the vault. The plugin removes this folder when the export is first used.

**Other programs**

- The plugin runs Pandoc, which can start others such as LaTeX for PDF files. It also runs `man pandoc` to describe the options, and `fc-list` to list the fonts for PDF files on Linux. On Windows, it runs `taskkill` to stop an export or a preview which you cancel. All of these get the environment variables of Obsidian, as Pandoc and LaTeX need some of them, such as `PATH`. To find Pandoc and LaTeX, the plugin also looks into the folders in which they are usually installed.
- A finished export opens in the default app for its format, unless you choose something else for **After the export** in the export dialog. **Show it in its folder** opens the file manager.
- A preset can run a command of your own in a shell, but only if you add it to `data.json` [yourself](docs/pandoc-export.md#presets) and allow it to run. It gets the paths of the note and the output as environment variables.

## Development

```bash
npm install
npm run dev
npm run build
npm run lint
npm run lint:obsidian
npm run typecheck
npm test
```

See [Development](docs/development.md) and [tests/README.md](tests/README.md) for repository layout and test guidance.

## Requirements

- Obsidian 1.4.11 or newer.
- Desktop and mobile are supported. Pandoc export works only on desktop.
- Pandoc export needs [Pandoc](https://pandoc.org/installing.html) 3.0 or newer, and LaTeX for PDF files. It is tested with Pandoc 3.14. See [what you need](docs/pandoc-export.md#what-you-need).

## Support

Report bugs and feature requests in [GitHub Issues](https://github.com/ErrorTzy/obsidian-pandoc-extended-markdown/issues).

## License

MIT. See [LICENSE](LICENSE).

### Third-Party

`main.js` also has works of others, under their own licenses. [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) lists all of them with their licenses.

- [reveal.js](reveal/README.md) is a work of Hakim El Hattab and its contributors, under the MIT license. Two fonts which come with it are under the SIL Open Font License, each with its own license file.
- The citation styles in [csl/](csl/README.md) are works of the [Citation Style Language project](https://citationstyles.org/) and its contributors, under the [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) license.
- The libraries which draw the previews of Word, PowerPoint, and archive files, and the text about the options from the manual of Pandoc, are named in the notices.

## Author

Created by [Scott Tang](https://github.com/ErrorTzy).
