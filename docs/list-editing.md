# List Editing

What Enter, Shift+Enter, Tab, and Shift+Tab do in lists. The code is in
`src/editor-extensions/listAutocompletion/`.

`tests/integration/features/listEditingDocs.spec.ts` runs every example below: it opens the text above
the line with the key, presses the key, and compares the result. `|` is the cursor, and two of them are
the ends of a selection. To change a rule, change its example here first.

## Terms

- **Chunk**: the lines between two blank ones. Nothing outside of it matters.
- **Item**: a line with a marker, and the deeper lines of text right below it. Text after a child belongs
  to the child.
- **Owner**: the item which the line of the cursor belongs to. The keys act on it.
- **Child block**: the deeper lines right below an item. It has a marker if it contains an item.
- **Depth**: 1 for items in no other item, 2 for their children, and so on. It comes from the tree, not
  from the number of spaces.
- **Marker type**: what the items of one list have in common: the style of an ordered marker, or else the
  marker, and whether the items are tasks. It has neither number nor label.

## Markers

| Kind | Markers | A new item gets | Tab, if nothing else decides |
| --- | --- | --- | --- |
| Ordered | `1.`, `1)`, `(1)`, and the same with `a`, `i`, `A`, `I` | the style, with the next number | the next style in `orderedListMarkerOrder` |
| Unordered | `-`, `+`, `*` | the same marker | the next marker in `unorderedListMarkerOrder` |
| Hash | `#.`, `#)`, `(#)` | the same marker | the same marker |
| Example | `(@)`, `(@label)` | `(@)`, with the cursor in it | the same marker |
| Custom label | `{::label}` | `{::}`, with the cursor in it | the same marker |
| Definition | `:`, `~` | the same marker | the marker of the parent, or else its own |

- An ordered marker has one letter, a Roman numeral, or a number, as in Pandoc. After `z.` comes `z.`
  again: Pandoc takes `aa.` for text, and numbers items by their position.
- `A.` and other capital letters with a period get two spaces, as Pandoc requires.
- Styles with two parentheses are not in the order. The style below `(a)` is the one below `a.`.
- Definitions never turn into items of other lists, nor the other way round.
- The text of a syntax which is off in the settings is not a marker.
- Nothing in fenced code or in math is a marker. Enter there only keeps the indentation if an item has the code, and
  the other keys do what they do without this plugin. Indented code can be an item which is not at its place yet, so it
  counts as one.

## Enter

The first case which applies decides. In all other places, and with a selection, Enter is left to
Obsidian.

1. **In the text below an item**, it splits the line and keeps the indentation.

   ```text
   1. parent
       cont|inuation
       - child
   --- Enter
   1. parent
       cont
       |inuation
       - child
   ```

2. **In an item with a child block**, it splits the item above this block. Text after the cursor becomes a
   line of text with the indentation of the block. If there is none, the block gets a new first item, or an
   empty line if it is only text.

   ```text
   1. ab|cd
       - child
   --- Enter
   1. ab
       |cd
       - child
   ```

   ```text
   1. parent|
       a. child
       b. child
   --- Enter
   1. parent
       a. |
       b. child
       c. child
   ```

   ```text
   1. parent|
       continuation
   --- Enter
   1. parent
       |
       continuation
   ```

3. **In an empty item**, it does the same as Shift+Tab. Without a parent, it removes the marker, which ends
   the list.

   ```text
   a. one
   b. two
       - three
           i. four
           ii. |
   --- Enter
   a. one
   b. two
       - three
           i. four
       - |
   --- Enter
   a. one
   b. two
       - three
           i. four
   c. |
   --- Enter
   a. one
   b. two
       - three
           i. four
   |
   ```

   `(@)` and `{::}` are items without a label rather than empty ones, unless the cursor is in the label.

   ```text
   (@) |
   --- Enter
   (@) 
   (@|) 
   --- Enter
   (@) 
   |
   ```

4. **At the end of an item**, it adds the next item. The cursor may still be in the label.

   ```text
   1. one|
   2. two
   --- Enter
   1. one
   2. |
   3. two
   ```

   ```text
   (@first|) 
   --- Enter
   (@first) 
   (@|) 
   ```

