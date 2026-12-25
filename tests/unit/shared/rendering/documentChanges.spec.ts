import { changeManyNodes } from '../../../../src/shared/rendering/documentChanges';

describe('changeManyNodes', () => {
    let paragraph: HTMLElement;

    beforeEach(() => {
        document.body.innerHTML = '<div><i>1</i><p dir="auto">text <b dir="auto">b</b></p><i>2</i></div>';
        paragraph = document.querySelector('p') as HTMLElement;
    });

    afterEach(() => document.body.replaceChildren());

    const getState = () => ({
        isConnected: paragraph.isConnected,
        directions: [paragraph.dir, paragraph.querySelector('b')?.dir]
    });

    it('changes an element outside of the document, and puts it back', () => {
        const html = document.body.innerHTML;

        expect(changeManyNodes(paragraph, 1000, getState))
            .toEqual({ isConnected: false, directions: ['', ''] });
        expect(document.body.innerHTML).toBe(html);
    });

    it('puts the element back when a change fails', () => {
        const html = document.body.innerHTML;

        expect(() => changeManyNodes(paragraph, 1000, () => {
            throw new Error('failed');
        })).toThrow('failed');
        expect(document.body.innerHTML).toBe(html);
    });

    it('leaves the element in the document for a few changes, or content which would reload', () => {
        expect(changeManyNodes(paragraph, 5, getState).isConnected).toBe(true);
        paragraph.append(document.createElement('iframe'));
        expect(changeManyNodes(paragraph, 1000, getState).isConnected).toBe(true);
    });
});
