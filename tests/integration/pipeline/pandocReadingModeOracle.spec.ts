import { MarkdownRenderer } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { createSections, renderMarkdown } from '../../unit/reading-mode/fakeMarkdown';
import { convertNotes, describeWithPandoc } from '../../helpers/pandocOracle';
import { FakePreview } from '../../unit/reading-mode/fakePreview';

const FORMAT = 'markdown-smart-auto_identifiers-implicit_figures-citations+task_lists';

/** Each line is a note, whose lines are separated by `|`. */
const DEFINITION_LISTS = `
Term|: a|: b|: c
Term|: a|  more|: b|  more
Term|~ a||Other|~ b|~ c
Term||:   a
Term||:   a||after
text||Term||:   a||:   b||Other||:   c||after
text||Term|:   a||Other||:   b
Term||Term||:   a||text||Term||:   b
T1|: a|T2|: b
Term|: a||||B|: b
Term||:   a|:   b||    c||after
Term|:   a||    > q|    > r||    1. x|    2. y||after
Term||    code||:   a
Term|:   \`\`\`|    c|    \`\`\`|    d
Term|:   a|    \`\`\`|    c|    \`\`\`
Term|:   ---||    x||after
Term||:   ---||after
Term|:     code
Term|:   a|lazy|:   b
Term|:   a|    - b|    more||after
Term|:   a|- b
Term|:   a||- b
Term|: a|    - b
Term|: - a|    : b
Term|: - a|  - b||  c
Term|: a|  : b|    : c
Term|: a||  Inner|  : b||  c
Term|:   a|    (a) b|    (b) c
Term|:   #. a|    #. b
Term|:   A.  a|    B.  b
Term|:   iv. a|    v.  b
Term|:
Term|:||    a
Term|:a
Term|~ a
Term with : colon|: a : b
  Term|  : a
*Term*|: **a**|: *a|  b* c
# H|: a
1. Term|   : a|2. Term|   : b
100. Term|     : a|101. b||after
- a|- Term|  : b|- c
- a||  Term|  : b||  c|- d
- a|  - Term|    : b|  - c
- x|- A||  : a
- Term|  : a|  - b
a|- Term|  : b|- c
a|- Term|  : b||> Term|> : c
> Term|> : a||b||> Term|> : c
> > *Term*|> > : **a**|> >   b|> > : c
> a|>|> Term|>|> :   b|>|>     c|>|> :   d|>|> e
> Term|>|> : a|> b
> - Term|>   : a
> Term||: a|: #. b
::: note|Term|: a|:::
::: note|a||Term||:   b||c||:::||d
::: note||Term|: a||:::||Term|: b
Term|:   ::: tip|    a|    :::
Term|:   a||    ::: tip|    b|    :::||c
(@a) x||Term (@a)|:   see (@a)
`;

const ORDERED_LISTS = `
A.  a|B.  b
A. a|B. b
A) a|B) b||C) c
(a) a|(b) b|1) c|2) d
ii. a|iii. b
i. a|j. b
#. a|#. b||c||#. d
#. a|1. b|#. c
(1) a|(2) b
1. a|(a) b
1. a||(a) b
Text|(a) b|(b) c
Text|A.  b||C.  c
# H|(a) b
(a) b|text|(b) c
(a) b||text||(b) c
(a) b||    c|(b) d
(a) b||        code|(b) d
(a) b|    (i) c|    (ii) d|(b) e
(a) b|    - c|    - d|(b) e
(a) - b
- (a) b|- (b) c
- a|  (a) b|  (b) c|- d
- a||  (a) b||  (b) c|- d
1. a|   A.  b|   B.  c|2. d
> (a) b|> (b) c|text
(a) > b|(b) c
(a) \`\`\`|    c|    \`\`\`|(b) d
\`\`\`|(a) b|\`\`\`||(a) b
(a) *b|(b) c*
(a) [x] b|(b) [ ] c
(@) a|(@x) b||see (@x)||(@) c
@a. a|@. b||@b) c||see @a and @b
- (@) a|- (@) b
(@x) a||- (@x) b
(@x) a|(a) b
::: note|(a) b|(b) c|:::
::: note||(a) b||    ::: tip|    c|    :::||:::
(a) b||(b) c||<!-- -->||(a) d
`;

