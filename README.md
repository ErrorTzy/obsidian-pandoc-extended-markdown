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

On desktop, the plugin can also export notes to DOCX, PDF, HTML, LaTeX, and all other formats of [Pandoc](https://pandoc.org), with a preview. This is optional: turn on **Enable pandoc export** in the settings, and run the command **Export with pandoc**.

Titles, references, and labels look like in Obsidian, because the export adds the Lua filters of the plugin. You can also use them on the command line. See [Pandoc export](docs/pandoc-export.md).

## Development

```bash
npm install
npm run dev
npm run build
npm run lint
npm run lint:obsidian
npm test
```

See [Development](docs/development.md) and [tests/README.md](tests/README.md) for repository layout and test guidance.

## Requirements

- Obsidian 1.4.0 or newer.
- Desktop and mobile are supported.

## Support

Report bugs and feature requests in [GitHub Issues](https://github.com/ErrorTzy/obsidian-pandoc-extended-markdown/issues).

## License

MIT. See [LICENSE](LICENSE).

## Author

Created by [Scott Tang](https://github.com/ErrorTzy).
