import type { PandocExtendedMarkdownSettings } from '../../../src/shared/types/settingsTypes';

import { showLivePreview } from '../../helpers/livePreview';

const show = (text: string, settings?: Partial<PandocExtendedMarkdownSettings>): string[] =>
    showLivePreview(text, { settings }).map(line => line.text);

/** Show one line whose cursor is at a `|`. */
const showAt = (source: string): string =>
    showLivePreview(source.replace('|', ''), { cursor: source.indexOf('|') })[0].text;

/** Get the level of each line which is styled like a line of a list. */
const getLevels = (text: string): Array<number | null> => showLivePreview(text).map(({ classes }) => {
    const level = classes.find(name => /^HyperMD-list-line-\d/.test(name));
    return level ? Number(level.match(/\d+/)?.[0]) : null;
});

describe('markers of lists in Live Preview', () => {
    it.each([
        ['|#. a', '#. a'],
        ['#|. a', '#. a'],
        ['#.| a', '#. a'],
        ['#. |a', '«1. »a'],
        ['#. a|', '«1. »a'],
        ['|A.  a', 'A.  a'],
        ['A.  |a', '«A. »a'],
        ['(|@b) a', '(@b) a'],
        ['(@b) |a', '«(1) »a'],
        ['- a|', '- a']
    ])('show their source at the cursor: %s', (source, shown) => {
        expect(showAt(source)).toBe(shown);
    });

    it.each([
        ['|#. [ ] a', '#. «» a'],
        ['#. |[ ] a', '«1. »[ ] a'],
        ['#. [ |] a', '«1. »[ ] a'],
        ['#. [ ]| a', '«1. »[ ] a'],
        ['#. [ ] |a', '«1. »«» a']
    ])('are separate from checkboxes: %s', (source, shown) => {
        expect(showAt(source)).toBe(shown);
    });

    it('have a checkbox, whose state is on the line', () => {
        const [open, done] = showLivePreview('A.  [ ] a\nB.  [x] b');
        expect([open.text, done.text]).toEqual(['«A. »«» a', '«B. »«» b']);
        expect(done.classes).toContain('HyperMD-task-line');
    });

    it('continue the style of their list, as in Pandoc', () => {
        expect(show('A.  a\n#.  b\n\nText\n\n#. c')).toEqual(['«A. »a', '«B. »b', '', 'Text', '', '«1. »c']);
        expect(show('iv) a\n#) b')).toEqual(['«iv) »a', '«v) »b']);
    });

    it('are text after text if lists need a blank line', () => {
        const text = 'Text\n#. a\nA.  b\n(@c) d\n\n#. e';
        expect(show(text)).toEqual(['Text', '«1. »a', '«A. »b', '«(1) »d', '', '«1. »e']);
        expect(show(text, { enableListsWithoutPrecedingBlankline: false }))
            .toEqual(['Text', '#. a', 'A.  b', '(@c) d', '', '«1. »e']);
    });

    it('stay as they are if an earlier example has the label', () => {
        expect(show('(@a) first\n(@b) second\n(@a) third\n\nsee @a')).toEqual([
            '«(1) »first', '«(2) »second', '«(@a) »third', '', 'see «1»'
        ]);
    });

    it('need no parentheses', () => {
        expect(show('@a. One\n@b) Two\n\nsee @a')).toEqual(['«1. »One', '«2) »Two', '', 'see «1»']);
    });

    it('can be empty', () => {
        expect(show('A.  a\nB.\n\n#.')).toEqual(['«A. »a', '«B. »', '', '«C. »']);
    });

    it('are left to Obsidian if it knows the list', () => {
        expect(show('- a\n    1. b\n        - [ ] c')).toEqual(['- a', '    1. b', '        - [ ] c']);
        expect(show('2) a\n\n    1. b')).toEqual(['«2) »a', '', '    «1. »b']);
    });
});

