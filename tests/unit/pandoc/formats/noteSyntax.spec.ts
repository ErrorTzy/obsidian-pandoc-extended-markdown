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

    it('leaves out highlights which LaTeX cannot set', () => {
        expect(detectNoteFormat('==重要==', 'docx')).toBe('markdown+mark');
        for (const to of ['pdf', 'latex', 'beamer+smart']) {
            expect(detectNoteFormat('==重要==', to)).toBe('markdown');
            expect(detectNoteFormat('==word==', to)).toBe('markdown+mark');
        }
    });
});
