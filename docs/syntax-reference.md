# Syntax Reference

Pandoc Extended Markdown renders supported Pandoc-style syntax in Live Preview and Reading mode. Source mode stays unchanged.

Inline syntax and references work in headings, table cells, and captions like in other text. Supported syntax families are enabled by default. Custom label lists are a core plugin extension and need the bundled Lua filter for matching Pandoc export.

## Smart Dashes

```markdown
double -- dash
triple --- dash
longer ---- ----- ------ runs
```

In Live Preview and Reading mode, Pandoc smart dash syntax renders `--` as an en dash and `---` as an em dash. Longer runs follow Pandoc's greedy rule: consume triples first, then doubles, and preserve a final single hyphen. That means `----` renders as em dash plus `-`, `-----` renders as em dash plus en dash, and `------` renders as two em dashes.

A backslash takes the first dash off a run: `\--` is shown as two hyphens, and `\---` as a hyphen and an en dash. Inline code, fenced code blocks, and LaTeX inline or block math are not rewritten.

## Superscript And Subscript

```markdown
2^10^
H~2~O
P~a\ cat~
```

- `^text^` renders as superscript.
- `~text~` renders as subscript.
- Escape spaces inside the expression with `\ `. With other spaces, as in `2^n and 3^n`, it is text.
- After a backslash, `^` and `~` are text, as in `\^text^`.
- Inline code, footnotes, and LaTeX math are avoided where possible so the plugin does not rewrite unrelated syntax.

## Underline and Small Caps

```markdown
[Underlined text]{.underline}
[Short class, with other attributes]{.ul #id key="value"}
[Small Caps]{.smallcaps}
[Small Caps]{style="font-variant: small-caps"}
[Both]{.underline .smallcaps}
<span class="underline">HTML span</span> and <span class="smallcaps">HTML span</span>
```

In Live Preview and Reading mode, bracketed and HTML spans with these classes render as in Pandoc's own output. In Live Preview, the source appears while the cursor touches the span. In Reading mode, the elements have the same structure and attributes as in Pandoc's HTML, except that `on…` attributes such as `onclick` are left out.

- Class names are case-sensitive, and there is no space between `]` and `{`.
- The `style` attribute only works for small caps, and only without other declarations.
- A span may contain other formatting, links, wikilinks, math, and other spans, and may continue over several lines of a paragraph.
- It works in headings, lists, block quotes, callouts, definition lists, footnotes, fenced divs, and in table cells and captions. It also works in the text of line blocks (`| a`), which the plugin does not show as such: their bars stay. The class of a fenced div, as in `::: smallcaps`, does not change its text.
- Code blocks, inline code, math, link destinations, and raw TeX keep the brackets as they are.
- Pandoc joins underlined text without anything in between, so `[a]{.underline}[b]{.underline}` is one `<u>` element in Reading mode.
- Within small caps, inline code is in small caps too. Math and inline notes are not.
- `![text]{.underline}` and `[one][two]{.underline}` are not underlined, because Pandoc reads them as an image and a reference link.

Where Obsidian and Pandoc disagree about the document, Live Preview follows Obsidian. Markdown inside HTML elements stays as source, and an unclosed code fence hides the rest of the note. Math over several lines of a span also stays as source, and if one of these lines starts with `$$`, Obsidian reads the text after it as math. In callouts and in the cells of Obsidian's own pipe tables, a backslash before `[` does not prevent a style.

Reading mode starts from what Obsidian rendered, which leads to other differences from Pandoc:

- A span with a single escaped bracket, such as `[a\] b]{.smallcaps}`, stays as text.
- In `*a [b*]{.smallcaps}`, Obsidian reads the asterisks as emphasis, although one of them is in the span. Its text is then in small caps and in italics.
- In `x^[a]{.underline}^`, Obsidian reads `^[a]` as an inline note, and not as a superscript.
- An HTML span is styled up to the end of its paragraph if it has no closing tag there, where Pandoc keeps the tag as it is.
- `[[Page]]{.smallcaps}` puts the wikilink in small caps.
- Classes on links and code, such as `[a](url){.smallcaps}`, are not applied, and their attributes stay visible.

## Fancy Lists

```markdown
A.  Uppercase alpha
B.  Next item

a) Lowercase alpha
b) Next item

(1) Number in parentheses
(2) Next item

i. Lowercase Roman
ii. Next item

#. Auto-numbered
#. Auto-numbered
```

Supported ordered markers include:

- Decimal: `1.`, `1)`, `(1)`
- Lowercase letters: `a.`, `a)`, `(a)`
- Uppercase letters: `A.`, `A)`, `(A)`
- Lowercase Roman numerals: `i.`, `i)`, `(i)`
- Uppercase Roman numerals: `I.`, `I)`, `(I)`
- Hash auto-numbering: `#.`, `#)`, `(#)`

