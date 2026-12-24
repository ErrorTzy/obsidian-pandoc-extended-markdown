import { browser, expect } from '@wdio/globals';

const PLUGIN_ID = 'pandoc-extended-markdown';
const NOTE = 'text-styles-test.md';
/** Follows every document, so that the cursor is away from what is tested. */
const END = ['', 'end'];

async function openDocument(lines: string[]): Promise<void> {
    const error = await browser.executeAsync(async (
        path: string,
        text: string,
        done: (result: string | null) => void
    ) => {
        try {
            const app = (window as any).app;
            const file = app.vault.getAbstractFileByPath(path) ?? await app.vault.create(path, '');
            const leaf = app.workspace.getLeaf();
            await leaf.openFile(file);
            const viewState = leaf.getViewState();
            viewState.state.mode = 'source';
            viewState.state.source = false;
            await leaf.setViewState(viewState);
            const { cm } = leaf.view.editor.editorComponent;
            cm.dispatch({ changes: { from: 0, to: cm.state.doc.length, insert: text } });
            cm.dispatch({ selection: { anchor: cm.state.doc.length } });
            cm.focus();
            setTimeout(() => done(null), 500);
        } catch (failure) {
            done(String(failure));
        }
    }, NOTE, [...lines, ...END].join('\n'));
    expect(error).toBe(null);
}

/** Open a new note which has the text already, and is therefore not parsed by Obsidian yet. */
async function openNewNote(lines: string[]): Promise<void> {
    const error = await browser.executeAsync(async (
        text: string,
        done: (result: string | null) => void
    ) => {
        try {
            const { app } = window as any;
            const path = `text-styles-${Date.now()}.md`;
            await app.vault.create(path, text);
            const leaf = app.workspace.getLeaf();
            await leaf.setViewState({ type: 'markdown', state: { file: path, mode: 'source', source: false } });
            const { cm } = leaf.view.editor;
            cm.dispatch({ selection: { anchor: cm.state.doc.length } });
            setTimeout(() => done(null), 500);
        } catch (failure) {
            done(String(failure));
        }
    }, [...lines, ...END].join('\n'));
    expect(error).toBe(null);
}

async function setCursor(line: number, column = 0): Promise<void> {
    await browser.execute((lineIndex: number, offset: number) => {
        const { cm } = (window as any).app.workspace.getLeaf().view.editor.editorComponent;
        cm.dispatch({ selection: { anchor: cm.state.doc.line(lineIndex + 1).from + offset } });
        cm.focus();
    }, line, column);
    await browser.pause(150);
}

/**
 * The shown text of every line or block, where ‹› surrounds underlined text, «»
 * surrounds small caps, and ∑ stands for rendered math.
 */
async function getShownLines(): Promise<string[]> {
    const lines = await browser.execute(() => {
        const { cm } = (window as any).app.workspace.getLeaf().view.editor.editorComponent;
        const isUnderlined = (node: Node): boolean => {
            for (let parent = node.parentElement; parent; parent = parent.parentElement) {
                if (parent.matches('.pem-underline, span.underline, span.ul') &&
                    getComputedStyle(parent).textDecorationLine === 'underline') {
                    return true;
                }
            }
            return false;
        };
        const isSmallCaps = (element: Element): boolean =>
            getComputedStyle(element).fontVariantCaps === 'small-caps';
        const addStyles = (text: string, node: Node, element: Element): string => {
            const capitals = isSmallCaps(element) ? `«${text}»` : text;
            return isUnderlined(node) ? `‹${capitals}›` : capitals;
        };
        const show = (node: Node): string => {
            if (node instanceof Text) {
                const text = node.data.replace(/\u200b/g, '');
                return text && addStyles(text, node, node.parentElement!);
            }
            const element = node as HTMLElement;
            if (element.matches('.math, .cm-math, mjx-container')) {
                const math = element.matches('mjx-container')
                    ? element
                    : element.querySelector('mjx-container');
                if (math) {
                    return addStyles('∑', element, math);
                }
            }
            if (element.matches('.cm-transparent, .cm-formatting-quote, .cm-widgetBuffer, .edit-block-button, svg, .code-block-flair')) {
                return '';
            }
            const isCell = element.matches('td, th, caption');
            return Array.from(element.childNodes).map(show).join('') + (isCell ? '|' : '');
        };
        return (Array.from(cm.contentDOM.children) as HTMLElement[]).map(show);
    }) as string[];
    return lines.map(line => line.replace(/»›‹«|›‹|»«/g, '').replace(/\s+/g, ' ').trim()).slice(0, -END.length);
}

