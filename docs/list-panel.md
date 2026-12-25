# List Panel

The list panel is a sidebar view which lists the structured content of the active note. Open it with
its ribbon icon or the `Open list panel` command. The setting `List panel` turns it off.

It has one tab for each kind of content. Their order can be changed in the plugin settings. A panel
follows the syntax switch of the same name in the settings, so there is no tab for a syntax which is
turned off. Obsidian's own footnotes always have one.

| Tab | Panel | Lists | A click on the label |
| --- | --- | --- | --- |
| `{::}` | Custom Labels | `{::LABEL}` items, with their processed labels | copies the label as it is written, such as `{::P(#a)}` |
| `(@)` | Example Lists | `(@label)` and `(@)` items, with their numbers | copies the reference, such as `(@intro)` |
| `DL:` | Definition Lists | terms, with all of their definitions | |
| `:::` | Fenced Divs | fenced divs, with their titles and ids | copies the reference, such as `@thm` |
| `[^]` | Footnotes | footnote definitions | goes to the first reference to the footnote |

The panels read the note as Live Preview and Reading mode do. For example, they do not list syntax in
code blocks, and show all paragraphs and lists of a definition or footnote. Definition lists and
footnotes in table cells are not listed.

## Items

- An item shows its label, title, or term above its content, which is rendered Markdown with math
  and references.
- A click on the content goes to its place in the note. The panel never changes the note.
- Only three lines of long content are visible at first. `Show more` below it, or `Expand all` in the
  heading of the panel, shows the rest.
- What you have expanded stays so while you edit the note or change between tabs, until you open
  another note.

## Keyboard

Left, Right, Home, and End move between the tabs. Tab moves on to the labels, the content, and the
buttons, and Enter or Space activates them.
