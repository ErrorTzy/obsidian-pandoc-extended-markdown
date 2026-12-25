import { EditorSelection } from '@codemirror/state';
import { createDecorations } from '../../../src/live-preview/decorations/createDecorations';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { App, Component } from 'obsidian';
import { createRenderedView, listDecorations } from '../../helpers/codemirror';
import { showLivePreview } from '../../helpers/livePreview';

/** Show each line with `T ` before a term, and `| ` before other text of a definition. */
const show = (text: string, options?: Parameters<typeof showLivePreview>[1]): string[] =>
    showLivePreview(text, options).map(({ text: shown, classes }) => {
        const isText = classes.includes('cm-pem-definition-paragraph') && !shown.includes('•');
        return `${isText ? '| ' : ''}${classes.includes('cm-pem-definition-term') ? 'T ' : ''}${shown}`;
    });

describe('definition lists in Live Preview', () => {
    it('have terms and definitions', () => {
        expect(show('Term\n: one\n~ two\n\nOther\n\n  : three')).toEqual([
            'T Term', '«• »one', '«• »two', '', 'T Other', '', '  «• »three'
        ]);
    });

    it('need a term of one line, like in Pandoc', () => {
        expect(show(': one')).toEqual([': one']);
        expect(show('a\nb\n: one')).toEqual(['a', 'b', ': one']);
        expect(show('Term\n\n\n: one')).toEqual(['Term', '', '', ': one']);
        expect(show('::: title\n: one\n:::')).toEqual(['«Title»', ': one', '«»']);
        expect(show('::: title\nTerm\n: one\n:::')).toEqual(['«Title»', 'T Term', '«• »one', '«»']);
    });

    it('have paragraphs, whose indentation is no code', () => {
        expect(show('Term\n: one\n  two\n\n    three\n\n        code\n\n    four')).toEqual([
            'T Term', '«• »one', '|   two', '', '|     three', '', '        code', '', '|     four'
        ]);
    });

    it('end before text without indentation', () => {
        expect(show('Term\n: one\n\nText\n\n    code\n\n- a\n    - b')).toEqual([
            'T Term', '«• »one', '', 'Text', '', '    code', '', '- a', '    - b'
        ]);
    });

    it('can be in definitions and lists', () => {
        expect(show('Term\n: Parent\n    : one')).toEqual(['T Term', 'T «• »Parent', '    «• »one']);
        expect(show('Term\n: one\n\n\tInner\n\t: two')).toEqual(['T Term', '«• »one', '', '| T \tInner', '\t«• »two']);
        expect(show('- Term\n  : one')).toEqual(['T - Term', '  «• »one']);
    });

    it('have a level for each list around them', () => {
        const levels = showLivePreview('Term\n: Parent\n    : one\n\ntext\n\n- Term\n  : two').map(({ classes }) =>
            classes.find(name => /^HyperMD-list-line-\d/.test(name))?.slice(-1));
        expect(levels).toEqual([undefined, '1', '2', undefined, undefined, undefined, '1', '2']);
    });

    it('mark the text of a term, but not the marker before it', () => {
        const text = 'Term\n: Parent\n    : one';
        const decorations = createDecorations(
            createRenderedView(text), normalizeSettings({}), { app: new App(), component: new Component() });
        expect(listDecorations(decorations)
            .filter(({ from, to, spec }) => from < to && spec.class?.includes('cm-pem-definition-term'))
            .map(({ from, to }) => text.slice(from, to))).toEqual(['Term', 'Parent']);
    });

    it('show the source of a marker within any selection', () => {
        const { cursor, range } = EditorSelection;
        const showDefinition = (...selection: ReturnType<typeof range>[]): string =>
            show('Term\n: one', { cursor: selection })[1];
        expect(showDefinition(cursor(5))).toBe('| : one');
        expect(showDefinition(cursor(7))).toBe('«• »one');
        expect(showDefinition(range(0, 6), cursor(9))).toBe('| : one');
    });

    it('stay as they are if they are turned off', () => {
        const text = 'Term\n: one\n\n    two';
        expect(show(text, { settings: { enableDefinitionLists: false } })).toEqual(text.split('\n'));
    });
});
