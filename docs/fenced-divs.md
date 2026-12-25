# Fenced Divs

A fenced div is a block of a note with a name, such as a theorem or a warning. Pandoc writes it as a
`<div>` or its counterpart in other formats. This plugin shows it with a title, which can have a
number, and lets the text refer to it:

```markdown
::: Theorem & #pythagoras
In a right triangle, *a*^2^ + *b*^2^ = *c*^2^.
:::

By @pythagoras, the diagonal of a unit square is √2.
```

The block gets the title `Theorem 1`, and `@pythagoras` becomes `Theorem 1` in Live Preview, Reading
mode, the list panel, and exports with the bundled Lua filters. The examples in the tables of this
guide are run as tests.

Three settings turn these on, each on its own:

| Setting | What it adds |
| --- | --- |
| Fenced divs | Pandoc's own fenced divs |
| Fenced div titles and references | Titles, numbers, and `@id` references. Pandoc itself shows none of them |
| Readable fenced div shorthand | Openings which Pandoc does not read as such, like the one above |

## Openings

An opening has at least three colons, and any number of them can follow it. Pandoc reads attributes in
braces, or a single word, which is a class. The shorthand of this plugin also has the other forms. It
needs a space after the colons.

| Opening | Same as | |
| --- | --- | --- |
| `::: Theorem` | `::: {.Theorem}` | Pandoc |
| `:::{.theorem} :::::` | `::: {.theorem}` | Pandoc |
| `::: {-}` | `::: {.unnumbered}` | Pandoc |
| `::: {.theorem #first #second}` | `::: {#second .theorem}` | Pandoc |
| `::: Theorem compact #thm lang=en` | `::: {.Theorem .compact #thm lang=en}` | Shorthand |
| `::: Theorem #thm title="Main theorem"` | `::: {.Theorem #thm title="Main theorem"}` | Shorthand |
| `::: {.theorem #thm} Main theorem` | `::: {.theorem #thm title="Main theorem"}` | Shorthand |
| `::: Main theorem {.theorem #thm}` | `::: {.theorem #thm title="Main theorem"}` | Shorthand |
| `::: Main theorem {}` | `::: {title="Main theorem"}` | Shorthand |
| `::: title="Theorem"` | `::: {title="Theorem"}` | Shorthand |

- Words of the shorthand cannot contain `#`, `=`, `{`, `}`, or `,`, unless they are an id or an
  attribute. A line with others, or with invalid braces such as `::: {a b} title`, is ordinary text.
- Without this shorthand, Pandoc reads `::: title="Theorem"` as a class with the name `title="Theorem"`.
- A title in the shorthand is Markdown and shows what its text shows: that of
  `::: The *main* -- one {.x}` is `The main – one`. An attribute in braces stays as it is.

## Titles

The title is the attribute `title`, or else it is made of the first class: its `-`, `_`, `:`, and `.`
become spaces, and its words get capital letters. A div with neither has no title, and a reference
calls it `Div`.

| Opening | Title | Reference |
| --- | --- | --- |
| `::: {.theorem #a title="Main theorem"}` | Main theorem | Main theorem |
| `::: {.logic-block .wide #a}` | Logic Block | Logic Block |
| `::: Theorem compact #a` | Theorem | Theorem |
| `::: {.no-num .warning #a}` | Warning | Warning |
| `::: {#a}` | | Div |

## Numbers

An `&` in the title stands for a number. `&.&` stands for a number of the second level, and so on. This
table shows the divs of one note in their order:

| Opening | Title |
| --- | --- |
| `::: Case &` | Case 1 |
| `::: Case &.&` | Case 1.1 |
| `::: {.proof title="Case &.&"}` | Case 1.2 |
| `::: Case &` | Case 2 |
| `::: Lemma &.&` | Lemma 1.1 |
| `::: & Note` | 1 Note |
| `::: {.step title="Step &-&"}` | Step 1-& |
| `::: {.firm title="AT\\&T &"}` | AT&T 1 |
| `::: {.firm .no-num title="AT&T"}` | AT&T |
| `::: {.firm .unnumbered title="Case &"}` | Case & |

- Divs whose titles have the same text are counted together. Only letters and digits count, in either
  case, and neither do classes. Titles with nothing but a number are counted together, too.
- The level is that of the title. It has nothing to do with divs in other divs.
- All divs of a note are numbered in the order of the source, also those in quotes, lists, definitions,
  and cells of grid tables. Those in footnotes come last in exports, so put footnotes at the end.
