import { completeListItems, getSourceListItems } from '../../../../src/reading-mode/source-blocks/renderedListItems';
import { RenderedNotes } from '../../../../src/reading-mode/source-blocks/renderedNotes';

function createElement(html: string): HTMLElement {
    const element = document.createElement('div');
    element.append(...Array.from(new DOMParser().parseFromString(html, 'text/html').body.childNodes));
    return element;
}

function reference(label: string, id: string): string {
    return `<sup id="${id}" data-footnote-id="${id}" class="footnote-ref">` +
        `<a data-footref="${label}" href="#fn-${label}">[${id}]</a></sup>`;
}

describe('footnote references of rendered tables', () => {
    it('reuses the references which Obsidian numbered, in their order', () => {
        const original = createElement(`<p>${reference('a', '1')} ${reference('b', '2')}</p><p>${reference('a', '1-1')}</p>`);
        const notes = new RenderedNotes(Array.from(original.childNodes));
        const target = createElement(['a', 'a', 'b'].map((label, index) => notes.render(label, index)).join(' '));

        notes.restore(target);

        expect(target.textContent).toBe('[1] [1-1] [2]');
        expect(Array.from(target.querySelectorAll('sup')).map(({ id }) => id)).toEqual(['1', '1-1', '2']);
        // The originals are still needed if the table is rendered again.
        expect(original.querySelectorAll('sup')).toHaveLength(3);
    });

    it('matches inline notes, whose labels are only known to Obsidian', () => {
        const notes = new RenderedNotes([createElement(reference('[inline0', '3'))]);
        const target = createElement(notes.render(null, 9));

        notes.restore(target);

        expect(target.textContent).toBe('[3]');
    });

    it('links to a note without claiming to be the reference which it links back to', () => {
        const other = createElement(reference('a', '1'));
        const notes = new RenderedNotes([], () => other.querySelector('sup'));
        const target = createElement(notes.render('a', 9));

        notes.restore(target);

        expect(target.querySelector('a')?.getAttribute('href')).toBe('#fn-a');
        expect(target.querySelector('[id], [data-footnote-id]')).toBeNull();
    });

    it('links to a note once more than Obsidian did', () => {
        const notes = new RenderedNotes([createElement(reference('a', '1'))]);
        const target = createElement(`${notes.render('a', 8)} ${notes.render('a', 9)}`);

        notes.restore(target);

        expect(target.textContent).toBe('[1] [1]');
        expect(target.querySelectorAll('[id]')).toHaveLength(1);
    });

    it('falls back to the number of the note', () => {
        const notes = new RenderedNotes([]);
        const target = createElement(notes.render('a', 9));

        notes.restore(target);

        expect(target.textContent).toBe('9');
    });

    it('keeps the source of a reference in code', () => {
        const notes = new RenderedNotes([]);
        const target = createElement('<code></code>');
        const code = target.querySelector('code') as HTMLElement;
        code.textContent = `x${notes.render('a', 1)}`;

        notes.restore(target);

        expect(code.textContent).toBe('x[^a]');
    });
});

describe('list items which are rendered again', () => {
    const LIST = '<ul><li data-line="0"><p>a</p><ul><li data-line="4">b</li></ul></li>' +
        '<li data-line="5"><input class="task-list-item-checkbox" data-line="5">c</li></ul>';

    it('gives items the lines which their checkboxes toggle', () => {
        const original = createElement(LIST);
        const items = getSourceListItems(Array.from(original.childNodes), 10);
        const target = createElement(LIST.replace(/ data-line="\d"/g, ''));

        completeListItems(target, items, 8);

        expect(Array.from(target.querySelectorAll('li')).map(item => item.dataset.line))
            .toEqual(['2', '6', '7']);
        expect(target.querySelector('input')?.dataset.line).toBe('7');
        expect(target.querySelectorAll('.has-list-bullet > li > .list-bullet')).toHaveLength(3);
        expect(target.querySelectorAll('.list-collapse-indicator')).toHaveLength(1);
    });

    it('does not guess lines if Obsidian found other lists', () => {
        const target = createElement('<ul><li>a</li></ul>');

        completeListItems(target, [], 0);

        expect(target.querySelector('[data-line]')).toBeNull();
    });
});