Letter markers have one letter. Words such as `Dr.` and `Done.`, two letters which are not a Roman numeral, such as `aa.`, and page numbers such as `p. 3` are text.

Items with `#` get the next number of their list, and continue the style of its first marker: `#.` shows `B.` after `A.`, and each new list starts at one again.

Items with other delimiters start another list, as `b)` does after `a.`. A paragraph which starts with a marker such as `(1)` or `(a)` and a space is a list as well. To keep it as text, write `\(1)`.

List items can contain any other blocks, which are indented as far as the text of the item, or by four columns in example lists:

```markdown
a.  First item

    Another paragraph

    - Nested list
b.  Next item
    i. Nested item
```

As in Pandoc, an ordered list in a list item has to start with the number one: `- b. text` is an item with text. Obsidian still shows numbers such as `- 2. text` as a list.

List editing helpers:

- Enter at the end of an item adds the next one, and ends the list or goes back to the parent in an empty one.
- Shift+Enter adds a line of text to an item.
- Tab and Shift+Tab move the item with the cursor, or all selected ones, by one depth.
- An item which moves gets the marker of its new depth, from its new siblings or the order in the settings.
- With auto-renumbering, the numbers after a new or moved item change as well.

The [list editing rules](list-editing.md) have all cases with examples.

Pandoc list lenient spacing is enabled by default and maps to Pandoc's `lists_without_preceding_blankline` extension (`markdown+lists_without_preceding_blankline` when on; `markdown-lists_without_preceding_blankline` when off). With it on, a recognized list can interrupt paragraph text. With it off, those markers remain paragraph text. This also applies inside block quotes, footnotes, and fenced divs; lazy block-quote continuation can change container placement when toggled. Neither setting requires a blank line after a list. A valid list after a heading, for example, can contain nested children in both modes.

Uppercase period markers follow Pandoc's marker grammar in either mode: use at least two spaces in an ambiguous marker such as `A.  Item`. This requirement is independent of `lists_without_preceding_blankline`.

## Unordered Lists

```markdown
- Dash marker
    + Plus marker
        * Asterisk marker
```

The plugin can cycle unordered markers by nesting depth. By default, the order is `-`, `+`, `*`, then repeats.

When distinct marker rendering is enabled:

- `-` keeps Obsidian's default filled-circle style.
- `+` renders as a square.
- `*` renders as a hollow circle.

## Example Lists

```markdown
(@intro) This introduces the concept.
(@) This example does not need a label.
(@final) This concludes the examples.

See examples (@intro) and (@final).
```

Example lists are numbered in document order. References to named examples render as their generated numbers. As in Pandoc:

- A reference does not need parentheses of its own: `(see @intro)` shows `(see 1)`.
- Labels contain letters and numbers of any script, and single underscores and hyphens before them, such as `(@good-example)`. `(@a.b)` and `(@a-)` are text.
- The markers `@intro.` and `@intro)` work like `(@intro)`, and `@.` and `@)` like `(@)`.
- Brackets with only a reference or with text before it, such as `[@intro]` and `[see @intro]`, are citations and stay as they are. So does `@intro.x`.

## Definition Lists

```markdown
Markdown
:   A lightweight markup language.

Obsidian
:   A local-first knowledge base.
:   Can have multiple definitions.

Plugin
~   Alternative definition marker.
```

Definition lists support `:` and `~` markers. Continuation content can be indented. Definition content can include common inline Markdown such as emphasis, strong text, math, and supported references.

The command palette includes commands to toggle explicit bold or underline markup on definition terms.

## Fenced Divs

```markdown
::: {.theorem #compact title="Theorem &"}
Every compact metric space is complete.
:::

See @compact.
```

Fenced divs support native Pandoc attributes, optional plugin rendering for visible titles and generated numbering, optional readable shorthand, and document-local `@id` references.

Fenced div CSS can be customized in Obsidian snippets with cross-mode hooks such as `cm-pem-fenced-div-theorem` for Live Preview and `pem-fenced-div-theorem` for Reading mode. See [Customizing CSS](customizing-css.md) for snippet examples.

See [Fenced divs](fenced-divs.md) for the full guide.

## Tables

Live Preview and Reading mode render the tables of Pandoc's `simple_tables`, `multiline_tables`, `grid_tables`, `pipe_tables`, `table_captions`, and `table_attributes` extensions with the structure, alignment, spans, and column widths which Pandoc gives them. Reading mode also covers tables in lists, quotes, callouts, fenced divs, definitions, footnotes, embedded notes, and PDF exports.