describe('lines of lists in Live Preview', () => {
    it('have the level of their item', () => {
        expect(getLevels('A.  a\n    i.  b\n        - c\n    - d\n- e\n    - f')).toEqual([1, 2, 3, 2, 1, 2]);
        expect(getLevels('- a\n\n  - b\n\n        code')).toEqual([1, null, 2, null, null]);
    });

    it('tell bullets apart, unless this is turned off', () => {
        const getMarkers = (settings?: Partial<PandocExtendedMarkdownSettings>): Array<string | undefined> =>
            showLivePreview('- a\n\n+ b\n\n* c', { settings }).map(({ classes }) =>
                classes.find(name => name.startsWith('pem-unordered-list-marker-')));

        expect(getMarkers()).toEqual([
            'pem-unordered-list-marker-dash', undefined,
            'pem-unordered-list-marker-plus', undefined,
            'pem-unordered-list-marker-star'
        ]);
        expect(getMarkers({ enableUnorderedListMarkerStyles: false })).toEqual(Array(5).fill(undefined));
    });

    it('align the lines after the first one with its text', () => {
        const lines = showLivePreview('A.  a\n    b\n  c\n\n(@d) e\n     f\n\n- g\n    h\n\n1. i\n    j');
        const isAligned = lines.map(({ classes }) => classes.includes('HyperMD-list-line-nobullet'));

        expect(lines.map(({ text }) => text).filter((_, index) => isAligned[index]))
            .toEqual(['«\u00A0»b', '«\u00A0»f', '«\u00A0»h']);
    });

    it('do not show list items which are text for Pandoc like those of Obsidian', () => {
        const isText = (text: string, settings?: Partial<PandocExtendedMarkdownSettings>): boolean[] =>
            showLivePreview(text, { settings })
                .map(({ classes }) => classes.includes('pem-pandoc-invalid-native-list'));

        expect(isText('Text\n- a', { enableListsWithoutPrecedingBlankline: false })).toEqual([false, true]);
        expect(isText('Text\n- a')).toEqual([false, false]);
        expect(isText('```\n- a\n```\n\n    - b')).toEqual(Array(5).fill(false));
    });
});

describe('custom labels in Live Preview', () => {
    it.each([
        ['x\n{::P} a', '«(P) »a'],
        ['|{::P} a', '{::P} a'],
        ['{::P|} a', '{::P} a'],
        ['{::P}| a', '{::P} a'],
        ['{::P} |a', '«(P) »a'],
        ['{::P} a|', '«(P) »a'],
        ['{::P(#n)} a\n', '{::P«1»} a'],
        ['{|::P(#n)} a', '{::P«1»} a'],
        ['{::P(#|n)} a', '{::P(#n)} a'],
        ['{::P(#n)} |a', '«(P1) »a'],
        ['{::P(#n)} a|', '{::«P1»} a']
    ])('show their source at the cursor: %j', (source, shown) => {
        const cursor = source.includes('|') ? source.indexOf('|') : 0;
        const lines = showLivePreview(source.replace('|', ''), { cursor });
        expect(lines.find(line => line.text.includes(':') || line.text.includes('('))?.text).toBe(shown);
    });

    it('have the numbers of their placeholders', () => {
        expect(show('{::P(#a)} a\n{::P(#b)} b\n{::(#a)+(#b)} c\n\nsee {::P(#b)}, {::(#a)+(#b)}, {::P(#c)}')).toEqual([
            '«(P1) »a', '«(P2) »b', '«(1+2) »c', '', 'see «(P2)», «(1+2)», {::P(#c)}'
        ]);
    });

    it('stay as they are if an earlier item has the label', () => {
        expect(show('{::P} a\n{::P} b\n\nsee {::P}')).toEqual(['«(P) »a', '«{::P} »b', '', 'see «(P)»']);
    });

    it('do not depend on whether lists need a blank line', () => {
        expect(show('Text\n{::P} a', { enableListsWithoutPrecedingBlankline: false }))
            .toEqual(show('Text\n{::P} a'));
    });
});
