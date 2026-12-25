# Customizing CSS

The classes and variables here are meant for your own CSS snippets. To add one, save a `.css` file in `.obsidian/snippets/` of your vault, and turn it on in **Settings → Appearance → CSS snippets**.

Live Preview shows single lines, while Reading mode has an element around each block. Therefore most classes exist twice, and a snippet for both modes needs both selectors.

## Fenced Divs

Each class of a div gives a class with a prefix. For `::: {.theorem #thm}`, these are:

- Live Preview, on each line: `cm-pem-fenced-div-theorem`
- Reading mode, on the block: `pem-fenced-div-theorem`

They are in lowercase. Other characters than `a-z`, `0-9`, `_`, and `-` become one `-` for each run of them, and the name neither starts nor ends with `-`: `Main.Result:` gives `cm-pem-fenced-div-main-result`. A class with only such characters, like `定理`, gives none, so add another one to style it, as in `::: {.定理 .theorem}`.

The block in Reading mode also has each class as you wrote it.

| Variable | Style |
| --- | --- |
| `--pem-fenced-div-accent` | Color of the rule on the left |
| `--pem-fenced-div-rail-width` | Width of this rule |
| `--pem-fenced-div-bg` | Background |
| `--pem-fenced-div-inner-bg` | Background and rules of divs in the div |
| `--pem-fenced-div-content-indent` | Indentation of the text from the rule |
| `--pem-fenced-div-nest-indent` | Indentation of divs in the div |
| `--pem-fenced-div-border-color`, `-style`, `-width`, `-radius` | Border around the div |

```css
.markdown-source-view.mod-cm6 .cm-pem-fenced-div-theorem,
.markdown-preview-view .pem-fenced-div.pem-fenced-div-theorem {
    --pem-fenced-div-accent: #16a34a;
}

.markdown-source-view.mod-cm6 .cm-pem-fenced-div-framed,
.markdown-preview-view .pem-fenced-div.pem-fenced-div-framed {
    --pem-fenced-div-border-color: #d97706;
    --pem-fenced-div-border-radius: 4px;
    --pem-fenced-div-border-width: 1px;
}
```

With these rules, `::: {.theorem .framed}` has a green rule and an orange border.

## Definition Lists

| Part | Live Preview | Reading mode |
| --- | --- | --- |
| List | | `pem-definition-list` |
| Term | `cm-pem-definition-term` | `pem-definition-term` |
| Definition | `cm-pem-definition-paragraph` | `pem-list-definition-desc` |
| Marker | `pem-list-marker` | |

| Variable | Style |
| --- | --- |
| `--pem-definition-list-bg` | Background |
| `--pem-definition-list-border-color`, `-style`, `-width`, `-radius` | Border, which is around each line in Live Preview |
| `--pem-definition-list-padding` | Padding, only in Reading mode |
| `--pem-definition-term-color`, `-font-size`, `-font-style`, `-font-weight`, `-text-decoration`, `-align` | Text of terms |
| `--pem-definition-desc-color`, `-font-size`, `-font-style`, `-font-weight`, `-text-decoration`, `-align` | Text of definitions |
| `--pem-definition-desc-marker-color` | Color of markers |
| `--pem-definition-desc-marker-content`, `--pem-definition-desc-indent` | Markers and their indentation, only in Reading mode |

```css
.markdown-preview-view .pem-definition-list,
.pem-table-widget .pem-definition-list,
.markdown-source-view.mod-cm6 .cm-pem-definition-term,
.markdown-source-view.mod-cm6 .cm-pem-definition-paragraph {
    --pem-definition-term-color: #7f1d1d;
    --pem-definition-term-font-style: italic;
    --pem-definition-desc-marker-color: #7c3aed;
}
```

The second selector is for lists in the cells of tables in Live Preview.

## Tables

Tables have the styles of Obsidian. The `table` element has the class `pem-table`, and the ids, classes, and attributes in its caption. A table with the caption `: Prices {.striped}` can be styled like this:

```css
table.striped tbody tr:nth-child(even) {
    background: var(--background-secondary);
}
```

Live Preview has three more classes: `pem-table-widget` for a rendered table with its caption, `pem-table-cell-editing` for the cell or caption being edited, and `cm-pem-table-source` for the lines of a table which is shown as source.

## Underline and Small Caps

The text has the class `pem-underline` or `pem-smallcaps` in both modes.

Other classes of a span, such as `name` in `[text]{.smallcaps .name}`, are on an element around it in Reading mode. Live Preview only has them in callouts and tables.

## List Panel

| Class | Part |
| --- | --- |
| `pem-panel-collection` | The open tab |
| `pem-panel-collection-header` | Heading, number of items, and the buttons for all items |
| `pem-panel-item-list`, `pem-panel-item` | The items |
| `pem-panel-item-identity` | Title, term, label, or number of an item |
| `pem-panel-identity-title`, `pem-panel-identity-token` | Parts of it as title, or as label or number |
| `pem-panel-item-body`, `pem-panel-item-preview` | The content below it, with and without its button |
| `pem-panel-item-toggle`, `pem-panel-bulk-actions` | Buttons which expand one item, or all |

These variables set how much of an item is shown before it is expanded:

```css
.pem-panel-collection {
    --pem-panel-preview-lines: 3;
    --pem-panel-preview-fade-height: 1.6em;
}
```