## Shift+Enter

It adds a line of text to an item, which gets the indentation of the item and three more spaces. In
unordered lists, it is left to Obsidian.

```text
a. one|
--- Shift+Enter
a. one
   |
```

## Tab and Shift+Tab

They move the owner by one depth, wherever the cursor is in it. The text below the item moves along, but its
children stay.

```text
1. one
2. two|
    text
    - child
--- Tab
1. one
    - two|
        text
    - child
```

A selection moves every item which it touches by one depth, so a parent keeps its selected children. A line
does not count if the selection ends at its start.

```text
- one
- |two
    + three|
    + four
--- Tab
- one
    + |two
        * three|
    + four
--- Shift+Tab
- one
- |two
    + three|
    + four
```

An item takes the indentation of the child block or the parent which it joins. Otherwise, Tab adds four
spaces. Without a parent, Shift+Tab changes nothing.

An item keeps its label if the marker at the new depth has one too, as something can refer to it.

```text
(@first) one
(@second) two|
--- Tab
(@first) one
    (@second) two|
```

## The Marker at the New Depth

The first which exists decides, where Tab and Shift+Tab, Enter in an empty item, and Enter above a child
block all follow the same rules (`utils/targetMarkerType.ts`):

1. the marker of the child block (Tab, Enter) or of the parent (Shift+Tab, Enter in an empty item) which the
   item joins
2. if the parent moves along with Tab: for an unordered item below another one, the marker after the new one of
   the parent, and for a definition below another one, the new marker of the parent
3. the marker of the nearest item above at the new depth, in the same chunk
4. the marker of the nearest item below at the new depth, in the same chunk
5. the marker in the last column of the table above. Ordered styles continue from the deepest ordered item
   above the new depth.

With `enableOrderedListMarkerCycling` off, an ordered item keeps its style unless the first rule applies.
With `enableUnorderedListMarkerCycling` off, an unordered item keeps its marker in the second and the last one.

Here, `b` follows its parent and not `deep`, which is at the same depth:

```text
- one
    + two
        - deep
- |a
    + b|
--- Tab
- one
    + two
        - deep
    + |a
        * b|
```

```text
1. one
    - two
2. three
    a. four
3. five
4. |
--- Tab
1. one
    - two
2. three
    a. four
3. five
    a. |
```

```text
1. one
2. |
3. two
    - three
4. four
    * five
--- Tab
1. one
    - |
2. two
    - three
3. four
    * five
```

Only items at the same depth count, so `a.` below does not decide:

```text
1. one
    - two
        1. three
            a. four
2. |
--- Tab
1. one
    - two
        1. three
            a. four
    - |
```

## Numbers

The siblings of one style are numbered together, whether or not they are tasks. With `autoRenumberLists`,
the numbers continue from the first sibling, in the list which an item leaves and in the one which it joins.
Without it, no other item changes, and a moved item keeps its number in the new style.

```text
1. one
2. two|
    a. three
    b. four
3. five
--- Tab
1. one
    a. two|
    b. three
    c. four
2. five
```

```text
1. one
2. two|
    a. three
    b. four
3. five
--- Tab, without renumbering
1. one
    b. two|
    a. three
    b. four
3. five
```

## Tasks

`[ ]`, `[x]`, and `[X]` after a marker and a space make an item a task, if a space or the end of the line
follows. Definitions and custom labels cannot be tasks. A new item is an unchecked task if its marker type is
one. A moved item becomes a task or stops being one with the marker type, and stays checked if it has text.

```text
- [x] one|
--- Enter
- [x] one
- [ ] |
```

```text
- [ ] one
- [x] two|
    + three
--- Tab
- [ ] one
    + two|
    + three
```

## Obsidian Renumbers as Well

Obsidian numbers `1.` and `1)` again after each change, without knowing the other styles. `utils/listEdit.ts`
notes the expected lines in the transaction of an edit, and a transaction filter restores those which
Obsidian changed. `src/core/main.ts` registers it with the highest precedence, as it has to run last.
