import { showLivePreview } from '../../helpers/livePreview';

describe('frames of fenced divs in Live Preview', () => {
    it('have a class for each part of the div', () => {
        const [opening, content, closing, after] = showLivePreview('::: {.theorem #thm:label}\ntext\n:::\nafter');
        const getClasses = (part: string): string[] =>
            ['cm-pem-fenced-div-line', ...part.split(' '), 'cm-pem-fenced-div-theorem'];

        expect(opening).toEqual({ text: '«Theorem»', classes: getClasses('cm-pem-fenced-div-open') });
        expect(content).toEqual({
            text: 'text', classes: getClasses('cm-pem-fenced-div-content cm-pem-fenced-div-content-end')
        });
        expect(closing).toEqual({ text: '«»', classes: getClasses('cm-pem-fenced-div-close') });
        expect(after).toEqual({ text: 'after', classes: [] });
    });

    it('mark the last line of the content', () => {
        expect(showLivePreview('::: note\na\n\nb\n:::')
            .map(({ classes }) => classes.includes('cm-pem-fenced-div-content-end')))
            .toEqual([false, false, false, true, false]);
    });

    it('have a class for each class of the div', () => {
        for (const { classes } of showLivePreview('::: {.class1 .class2 #multi}\ntext\n:::')) {
            expect(classes).toEqual(expect.arrayContaining(['cm-pem-fenced-div-class1', 'cm-pem-fenced-div-class2']));
        }
    });

    it('tell nested divs apart by their depth', () => {
        const depths = showLivePreview('::: outer\n::: inner\ntext\n:::\ntext\n:::').map(({ classes }) =>
            classes.join(' ').match(/fenced-div-inner cm-pem-fenced-div-depth-(\d)/)?.[1]);
        expect(depths).toEqual([undefined, '2', '2', '2', undefined, undefined]);
    });

    it('show the source of the fence with the cursor, including its ends', () => {
        const text = '::: note\ntext\n:::';
        const show = (cursor: number): string[] => showLivePreview(text, { cursor }).map(line => line.text);

        expect(show(0)).toEqual(['::: note', 'text', '«»']);
        expect(show('::: note'.length)).toEqual(['::: note', 'text', '«»']);
        expect(show('::: note\nte'.length)).toEqual(['«Note»', 'text', '«»']);
        expect(show(text.length)).toEqual(['«Note»', 'text', ':::']);
    });

    it('go on to the end of the note if the div is not closed', () => {
        expect(showLivePreview('::: note\na\n\nb').map(({ text, classes }) => [text, classes[1]])).toEqual([
            ['«Note»', 'cm-pem-fenced-div-open'],
            ...['a', '', 'b'].map(text => [text, 'cm-pem-fenced-div-content'])
        ]);
    });
});
