import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { FontPicker } from '../../../src/pandoc/gui/obsidian/modals/FontPicker';
import { PdfFontOptions } from '../../../src/pandoc/gui/obsidian/modals/PdfFontOptions';
import { PdfWarnings } from '../../../src/pandoc/gui/obsidian/modals/PdfWarnings';
import type { PdfFontChoice } from '../../../src/pandoc/core/pdf/pdfFonts';
import { clickButton, createContainer } from './guiFixture';
import { codes, createFace, createLibrary, HAN } from './pdf/pdfFixture';

const FAMILIES = ['Noto Serif CJK SC', ...Array.from({ length: 500 }, (_, index) => `Font ${index}`)];

let container: HTMLElement;

beforeEach(() => {
    container = createContainer();
    document.body.append(container);
});

afterEach(() => container.remove());

describe('font picker', () => {
    it('shows the chosen font, and draws each font in itself', async () => {
        await openPicker();

        expect(button().textContent).toBe('Noto Serif CJK SC中文');
        expect(rows()[1].style.getPropertyValue('--pem-pandoc-font')).toBe('"Font 0"');
        expect(rows()[1].textContent).toBe('Font 0中文');
        expect(document.activeElement).toBe(search());
    });

    it('only draws the visible ones of many fonts', async () => {
        await openPicker();

        expect(rows().length).toBeLessThan(20);
        expect(rows()[0].getAttribute('aria-setsize')).toBe('501');
    });

    it('finds fonts by words of their names', async () => {
        await openPicker();
        type('sc noto');
        expect(rows().map(row => row.textContent)).toEqual(['Noto Serif CJK SC中文']);

        type('nothing');
        expect(rows()).toEqual([]);
        expect(container.textContent).toContain('No font found.');
    });

    it('works with the keyboard', async () => {
        const { onChoose } = await openPicker();
        press('ArrowDown');
        press('PageDown');
        press('ArrowUp');
        expect(active()).toBe('Font 6中文');

        press('Enter');

        expect(onChoose).toHaveBeenCalledWith('Font 6');
        expect(button().textContent).toContain('Font 6');
        expect(document.activeElement).toBe(button());
        expect(rows()).toEqual([]);
    });

    it('closes with Escape, but not the dialog around it', async () => {
        const { onChoose } = await openPicker();
        const onKey = jest.fn();
        container.addEventListener('keydown', onKey);

        press('Escape');

        expect(rows()).toEqual([]);
        expect(onKey).not.toHaveBeenCalled();
        expect(onChoose).not.toHaveBeenCalled();
    });

    it('chooses a font by a click', async () => {
        const { onChoose } = await openPicker();
        rows()[2].click();

        expect(onChoose).toHaveBeenCalledWith('Font 1');
    });
});

describe('fonts of a PDF', () => {
    const font: PdfFontChoice = {
        script: 'zh-Hans', sample: '中文', characters: codes('中文'), family: 'Any Sans', missing: []
    };
    const library = createLibrary(createFace('Any Sans', HAN), createFace('Other Sans', HAN), createFace('Latin', ''));

    it('can be chosen for each script, only from fonts which fit', async () => {
        const onChoose = jest.fn();
        const options = new PdfFontOptions(container, { library, onChoose });
        options.show({ args: [], fonts: [font] });
        expect(container.textContent).toContain('Font for Chinese');

        expect(options.open()).toBe(true);
        await settle();
        expect(rows().map(row => row.textContent)).toEqual(['Any Sans中文', 'Other Sans中文']);
        rows()[1].click();
        expect(onChoose).toHaveBeenCalledWith('zh-Hans', 'Other Sans');

        options.show({ args: [], fonts: [{ ...font, family: 'Other Sans' }] });
        expect(document.activeElement).toBe(button());
    });

    it('are not shown if there is nothing to choose', () => {
        const options = new PdfFontOptions(container, { library, onChoose: jest.fn() });
        options.show({ args: [], fonts: [] });
        expect(container.textContent).toBe('');

        options.show({ args: [], fonts: [{ ...font, setBy: { value: 'My Font', source: 'note' } }] });
        expect(container.querySelector('button')).toBeNull();
        expect(container.textContent).toBe('Font for Chinese: My Font, set in the properties of this note.');
        expect(options.open()).toBe(false);

        options.show(undefined);
        expect(container.textContent).toBe('');
    });

    it('come with a warning about characters which will be missing', () => {
        const solve = jest.fn();
        const warnings = new PdfWarnings(container, solve);
        warnings.show({
            args: [],
            fonts: [font],
            warning: {
                id: 'characters-missing', title: 'Missing', explanation: 'No font has ✓.', actions: ['check-again']
            }
        });

        expect(container.querySelector('[role="alert"]')?.textContent).toContain('No font has ✓.');
        clickButton(container, 'Check again');
        expect(solve).toHaveBeenCalledWith('check-again');
    });
});

async function openPicker() {
    const onChoose = jest.fn();
    const picker = new FontPicker(container, {
        label: 'Font', sample: '中文', family: FAMILIES[0], listFonts: async () => FAMILIES, onChoose
    });
    picker.open();
    await settle();
    return { onChoose };
}

function button(): HTMLButtonElement {
    return container.querySelector('button')!;
}

function search(): HTMLInputElement {
    return container.querySelector('input')!;
}

function rows(): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>('[role="option"]'));
}

function active(): string | null | undefined {
    return document.getElementById(search().getAttribute('aria-activedescendant')!)?.textContent;
}

function type(text: string): void {
    search().value = text;
    search().dispatchEvent(new InputEvent('input'));
}

function press(key: string): void {
    search().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

function settle(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, 0));
}
