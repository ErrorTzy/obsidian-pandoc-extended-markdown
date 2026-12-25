import { browser } from '@wdio/globals';

import { renderPandocHtml } from './pandocSyntaxParity';

export interface ReadingModeCase {
    name: string;
    /** Versions of a note, which replace each other while it is shown. */
    steps: string[];
    settings?: Record<string, boolean>;
}

/** Describes an element in Obsidian, so it must not refer to anything outside of it. */
export type StructureDescriber = (root: Element) => string[];

export interface RenderedCase {
    /** Descriptions of the note after each step. */
    steps: string[][];
    /** Descriptions after rendering the last version from scratch. */
    rerendered: string[];
    errors: string[];
}

/** The extensions which match the plugin's default settings. */
const PANDOC_ARGS = [
    '-f', 'markdown+lists_without_preceding_blankline', '-t', 'html', '--wrap=preserve'
];

/**
 * Show notes in reading mode, and describe them. All notes are shown by one script,
 * which is much faster than one command for each step.
 */
export async function renderInReadingMode(
    cases: ReadingModeCase[],
    describe: StructureDescriber = describeTables
): Promise<RenderedCase[]> {
    return browser.executeAsync((
        inputs: ReadingModeCase[],
        describeSource: string,
        done: (result: RenderedCase[]) => void
    ) => {
        const { app } = window as any;
        const describe = new Function(`return (${describeSource})`)() as (root: Element) => string[];
        const { settings } = app.plugins.plugins['pandoc-extended-markdown'];
        const defaults = { ...settings };
        const pause = (duration: number) => new Promise(resolve => setTimeout(resolve, duration));
        const errors: string[] = [];
        const { error } = console;
        console.error = (...values: unknown[]) => {
            errors.push(values.map(value => (value as Error)?.stack ?? String(value)).join(' '));
        };

        const settle = async (renderer: any): Promise<string[]> => {
            await new Promise<void>(resolve => renderer.onRendered(() => resolve()));
            let html = '';
            for (let stable = 0, attempts = 0; stable < 4 && attempts < 60; attempts++) {
                await pause(40);
                stable = renderer.sizerEl.innerHTML === html ? stable + 1 : 0;
                html = renderer.sizerEl.innerHTML;
            }
            return describe(renderer.sizerEl);
        };
        const show = async ({ steps, settings: overrides }: ReadingModeCase, index: number) => {
            Object.assign(settings, defaults, overrides);
            const path = `pandoc-tables-reading-${index}-${Date.now()}.md`;
            const file = await app.vault.create(path, steps[0]);
            const leaf = app.workspace.getLeaf();
            await leaf.openFile(file);
            await leaf.setViewState({ type: 'markdown', state: { file: path, mode: 'preview' } });
            const { previewMode } = leaf.view;
            const described = [await settle(previewMode.renderer)];
            for (const step of steps.slice(1)) {
                await app.vault.modify(file, step);
                await pause(150);
                described.push(await settle(previewMode.renderer));
            }
            let rerendered = described[described.length - 1];
            if (steps.length > 1) {
                previewMode.rerender(true);
                await pause(100);
                rerendered = await settle(previewMode.renderer);
            }
            await app.vault.delete(file);
            return { steps: described, rerendered, errors: errors.splice(0) };
        };

        void (async () => {
            const results: RenderedCase[] = [];
            for (let index = 0; index < inputs.length; index++) {
                results.push(await show(inputs[index], index));
            }
            Object.assign(settings, defaults);
            console.error = error;
            done(results);
        })();
    }, cases, describe.toString()) as Promise<RenderedCase[]>;
}

/** Describe what the installed Pandoc makes of each text. */
export async function renderWithPandoc(
    texts: string[],
    describe: StructureDescriber = describeTables
): Promise<string[][]> {
    const documents = texts.map(text =>
        // Curly quotes are text of the `smart` extension, which Obsidian does not have.
        renderPandocHtml(text, PANDOC_ARGS).replace(/[‘’]/g, '\''));
    return browser.execute((inputs: string[], describeSource: string) => {
        const describe = new Function(`return (${describeSource})`)() as (root: Element) => string[];
        return inputs.map(html =>
            describe(new DOMParser().parseFromString(html, 'text/html').body));
    }, documents, describe.toString()) as Promise<string[][]>;
}

/** Describe every outermost table: the blocks which contain it, and its complete DOM. */
function describeTables(root: Element): string[] {
    const containers = ['UL', 'OL', 'LI', 'BLOCKQUOTE', 'DL', 'DD', 'SECTION'];
    const describeContainer = (element: Element): string[] => {
        if (element.matches('.pem-fenced-div') || (element.tagName === 'DIV' && element.matches('.note'))) {
            return ['div.note'];
        }
        return containers.includes(element.tagName) ? [element.tagName.toLowerCase()] : [];
    };
    const describePath = (element: Element | null): string[] => element && element !== root
        ? [...describePath(element.parentElement), ...describeContainer(element)]
        : [];
    // The plugin adds a title to fenced divs, and an element around their content.
    const isAddedToDiv = (element: Element): boolean =>
        element.matches('.pem-fenced-div-title, .pem-fenced-div-content');
    // Whether the text of a cell is a paragraph depends on the version of Pandoc.
    const isOnlyParagraph = (element: Element): boolean =>
        element.matches('td > p, th > p') && element.parentElement?.children.length === 1;
    const describeAttribute = ({ name, value, ownerElement }: Attr): string[] => {
        if (name.startsWith('data-') ||
            (name === 'title' && ownerElement?.matches('.pem-fenced-div'))) {
            return [];
        }
        switch (name) {
            case 'dir':
                return [];
            case 'type':
                return value === '1' ? [] : [`type=${value}`];
            case 'class': {
                const classes = value.split(/\s+/).filter(entry => entry && !entry.startsWith('pem-'));
                return classes.length > 0 ? [`class=${classes.join(' ')}`] : [];
            }
            case 'style':
                return [`style=${value.replace(/\s+/g, '').replace(/;$/, '')}`];
            default:
                return [`${name}=${value}`];
        }
    };
    const describeNode = (node: Node, indentation: string): string[] => {
        if (node.nodeType === Node.TEXT_NODE) {
            const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
            return text ? [`${indentation}${text}`] : [];
        }
        const element = node as Element;
        if (isAddedToDiv(element) || isOnlyParagraph(element)) {
            return element.matches('.pem-fenced-div-title')
                ? []
                : Array.from(element.childNodes).flatMap(child => describeNode(child, indentation));
        }
        const attributes = Array.from(element.attributes).flatMap(describeAttribute).sort();
        return [
            `${indentation}<${[element.tagName.toLowerCase(), ...attributes].join(' ')}>`,
            ...Array.from(element.childNodes).flatMap(child => describeNode(child, `${indentation}  `))
        ];
    };
    return Array.from(root.querySelectorAll('table'))
        .filter(table => !table.parentElement?.closest('table'))
        .map(table => [describePath(table).join(' > '), ...describeNode(table, '')].join('\n'));
}
