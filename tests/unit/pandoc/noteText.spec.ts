import { describe, expect, it } from '@jest/globals';

import { normalizeNoteText, readNoteText } from '../../../src/pandoc/core/utils/noteText';

const F = '```';

describe('the text of a note', () => {
    it('has line ends of one kind, and no byte order mark', () => {
        expect(normalizeNoteText('\ufeffa\r\nb\rc\n')).toBe('a\nb\nc\n');
    });

    it.each([
        ['with values', '---\ntitle: x\ntags:\n- a\n---\n', 'text'],
        ['which are empty', '---\n---\n', 'See [[Note]].\n\n---\n\nmore'],
        ['which end with dots and spaces', '--- \ntitle: x\n... \n', 'text'],
        ['which end the note', '---\ntitle: x\n---', '']
    ])('is apart from its properties %s', (_name, properties, body) => {
        expect(readNoteText(properties + body)).toMatchObject({ properties, prose: body });
        const crlf = readNoteText(`\ufeff${properties}${body}`.replace(/\n/g, '\r\n'));
        expect(crlf).toMatchObject({ properties, prose: body });
    });

    it.each([
        ['a line', '---\n\ntitle: x\n---\ntext'],
        ['properties without an end', '---\ntitle: x\n\ntext'],
        ['a line below text', 'text\n---\ntitle: x\n---\n']
    ])('has no properties if it starts with %s, like in Pandoc', (_name, text) => {
        expect(readNoteText(text)).toMatchObject({ properties: '', prose: text });
    });

    it('is apart from all lines of its blocks of code', () => {
        const text = `Text:\n${F}yaml\nkey: 1\nitems:\n- a\n${F}\nSee [[Note]].\n\n~~~~\n${F}\n~~~\n~~~~~  \nEnd`;
        expect(readNoteText(text)).toEqual({
            properties: '',
            prose: 'Text:\n\nSee [[Note]].\n\n\nEnd',
            codeBlocks: ['key: 1\nitems:\n- a', `${F}\n~~~`],
            inlineCode: []
        });
        expect(readNoteText(text.replace(/\n/g, '\r\n'))).toEqual(readNoteText(text));
    });

    it('knows code in lists and quotes, and code which is not closed', () => {
        expect(readNoteText(`- item\n\n    ${F}js\n    [[a]]\n    ${F}\n> ${F}\n> ==b==\n> ${F}\nText\n${F}\nopen\n\nto the end`))
            .toMatchObject({ prose: '- item\n\n\n\nText\n', codeBlocks: ['    [[a]]', '> ==b==', 'open\n\nto the end'] });
    });

    it('takes a line of backticks with text after them for text', () => {
        expect(readNoteText(`${F}js${F} and ${F}\n[[a]]`)).toMatchObject({ codeBlocks: [], prose: '  and ```\n[[a]]' });
    });

    it('is apart from the code in its lines', () => {
        expect(readNoteText('a `b` c ``d ` e`` f ` g\n`h\ni`'))
            .toMatchObject({ prose: 'a   c   f ` g\n`h\ni`', inlineCode: ['b', 'd ` e'] });
    });

    it.each([
        ['backticks', '`'],
        ['tildes', '~'],
        ['backticks with spaces', '` '],
        ['runs of one and two backticks', '`` ` '],
        ['lines of code marks', '```\n'],
        ['spaces', ' '],
        ['letters', 'a']
    ])('is read in a time which grows with its length, also for 200,000 %s', (_name, part) => {
        const start = Date.now();
        readNoteText(part.repeat(200_000));
        readNoteText(`---\n${part.repeat(200_000)}`);
        expect(Date.now() - start).toBeLessThan(2000);
    });
});