Simple tables have one line per row. The position of a header over its dashed line sets the alignment:

```markdown
  Right     Left     Center     Default
-------     ------ ----------   -------
     12     12        12            12

Table: Demonstration of simple table syntax.
```

Multiline tables separate rows with blank lines, so that a row can span several lines:

```markdown
-------------------------------------------------------------
 Centered   Default           Right Left
  Header    Aligned         Aligned Aligned
----------- ------- --------------- -------------------------
   First    row                12.0 Example of a row that
                                    spans multiple lines.

  Second    row                 5.0 Here's another one.
-------------------------------------------------------------
```

Cells of grid tables can span rows and columns and contain blocks such as lists. `=` separates the header, and optionally a footer:

```markdown
+---------------------+----------+
| Property            | Earth    |
+=============+=======+=========:+
| Temperature | min   | -89.2 °C |
| 1961-1990   +-------+----------+
|             | max   | 56.7 °C  |
+-------------+-------+----------+
```

Pipe tables may leave out the outer pipes. If a line is longer than 72 columns, the dashes set the relative column widths:

```markdown
fruit| price
-----|-----:
apple|2.05

: Prices {#tbl:prices .striped}
```

A caption is a paragraph before or after the table which begins with `Table:`, `table:`, or `:`. Attributes at its end apply to the table.

### Editing tables

In Live Preview, click a cell or a caption to edit it in place, while the rest of the table stays rendered. The plugin writes the text back to the source: it widens columns, wraps text in multiline tables, adds lines to the rows of grid tables, and escapes characters such as `|` where necessary. Pipe tables which look the same in Obsidian and Pandoc stay in Obsidian's own table editor.

| Key | Action |
| --- | --- |
| `Tab`, `Shift+Tab` | Go to the next or previous cell. `Tab` in the last cell adds a row. |
| `Enter` | Go to the next row, or add one after the last. In a grid table cell, start a new line or list item. |
| `Shift+Enter` | Insert a line break, except in grid tables. |
| Arrow keys | Move between cells, and into or out of the table. |

Right-click a cell to add a row below it. A row cannot be added inside a cell which spans several rows.

To delete or move rows, or to change columns, spans, alignment, or attributes, edit the source of the table. Select the button in the corner of the table, **Edit table source** in the menu of a cell, or the command **Edit table source**. The table is rendered again when the cursor leaves it.

In-place editing uses the cell editor of Obsidian's own tables, which is not a public API. If a version of Obsidian lacks it, clicking a cell shows the source of the table instead.

Some differences from Pandoc remain:

- A `---` block at the start of a note is Obsidian's front matter, not a table.
- Attributes which would run scripts, such as `onclick`, are ignored.
- Tables inside a raw HTML block are displayed by Obsidian as HTML.
- Quotes are not converted to typographic quotes.
- Links, footnote references, and callouts in Reading mode keep the elements which Obsidian creates for them.
- Reading mode leaves pipe tables alone which only Obsidian recognizes, such as one directly below a line of text or the title of a callout. Pandoc needs a blank line before a table.

One consequence of matching Pandoc: a `---` line directly followed by text starts a multiline table with one column, which ends at the next `---` line. Put a blank line after each `---` which is meant as a horizontal rule, or turn off `Multiline tables`.

## Custom Label Lists

Custom label lists are a plugin-specific core extension. They are enabled by default and can be disabled with the `Custom label lists` setting.

```markdown
{::P} All humans are mortal.
{::Q} Socrates is human.
{::R} Therefore, Socrates is mortal.

From {::P} and {::Q}, infer {::R}.
```

They render as custom labels such as `(P)`, `(Q)`, and `(R)`, and references resolve to the processed labels. An item starts at the beginning of a line in a paragraph, also in lists, quotes, fenced divs, definitions, and table cells. It goes on until the next item or the end of the paragraph.

### Placeholder Numbering

```markdown
{::P(#first)} First premise
{::P(#second)} Second premise
{::P(#first)'} Variant of the first premise

From {::P(#first)} and {::P(#second)}, derive the result.
```

Each unique placeholder receives a document-local number, in the order of the items. Reusing the same placeholder reuses the same number. References can come before their item.

Pure placeholder expressions are also supported:

```markdown
{::(#premise)} A premise
{::(#conclusion)} A conclusion
{::(#premise)+(#conclusion)} Combined expression
```

## Suggestions For References

In Live Preview and Source mode, suggestions open while you type a reference. They also show the start of the content:

| Typed | Suggests | Settings |
| --- | --- | --- |
| `(@` | Labels of examples | Example lists |
| `{::` | Custom labels, also by the number of a placeholder: `{::P1` finds `P(#first)` | Custom label lists |
| `@` | Ids of fenced divs, also by what the reference shows: `@Theo` finds `Theorem 1` | Fenced divs, and Fenced div titles and references |

