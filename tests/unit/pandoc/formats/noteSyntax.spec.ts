import { describe, expect, it } from '@jest/globals';

import { detectNoteFormat } from '../../../../src/pandoc/core/formats/noteSyntax';

describe('the format of a note', () => {
    it.each([
        ['plain text with | a | table |', 'markdown'],
        ['see [[Note|this]]', 'markdown+wikilinks_title_after_pipe'],
        ['an ==important== word', 'markdown+mark'],
        ['at https://example.org', 'markdown+autolink_bare_uris'],
        ['Buy:\n- milk\n- tea', 'markdown+lists_without_preceding_blankline'],
        ['Buy:\r\n1. milk', 'markdown+lists_without_preceding_blankline'],
        ['Buy:\n01) milk', 'markdown+lists_without_preceding_blankline'],
        ['The year the war ended was\n1945. It was a good year for many.', 'markdown'],
        ['As shown in\n3) the third case holds.', 'markdown'],
        ['- milk\n- tea', 'markdown'],
        ['# Buy\n- milk', 'markdown'],
        ['a == b and c == d', 'markdown'],
        ['[site](https://example.org)', 'markdown'],
        ['```\n[[Note]] ==x==\n```\n`==y==` and `[[b]]`', 'markdown'],
        ['```\ncode\n```\nText:\n- milk', 'markdown+lists_without_preceding_blankline'],
        ['---\ntags:\n- a\nlink: "[[b]]"\n---\ntext', 'markdown']
    ])('has what %j uses', (text, format) => {
        expect(detectNoteFormat(text, 'docx')).toBe(format);
    });

    it.each([
        ['a list', 'key: 1\nitems:\n- a\n- b'],
        ['a link in brackets', 'set -e\nif [[ -f x ]]; then echo; fi'],
        ['a highlight', 'x = 1\nif a==b and c==d:\n    pass'],
        ['a web address', 'cd /tmp\ncurl https://example.org/x']
    ])('does not look at code which seems to have %s in a later line', (_name, code) => {
        for (const fence of ['```', '~~~~']) {
            const note = `Text.\n\n${fence}sh\n${code}\n${fence}\n\nMore.`;
            expect(detectNoteFormat(note, 'html')).toBe('markdown');
            expect(detectNoteFormat(note.replace(/\n/g, '\r\n'), 'html')).toBe('markdown');
        }
        expect(detectNoteFormat(`Text.\n\n- item\n\n    \`\`\`\n    ${code.replace(/\n/g, '\n    ')}\n    \`\`\``, 'html'))
            .toBe('markdown');
    });

    it('looks at the text around code', () => {
        expect(detectNoteFormat('Text.\n\n```\na\nb\n```\nSee [[Note]] and ==mark== here.\n', 'html'))
            .toBe('markdown+wikilinks_title_after_pipe+mark');
        const compared = 'A ==real highlight== here.\n\n```py\nx = 1\nif a[i]==b[i] and c==d:\n    pass\n```\n';
        expect(detectNoteFormat(compared, 'pdf')).toBe('markdown+mark');
    });

    it('looks at the text below empty properties', () => {
        expect(detectNoteFormat('---\n---\nSee [[Note]].\n\n---\n\nmore', 'html')).toBe('markdown+wikilinks_title_after_pipe');
        expect(detectNoteFormat('\ufeff---\r\nlink: "[[b]]"\r\n---\r\ntext', 'html')).toBe('markdown');
    });

    it.each([
        ['backticks', '`'],
        ['tildes', '~'],
        ['opening brackets', '['],
        ['starts of links', ']('],
        ['signs', '='],
        ['spaces', ' '],
        ['words', 'word ']
    ])('is found in a time which grows with the length of the note, also for a line of 200,000 %s', (_name, part) => {
        const start = Date.now();
        detectNoteFormat(part.repeat(200_000), 'pdf');
        expect(Date.now() - start).toBeLessThan(1000);
    });

    it('leaves out highlights which LaTeX cannot set', () => {
        expect(detectNoteFormat('==重要==', 'docx')).toBe('markdown+mark');
        for (const to of ['pdf', 'latex', 'beamer+smart']) {
            expect(detectNoteFormat('==重要==', to)).toBe('markdown');
            expect(detectNoteFormat('==word==', to)).toBe('markdown+mark');
        }
    });
});
