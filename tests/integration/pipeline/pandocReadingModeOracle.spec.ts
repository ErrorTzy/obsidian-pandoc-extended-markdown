import { execFileSync } from 'child_process';
import { MarkdownRenderer } from 'obsidian';

import { pluginStateManager } from '../../../src/core/state/pluginStateManager';
import { createSections, renderMarkdown } from '../../unit/reading-mode/fakeMarkdown';
import { FakePreview } from '../../unit/reading-mode/tables/fakePreview';

const CONVERTER = 'tests/fixtures/convertNotes.lua';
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

function readNotes(lines: string): string[] {
    return lines.trim().split('\n').map(line => line.replace(/\|/g, '\n'));
}

function convertWithPandoc(notes: readonly string[], format: string): string[] {
    return JSON.parse(execFileSync('pandoc', ['lua', CONVERTER, format], {
        input: JSON.stringify(notes),
        encoding: 'utf8',
        timeout: 20000
    })) as string[];
}

function hasPandoc(): boolean {
    try {
        execFileSync('pandoc', ['--version'], { timeout: 3000 });
        return true;
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return false;
        }
        throw error;
    }
}

/** Leave out what does not tell how the note was read. */
function normalize(html: string): string {
    const root = document.createElement('div');
    root.innerHTML = html;
    root.querySelectorAll('.pem-fenced-div-title').forEach(title => title.remove());
    // Obsidian adds paragraphs to all items of a list with a blank line somewhere.
    root.querySelectorAll('span, .pem-fenced-div-content, li > p').forEach(element =>
        element.replaceWith(...Array.from(element.childNodes)));
    root.querySelectorAll('*').forEach(element => {
        const start = element.getAttribute('start') ?? '1';
        const type = element.getAttribute('type') ?? '1';
        Array.from(element.attributes).forEach(({ name }) => element.removeAttribute(name));
        if (start !== '1' || type !== '1') {
            element.setAttribute('style', `${type} from ${start}`);
        }
    });
    return root.innerHTML.replace(/(?:<br>|<!--.*?-->|\s)+/g, ' ').replace(/ ?(<[^>]*>) ?/g, '$1').trim();
}

// Pandoc is an optional development oracle, never a runtime dependency.
(hasPandoc() ? describe : describe.skip)('Reading mode against installed Pandoc', () => {
    const renderMock = MarkdownRenderer.render as jest.Mock;
    const originalRender = renderMock.getMockImplementation();

    describe.each([
        ['with a blank line before lists', false],
        ['without a blank line before lists', true]
    ])('%s', (_name, enableListsWithoutPrecedingBlankline) => {
        const notes = readNotes(DEFINITION_LISTS);
        let previews: FakePreview[];
        let expected: string[];

        beforeAll(async () => {
            renderMock.mockImplementation(renderMarkdown);
            expected = convertWithPandoc(notes, enableListsWithoutPrecedingBlankline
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