They offer what starts with the typed text, in upper or lower case. The one which you select replaces it, along with the closing `)` or `}`.

Ids of fenced divs are only suggested where Pandoc reads a citation, so not in `a@b`, `见@`, or code. At the start of each citation in brackets, as in `[@`, `[-@`, and `[@one; @`, they do not open either, because plugins for bibliographies have their own suggestions there. References in brackets work nevertheless, and after text, as in `[see @`, the suggestions open.

## Footnotes In The Panel

Obsidian already handles standard Markdown footnotes:

```markdown
This has a note.[^a]

[^a]: Footnote text.
```

The plugin does not change how Obsidian renders them, but lists them in the [list panel](list-panel.md).

## Very Long And Corrupted Notes

Two limits keep notes responsive which are far beyond normal writing, such as corrupted files:

- Text in more than 100 nested brackets, quotes, lists, or divs is not searched for the syntax on
  this page.
- In Live Preview, a line shows at most 1,000 rendered references, superscripts, subscripts, and
  dashes at once. The others stay as source.

## Commands

The plugin adds these commands:

- `Format document to pandoc standard`: adds the blank lines which are missing before a list in a paragraph, before text after a list, and around headings, and the second space after markers such as `A.`. It leaves code, properties, math, HTML, TeX, and quotes as they are. Custom label lists need no blank lines.
- `Check pandoc formatting`: reports the same places. With "Pandoc list lenient spacing", a list may be in a paragraph.
- `Toggle definition list bold style`: toggles explicit `**Term**` markup on definition terms.
- `Toggle definition list underline style`: toggles explicit `<span class="underline">Term</span>` markup on definition terms.
- `Edit table source`: shows the source of the table at the cursor in Live Preview. It is not available for pipe tables which stay in Obsidian's own table editor.
- `Open list panel`: opens the [list panel](list-panel.md) in the sidebar.
- `Export with pandoc` and `Export with previous pandoc settings`: see [Pandoc export](pandoc-export.md).

## Settings

Everything is on by default, except for the Pandoc export. Syntax which is turned off stays as
Obsidian shows it.

### Syntax Features

| Setting | Purpose |
| --- | --- |
| Hash auto-number lists | `#.`, `#)`, and `(#)` lists, and their continuation. |
| Fancy lists | Lists with letters and Roman numerals. |
| Example lists | `(@label)` examples and their references. |
| Definition lists | Pandoc's definition lists. |
| Fenced divs | Pandoc's fenced divs. |
| Distinct unordered list markers | Shows `+` markers as squares and `*` markers as hollow circles. |
| Superscript | `^text^`. |
| Subscript | `~text~`. |
| Underline | `[text]{.underline}` and `[text]{.ul}`. |
| Small caps | `[text]{.smallcaps}`. |
| Smart dashes | Shows `--` as an en dash and `---` as an em dash. |
| Pipe tables | Pandoc's `pipe_tables`. Obsidian keeps displaying its own pipe tables when this is off. |
| Simple tables | Pandoc's `simple_tables`. |
| Multiline tables | Pandoc's `multiline_tables`. |
| Grid tables | Pandoc's `grid_tables`. |
| Table captions | Pandoc's `table_captions`. |
| Table attributes | Pandoc's `table_attributes`. |

### Non-Native Pandoc Syntax

| Setting | Purpose |
| --- | --- |
| Pandoc list lenient spacing | Pandoc's `lists_without_preceding_blankline`: a list may interrupt a paragraph, also within containers. When this is off, such markers stay in the paragraph. A blank line after a list is not required either way. |
| Readable fenced div shorthand | The openers of fenced divs which only this plugin reads, in addition to Pandoc's own. |
| Fenced div titles and references | Titles and numbers of fenced divs, and `@id` references to them. |
| Custom label lists | `{::LABEL}` lists and their references. |

### List Auto-Completion

| Setting | Purpose |
| --- | --- |
| Auto-renumber lists | Numbers the items of a list again when one is added or moved. |
| Cycle unordered list markers | Gives an item which is indented or outdented the marker of its new depth. |
| Cycle ordered list markers | Gives an item which is indented or outdented a marker style which fits the lists around it. |
| Unordered list marker order | The markers for each depth: `-`, `+`, `*` by default. |
| Ordered list marker order | The marker styles which nested lists take in turn. |

### Panel Features

| Setting | Purpose |
| --- | --- |
| List panel | The [list panel](list-panel.md) in the sidebar, and its ribbon icon. |
| Panel Order | The order of its tabs. |

The settings of the Pandoc export are described in [Pandoc export](pandoc-export.md).