- Only the first `&`, or group of them with dots, is a number. Write another one before it as `\\&`,
  as Pandoc removes a single backslash before the filter sees it. The classes `no-num` and
  `unnumbered` turn numbers off.
- `::: Case &` has the classes `Case` and `&`. `::: Case_&` works as well, but is harder to style.

## References

`@id` refers to a div of the same note, and shows its title with its number. If several divs have the
same id, it is the first one. A key which is no id of a div stays as it is, for citations.

Here, `thm` is `Theorem 1`, `lem` is `Lemma 1`, and `doe` is no div:

| Source | Shown |
| --- | --- |
| `@thm, @{thm}. @thm: x` | Theorem 1, Theorem 1. Theorem 1: x |
| `[@thm], [-@thm], -@thm` | Theorem 1, Theorem 1, Theorem 1 |
| `[see @thm]` | see Theorem 1 |
| `[@thm, p. 3] @thm [p. 3]` | Theorem 1, p. 3 Theorem 1, p. 3 |
| `[@thm; @lem] @thm [@lem]` | Theorem 1; Lemma 1 Theorem 1; Lemma 1 |
| `[see @thm, p. 3; also @lem]` | see Theorem 1, p. 3; also Lemma 1 |
| `见 @thm，@thm` | 见 Theorem 1，Theorem 1 |
| `见@thm a@thm **b**@thm` | 见@thm a@thm **b**@thm |
| `@thm and [@doe]` | Theorem 1 and [@doe] |
| `[@thm; @doe] @thm [@doe]` | [@thm; @doe] @thm [@doe] |
| `[@thm and @doe]` | Theorem 1 and @doe |

- As in Pandoc, `@` directly after a letter, a digit, a period, or emphasis starts no citation. Chinese
  characters are letters.
- A citation with another key stays as a whole, so that citeproc can process it. Keys in the text of a
  citation are citations of their own.

## Where Divs Start And End

As in Pandoc:

- An opening starts a block. After the line of a paragraph, it needs a blank line, or it is text of the
  paragraph. After a heading, a rule, or another fence, it needs none.
- Neither an opening nor a closing is indented, but can be in a quote, a list item, a definition, or
  a footnote, where it starts at the first column of the text.
- A line of at least three colons closes the innermost open div of the same quote, item, or note. It can
  follow any text, and the number of colons does not matter. An open div ends with its quote, item, or
  note.
- Fences in code blocks are code.

```markdown
> ::: note
> In the quote.

- item

  ::: note
  In the item.
  :::
```

Live Preview leaves divs in quotes, list items, definitions, and footnotes as source, and only Reading mode shows
them as blocks. Both count them, and show references to them.

In Live Preview, the line at the left of a div is a handle, which moves the div with its fences to
another place. Each of several nested divs has its own one. A div without a closing fence cannot be
moved, and none can be dropped into code.

## Styling

Each class of a div gives its lines a class `cm-pem-fenced-div-…` in Live Preview, and the block a class
`pem-fenced-div-…` in Reading mode, which also keeps the class itself. `no-num`, `unnumbered`, and `&`
have none. See [Customizing CSS](customizing-css.md).

## Export

`FencedDivExtendedSyntax.lua` does the same in exports as the three settings together, whatever they
are. It also styles the blocks in HTML, LaTeX (`tcolorbox`), DOCX, and ODT, and warns of divs which are
never closed. It changes all divs which Pandoc has, also those from HTML or other formats.

A filter only gets what Pandoc has read, and a shorthand opening is text to Pandoc. A list or a quote on
the line after it would be text as well. The plugin therefore reads notes with `CustomLabelReader.lua`,
which tells Pandoc about these openings. On the command line, use both of them. They have to stay in one
folder:

```bash
pandoc --preserve-tabs -f lua_filter/CustomLabelReader.lua \
    --lua-filter lua_filter/FencedDivExtendedSyntax.lua note.md -o note.docx
```

## Development

| What | Where |
| --- | --- |
| Openings and closings | `src/shared/fencedDivs/openingParser.ts` |
| The divs of a note with their numbers, for all views, the panel, and the suggestions | `DocumentDivs` in `src/shared/document/documentDivs.ts` |
| Titles and numbers | `src/shared/fencedDivs/titles.ts` |
| Citations | `src/shared/inline/citationReader.ts` |
| Export | `lua_filter/FencedDivExtendedSyntax.lua` |

The Lua filter has its own copy of these rules. Change both, and add a row to a table above or a case to
`tests/integration/pandoc/fencedDivParity.spec.ts`, which compares them.