/** Expected lines may omit the blank ones. */
async function expectShown(source: string[], expected: string[]): Promise<void> {
    await openDocument(source);
    expect((await getShownLines()).filter(line => line !== '')).toEqual(expected);
}

async function setStyle(
    setting: 'enableUnderline' | 'enableSmallCaps',
    enabled: boolean
): Promise<void> {
    await browser.executeAsync(async (
        id: string,
        key: string,
        value: boolean,
        done: () => void
    ) => {
        const { app } = window as any;
        const plugin = app.plugins.plugins[id];
        plugin.settings[key] = value;
        await plugin.saveSettings();
        app.workspace.updateOptions();
        setTimeout(done, 300);
    }, PLUGIN_ID, setting, enabled);
}

describe('Pandoc underline in Live Preview', () => {
    it('underlines spans with the underline or ul class', async () => {
        await expectShown([
            'One [Underline]{.underline} two [short]{.ul} three',
            '',
            '[mixed]{#id .big .underline key="a b"} and [class]{class="ul x"}',
            '',
            '[none]{.other} and [upper]{.Underline} and [apart] {.underline}',
            '',
            '\\[escaped]{.underline} and ![image]{.underline}'
        ], [
            'One ‹Underline› two ‹short› three',
            '‹mixed› and ‹class›',
            '[none]{.other} and [upper]{.Underline} and [apart] {.underline}',
            '[escaped]{.underline} and ![image]{.underline}'
        ]);
    });

    it('shows the source while the cursor touches the span', async () => {
        await openDocument(['One [under]{.underline} two']);
        await setCursor(0, 6);
        expect((await getShownLines())[0]).toBe('One [‹under›]{.underline} two');
        await setCursor(0, 1);
        expect((await getShownLines())[0]).toBe('One ‹under› two');
    });

    it('keeps formatting inside and around the span', async () => {
        await expectShown([
            '[a **bold** *em* ~~del~~ ==mark== `code` b]{.underline}',
            '',
            '**bold [under]{.underline} bold** and *em [x]{.ul}*',
            '',
            '[outer [inner]{.ul} [box] outer]{.underline}',
            '',
            '[E = mc^2^ and H~2~O]{.underline} and H~[2]{.underline}~O'
        ], [
            '‹a bold em del mark code b›',
            'bold ‹under› bold and em ‹x›',
            '‹outer inner [box] outer›',
            '‹E = mc2 and H2O› and H‹2›O'
        ]);
    });

    it('leaves code alone', async () => {
        await expectShown([
            'Inline `[a]{.underline}` code and [`]{.underline}` b]{.underline}',
            '',
            '~~~',
            '[a]{.underline}',
            '~~~',
            '',
            '    [a]{.underline}',
            '',
            '- [item]{.underline}',
            '',
            '  ```md',
            '  [a]{.underline}',
            '  ```'
        ], [
            'Inline [a]{.underline} code and ‹]{.underline} b›',
            '[a]{.underline}',
            '[a]{.underline}',
            '- ‹item›',
            '[a]{.underline}'
        ]);
    });

    it('leaves math alone, and renders math inside a span', async () => {
        await expectShown([
            'Inline $[a]{.underline}$ and [x $y^2$ z]{.underline}',
            '',
            '$$',
            '[a]{.underline}',
            '$$'
        ], ['Inline ∑ and ‹x ∑ z›', '∑']);
    });

    it('works in block quotes, lists, headings, and definition lists', async () => {
        await expectShown([
            '# Heading [h]{.underline}',
            '',
            '> quote [q]{.underline}',
            '> > nested [n]{.underline}',
            '',
            '1. item [i]{.underline}',
            '    - [sub]{.underline}',
            '',
            '- [ ] task [t]{.underline}',
            '',
            'Term [d]{.underline}',
            ':   Definition [e]{.underline}',
            '',
            '    Continued [f]{.underline}'
        ], [
            'Heading ‹h›',
            'quote ‹q›',
            'nested ‹n›',
            '1. item ‹i›',
            '- ‹sub›',
            'task ‹t›',
            'Term ‹d›',
            '• Definition ‹e›',
            'Continued ‹f›'
        ]);
    });

    it('works in fenced divs and footnotes', async () => {
        await expectShown([
            '::: {.theorem}',
            'In a div [d]{.underline}.',
            '',
            '> - deep [e]{.underline}',
            ':::',
            '',
            'Note[^1] and inline^[with [i]{.underline}] text.',
            '',
            '[^1]: The [note]{.underline}.',
            '',
            '    More [text]{.underline}.'
        ], [
            'Theorem',
            'In a div ‹d›.',
            '- deep ‹e›',
            'Note[^1] and inline^[with ‹i›] text.',
            '1 The ‹note›.',
            'More ‹text›.'
        ]);
    });

    it('underlines a span over several lines', async () => {
        await expectShown([
            'Start [one',
            'two $x$ [link](https://example.com)',
            'three]{.underline} end',
            '',
            '> a [b',
            '> c]{.underline} d'
        ], [
            'Start ‹one›',
            '‹two ∑ link›',
            '‹three› end',
            'a ‹b›',
            '‹c› d'
        ]);
    });

    it('underlines table cells and captions', async () => {
        await expectShown([
            '| A   | B [b]{.underline} |',
            '|-----|-----|',
            '| [one **two**]{.underline} | `[a]{.ul}` |',
            '',
            '  A             B',
            '--------------- ------',
            '[x]{.underline} `y`',
            '',
            ': Caption [c]{.underline}'
        ], [
            'A| B ‹b›| ‹one two›| [a]{.ul}|',
            'Caption ‹c›|A|B|‹x›|y|'
        ]);
    });

    it('shows links inside a span as links, and other text as text', async () => {
        await openDocument([
            '[a [link](https://example.com) and [[Note|alias]] b]{.underline}',
            '',
            '[whole [u]{.underline}](https://example.com)'
        ]);
        expect((await getShownLines()).filter(line => line !== '')).toEqual([
            '‹a link and alias b›',
            'whole ‹u›'
        ]);
        const colors = await browser.execute(() => {
            const { cm } = (window as any).app.workspace.getLeaf().view.editor.editorComponent;
            const probe = document.createElement('span');
            probe.style.color = 'var(--link-external-color)';
            cm.contentDOM.parentElement.append(probe);
            const linkColor = getComputedStyle(probe).color;
            probe.remove();
            const walker = document.createTreeWalker(cm.contentDOM, NodeFilter.SHOW_TEXT);
            const result: Record<string, string> = {};
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                const text = (node.textContent ?? '').trim();
                const isLink = getComputedStyle(node.parentElement!).color === linkColor;
                if (text) {
                    result[text] = isLink ? 'link' : 'text';
                }
            }
            return result;
        });
        expect(colors).toEqual(expect.objectContaining({
            a: 'text', link: 'link', and: 'text', b: 'text', whole: 'link', u: 'link'
        }));
    });

    it('opens a link inside a span', async () => {
        await openDocument(['[a [link](Other%20note.md) b]{.underline}']);
        const opened = await browser.executeAsync((done: (target: unknown) => void) => {
            const { workspace } = (window as any).app;
            const { cm } = workspace.getLeaf().view.editor.editorComponent;
            const original = workspace.openLinkText;
            workspace.openLinkText = (target: string) => {
                workspace.openLinkText = original;
                done(target);
                return Promise.resolve();
            };
            const link = cm.contentDOM.querySelector('.pem-styled-link');
            for (const type of ['mousedown', 'mouseup', 'click']) {
                link.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }));
            }
            setTimeout(() => {
                workspace.openLinkText = original;
                done(null);
            }, 1000);
        });
        expect(opened).toBe('Other note.md');
    });

    it('underlines HTML spans with the class', async () => {
        await expectShown(
            ['An <span class="underline">html</span> and <span class="x ul">short</span> span'],
            ['An ‹html› and ‹short› span']
        );
    });

    it('follows edits', async () => {
        await openDocument(['One [a]{.underlin} two']);
        await browser.execute(() => {
            const { cm } = (window as any).app.workspace.getLeaf().view.editor.editorComponent;
            cm.dispatch({ changes: { from: cm.state.doc.line(1).text.indexOf('}'), insert: 'e' } });
        });
        await browser.pause(300);
        expect((await getShownLines())[0]).toBe('One ‹a› two');
    });

    it('can be turned off', async () => {
        await setStyle('enableUnderline', false);
        try {
            await expectShown(
                ['One [a]{.underline} and <span class="underline">b</span>'],
                ['One [a]{.underline} and b']
            );
        } finally {
            await setStyle('enableUnderline', true);
        }
    });
});