/** Lists and quotes which Obsidian also has, but reads by other rules. */
const NATIVE_LISTS = `
Intro|- a|- b||- c
Intro|1. a|2. b||text
Intro|- a|  - b||  - c
Intro|- a||  text||- b
Intro|- a||      code||- b
Intro|- a||    text||- b
Intro|- a||  - b|  1. c
Intro|1. a||3. b
Intro|1. a||   1. b|7. c
Intro|- a|  > b||  > c
# H|a|- b|    1. c|        a. d|- e|    - f
Intro|- *a*|cont|  - \`b_c\`
Intro|- a|  \`\`\`|  - code|  \`\`\`|- b
# H|- a|  - b
- a|text|- b
- a|> b|> *c*|- d
- a|>|b|- c
- a|  > b||  > c
- a||  > b
- P||-    P|    - a|- b
1. a|   > b|2. c
- a|      - b|- c
- a|        - b|- c
100. a|    - b|101. c
Intro|>|> - a
Intro|> - a|- b
> Intro|> - a|> - b
> Intro|> > - a|> > b
> Intro|- a
> Intro|cont|    - a
> - a|- b|  - c||- d
> - a||  b|- c
> - a|- b|  - c|    d
> a|    b|    - c
> - a|    - b|      - c
> - a|1. b
> > - a|> - b
> > - a|- b
> - a|- b||text||> - a|- b
> - a|~~~|code|~~~|- b
> - a|***|- b
> - a|    - b|    - c
> - a||- b
> - a|\`\`\`|code|\`\`\`|- b
> - a|> > b|> - c
> - a|text|- b
- > - a|  - b|- c
::: note|Intro|- a|- b|:::
::: note|> - a|- b|:::
(a) Intro|    - b|(b) c
Term|:   Intro|    - a|    - b
Term|:   > a|    - b
`;

/** Obsidian's quotes, rules, and headings directly after text stay, unless a list there is text too. */
const LISTS_IN_TEXT = `
Intro|2. a|3. b
Intro|***|- a
Intro|- a|# H|- b
Intro|> quote|- a
`;

function readNotes(lines: string): string[] {
    return lines.split('\n').filter(line => line !== '').map(line => line.replace(/\|/g, '\n'));
}

/** Leave out what does not tell how the note was read. */
function normalize(html: string): string {
    const root = document.createElement('div');
    root.innerHTML = html;
    root.querySelectorAll('.pem-fenced-div-title').forEach(title => title.remove());
    // Obsidian adds paragraphs to all items of a list with a blank line somewhere.
    root.querySelectorAll('span, .pem-fenced-div-content, li > p, p:empty').forEach(element =>
        element.replaceWith(...Array.from(element.childNodes), element.tagName === 'P' ? ' ' : ''));
    root.querySelectorAll('*').forEach(element => {
        const type = element.getAttribute('type') ?? '1';
        const start = element.querySelector<HTMLElement>('.pem-example-item')?.dataset.exampleNumber ??
            element.getAttribute('start') ?? '1';
        Array.from(element.attributes).forEach(({ name }) => element.removeAttribute(name));
        if (element.tagName === 'OL') {
            element.setAttribute('style', `${type} from ${start}`);
        }
    });
    joinLists(root);
    return root.innerHTML.replace(/(?:<br>|<!--.*?-->|\s)+/g, ' ').replace(/ ?(<[^>]*>) ?/g, '$1').trim();
}

/** The items of a long list are in several lists, whose numbers go on. */
function joinLists(root: HTMLElement): void {
    root.querySelectorAll('ol').forEach(list => {
        const next = list.nextElementSibling;
        const [type, start] = (list.getAttribute('style') ?? '').split(' from ');
        if (next?.getAttribute('style') === `${type} from ${Number(start) + list.children.length}`) {
            next.prepend(...Array.from(list.children));
            next.setAttribute('style', `${type} from ${start}`);
            list.remove();
        }
    });
}

describeWithPandoc('Reading mode against installed Pandoc', () => {
    const renderMock = MarkdownRenderer.render as jest.Mock;
    const originalRender = renderMock.getMockImplementation();

    describe.each([
        ['with a blank line before lists', false],
        ['without a blank line before lists', true]
    ])('%s', (_name, enableListsWithoutPrecedingBlankline) => {
        const notes = readNotes(DEFINITION_LISTS + ORDERED_LISTS + NATIVE_LISTS +
            (enableListsWithoutPrecedingBlankline ? '' : LISTS_IN_TEXT));
        let previews: FakePreview[];
        let expected: string[];

        beforeAll(async () => {
            renderMock.mockImplementation(renderMarkdown);
            expected = convertNotes(notes, enableListsWithoutPrecedingBlankline
                ? `${FORMAT}+lists_without_preceding_blankline`
                : FORMAT);
            previews = notes.map((note, index) => {
                const preview = new FakePreview();
                preview.sourcePath = preview.file.path = `${index}.md`;
                preview.settings = { enableListsWithoutPrecedingBlankline };
                document.body.append(preview.container);
                preview.render(note, createSections(note));
                return preview;
            });
            // Some corrections take place in later frames.
            await new Promise(resolve => window.setTimeout(resolve, 500));
        });

        afterAll(() => {
            previews.forEach(preview => {
                preview.unload();
                preview.container.remove();
            });
            pluginStateManager.clearAllStates();
            renderMock.mockImplementation(originalRender);
        });

        it.each(notes.map((note, index) => ({ note, index })))('$note', ({ index }) => {
            const sections = previews[index].html.replace(/\|/g, '');
            expect(normalize(sections)).toBe(normalize(expected[index]));
        });
    });
});