describe('Pandoc small caps in Live Preview', () => {
    it('shows spans with the smallcaps class or style in small caps', async () => {
        await expectShown([
            'One [Small caps]{.smallcaps} two [Mixed]{#id .big .smallcaps key="a b"}',
            '',
            '[Style]{style="font-variant: small-caps;"} and [class]{class="x smallcaps"}',
            '',
            '[none]{.other} and [Upper]{.Smallcaps} and [apart] {.smallcaps}',
            '',
            '[more]{style="font-variant:small-caps;color:red"} and [space]{.smallcaps k=" x"}',
            '',
            '\\[escaped]{.smallcaps} and ![image]{.smallcaps}'
        ], [
            'One «Small caps» two «Mixed»',
            '«Style» and «class»',
            '[none]{.other} and [Upper]{.Smallcaps} and [apart] {.smallcaps}',
            '[more]{style="font-variant:small-caps;color:red"} and [space]{.smallcaps k=" x"}',
            '[escaped]{.smallcaps} and ![image]{.smallcaps}'
        ]);
    });

    it('shows the source, whose case matters, while the cursor touches the span', async () => {
        await openDocument([
            'One [Small]{.smallcaps} two',
            '',
            '[a [Link](https://x.y/Z) $X$ [u]{.ul} c]{.smallcaps}'
        ]);
        await setCursor(0, 6);
        expect((await getShownLines())[0]).toBe('One [«Small»]{.smallcaps} two');
        await setCursor(0, 1);
        expect((await getShownLines())[0]).toBe('One «Small» two');
        await setCursor(2, 6);
        // Obsidian hides the outer brackets if the window is not focused.
        expect((await getShownLines())[2])
            .toContain('«a »[«Link»](https://x.y/Z)« »∑« »‹«u»›« c»');
        await setCursor(2, 27);
        expect((await getShownLines())[2]).toContain('«a Link »$X$« »‹«u»›« c»');
    });

    it('combines with underlines and other formatting', async () => {
        await expectShown([
            '[Both]{.underline .smallcaps} and [a [b]{.ul} c]{.smallcaps} and [a [b]{.smallcaps} c]{.ul}',
            '',
            '[a **bold** *em* ~~del~~ ==mark== `Code` b]{.smallcaps}',
            '',
            '**bold [Small]{.smallcaps} bold** and *em [x]{.smallcaps}*',
            '',
            '[E = mc^2^ and H~2~O]{.smallcaps} and H~[a]{.smallcaps}~O and x^[b]{.ul .smallcaps}^'
        ], [
            '‹«Both»› and «a »‹«b»›« c» and ‹a «b» c›',
            '«a bold em del mark Code b»',
            'bold «Small» bold and em «x»',
            '«E = mc2 and H2O» and H«a»O and x‹«b»›'
        ]);
    });

    it('leaves code alone', async () => {
        await expectShown([
            'Inline `[a]{.smallcaps}` code and [`]{.smallcaps}` b]{.smallcaps}',
            '',
            '~~~',
            '[a]{.smallcaps}',
            '~~~',
            '',
            '    [a]{.smallcaps}',
            '',
            '- [item]{.smallcaps}',
            '',
            '  ```md',
            '  [a]{.smallcaps}',
            '  ```',
            '',
            '> ```',
            '> [a]{.smallcaps}',
            '> ```'
        ], [
            'Inline [a]{.smallcaps} code and «]{.smallcaps} b»',
            '[a]{.smallcaps}',
            '[a]{.smallcaps}',
            '- «item»',
            '[a]{.smallcaps}',
            '```',
            '[a]{.smallcaps}',
            '```'
        ]);
    });

    it('leaves math alone, inside and outside a span', async () => {
        await expectShown([
            'Inline $[a]{.smallcaps}$ and [x $y^2$ z]{.smallcaps}',
            '',
            '$$',
            '[a]{.smallcaps}',
            '$$',
            '',
            '> $$',
            '> [a]{.smallcaps}',
            '> $$'
        ], ['Inline ∑ and «x »∑« z»', '∑', '∑']);
    });

    it('works in block quotes, lists, headings, and definition lists', async () => {
        await expectShown([
            '# Heading [h]{.smallcaps}',
            '',
            '> quote [q]{.smallcaps}',
            '> > nested [n]{.smallcaps}',
            '',
            '1. item [i]{.smallcaps}',
            '    - [sub]{.smallcaps}',
            '',
            '- [ ] task [t]{.smallcaps}',
            '',
            'A. fancy [y]{.smallcaps}',
            '',
            '(@x) example [z]{.smallcaps}',
            '',
            'Term [d]{.smallcaps}',
            ':   Definition [e]{.smallcaps}',
            '',
            '    Continued [f]{.smallcaps}'
        ], [
            'Heading «h»',
            'quote «q»',
            'nested «n»',
            '1. item «i»',
            '- «sub»',
            'task «t»',
            'A. fancy «y»',
            '(1) example «z»',
            'Term «d»',
            '• Definition «e»',
            'Continued «f»'
        ]);
    });

    it('works in fenced divs and footnotes, but not for notes in a span', async () => {
        await expectShown([
            '::: {.theorem}',
            'In a div [d]{.smallcaps}.',
            '',
            '> - deep [e]{.smallcaps}',
            ':::',
            '',
            '::: smallcaps',
            'Plain, as for Pandoc.',
            ':::',
            '',
            'Note[^1] and inline^[with [i]{.smallcaps}] and [a ^[Note [b]{.smallcaps}] c]{.smallcaps}.',
            '',
            '[^1]: The [note]{.smallcaps}.',
            '',
            '    More [text]{.smallcaps}.'
        ], [
            'Theorem',
            'In a div «d».',
            '- deep «e»',
            'Smallcaps',
            'Plain, as for Pandoc.',
            'Note[^1] and inline^[with «i»] and «a »^[Note «b»]« c».',
            '1 The «note».',
            'More «text».'
        ]);
    });

    it('continues over several lines', async () => {
        await expectShown([
            'Start [one',
            'two $x$ [link](https://example.com)',
            'three]{.smallcaps} end',
            '',
            '> a [b',
            '> c]{.smallcaps} d'
        ], [
            'Start «one»',
            '«two »∑« link»',
            '«three» end',
            'a «b»',
            '«c» d'
        ]);
    });

    it('works in table cells and captions', async () => {
        await expectShown([
            '| A   | B [b]{.smallcaps} |',
            '|-----|-----|',
            '| [one **two** $x$]{.ul .smallcaps} | `[a]{.smallcaps}` <span class="smallcaps">h</span> |',
            '',
            '  A             B',
            '--------------- ------',
            '[x]{.smallcaps} `y`',
            '',
            ': Caption [c]{.smallcaps}',
            '',
            '+----------------------+------------------------------------+',
            '| - [g]{.smallcaps}    | <span class="smallcaps">h</span>   |',
            '+----------------------+------------------------------------+'
        ], [
            'A|B «b»|‹«one two »∑›|[a]{.smallcaps} «h»|',
            'Caption «c»|A|B|«x»|y|',
            '«g» |«h»|'
        ]);
    });

    it('works in callouts', async () => {
        await expectShown([
            '> [!note] Title [t]{.smallcaps}',
            '> Body [a **b** $x$ `C`',
            '> d]{.smallcaps} and [u]{.underline} <span class="smallcaps">h</span>',
            '> - item [i]{.ul .smallcaps}',
            '>',
            '> ```',
            '> [c]{.smallcaps}',
            '> ```'
        ], [
            'Title «t» Body «a b »∑« C d» and ‹u› «h» item ‹«i»› [c]{.smallcaps}'
        ]);
    });

    it('shows HTML spans with the class or style in small caps', async () => {
        await expectShown([
            'An <span class="smallcaps">Html</span> and <span class="x smallcaps">b</span> span',
            '',
            'A <span style="font-variant: small-caps">style</span>'
        ], ['An «Html» and «b» span', 'A «style»']);
    });

    it('can be turned off apart from underlines', async () => {
        await setStyle('enableSmallCaps', false);
        try {
            await expectShown([
                '[a]{.smallcaps} [b]{.ul} [c]{.ul .smallcaps} <span class="smallcaps">d</span>'
            ], ['[a]{.smallcaps} ‹b› ‹c› d']);
        } finally {
            await setStyle('enableSmallCaps', true);
        }
        await setStyle('enableUnderline', false);
        try {
            await expectShown(
                ['[a]{.smallcaps} [b]{.ul} [c]{.ul .smallcaps}'],
                ['«a» [b]{.ul} «c»']
            );
        } finally {
            await setStyle('enableUnderline', true);
        }
    });
});

describe('Notes which are hard to read in Live Preview', () => {
    it('open with math over several lines in a span', async () => {
        await openNewNote([
            'H~2~O [x $y$ z]{.smallcaps}',
            '',
            'a [x $$',
            'y',
            '$$ z]{.smallcaps} b'
        ]);
        expect((await getShownLines()).filter(line => line !== '')).toEqual([
            'H2O «x »∑« z»',
            'a «x »$$',
            'y',
            '$$« z» b'
        ]);
    });

    it('show other text next to thousands of nested brackets', async () => {
        await openNewNote([
            'H~2~O [a]{.underline}',
            '',
            `${'['.repeat(5000)}b${']'.repeat(5000)} [c]{.underline}`
        ]);

        expect((await getShownLines())[0]).toBe('H2O ‹a›');
    });
});
