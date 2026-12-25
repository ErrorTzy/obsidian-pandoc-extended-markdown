import { DEFAULT_SETTINGS } from '../../../../src/shared/types/settingsTypes';
import { DocumentLabels } from '../../../../src/shared/document/documentLabels';
import { createTableOptions } from '../../../../src/shared/blocks/blockOptions';

const read = (text: string): DocumentLabels => DocumentLabels.read(
    text, createTableOptions({ ...DEFAULT_SETTINGS, enableListsWithoutPrecedingBlankline: false }));
const describeItems = (text: string): string =>
    read(text).all.map(({ rawLabel, label }) => `${rawLabel}=${label}`).join(' ');

const GRID = [
    '+---------------+---------------+',
    '| {::P(#c)} x   | text          |',
    '|               |               |',
    '| {::P(#d)} x   | {::P(#e)} z   |',
    '+---------------+---------------+'
].join('\n');

describe('DocumentLabels', () => {
    // All labels are those of CustomLabelList.lua with Pandoc 3.14.
    it.each([
        ['in the order of the source', '{::P(#b)} x\n{::P(#a)} y\n\n{::Q(#b)-(#c)} z', 'P(#b)=P1 P(#a)=P2 Q(#b)-(#c)=Q1-3'],
        ['after other lines of a paragraph', 'text\n   {::P(#a)} x\nmore\n{::P(#b)} y', 'P(#a)=P1 P(#b)=P2'],
        ['only if a space follows', '{::P(#a)}x\n\n{::P(#b)}\ny\n\n{::P(#c)} z', 'P(#c)=P1'],
        ['only at the start of a line', 'see {::P(#a)} x\n\n\\{::P(#b)} x\n\n**{::P(#c)} x**\n\n{::P(#d)} z', 'P(#d)=P1'],
        ['in lists, quotes, and fenced divs', '- {::P(#a)} x\n\n  {::P(#b)} y\n\n> {::P(#c)} z\n\n::: note\n{::P(#d)} z\n:::', 'P(#a)=P1 P(#b)=P2 P(#c)=P3 P(#d)=P4'],
        ['not in headings, terms, and verse', '# {::P(#a)} x\n\n{::P(#b)} term\n:   {::P(#c)} x\n\n| {::P(#d)} x\n\n{::P(#e)} z', 'P(#c)=P1 P(#e)=P2'],
        ['not in code and formulas', '```\n{::P(#a)} x\n```\n\n    {::P(#b)} x\n\na `b\n{::P(#c)} y` $c\n{::P(#d)} y$\n{::P(#e)} z', 'P(#e)=P1'],
        ['in tables', `| a |\n|---|\n| {::P(#a)} x |\n\n${GRID}\n\n{::P(#b)} z`, 'P(#a)=P1 P(#c)=P2 P(#d)=P3 P(#e)=P4 P(#b)=P5'],
        ['between rules in a cell', '+------------+\n| ---        |\n|            |\n| {::P(#a)} x|\n|            |\n| ---        |\n|            |\n| {::P(#b)} y|\n+------------+', 'P(#a)=P1 P(#b)=P2'],
        ['in notes where they are referred to', '{::P(#a)} x[^1]\n{::P(#b)} y\n\n[^1]: {::P(#n)} z\n\n[^2]: {::P(#u)} unused', 'P(#a)=P1 P(#n)=P2 P(#b)=P3'],
        ['in the notes of headings', '# x[^1]\n\n{::P(#b)} y\n\n[^1]: {::P(#n)} z', 'P(#n)=P1 P(#b)=P2'],
        ['in the last definition of a note', 'x[^1] y[^1]\n\n[^1]: {::P(#a)} z\n\n[^1]: {::P(#b)} z', 'P(#b)=P1'],
        ['not in notes of other notes', 'x[^1]\n\n[^1]: {::P(#a)} z[^2]\n\n[^2]: {::P(#b)} z', 'P(#a)=P1'],
        ['in inline notes', 'x^[a\n{::P(#a)} b] y^[{::P(#b)} c ^[{::P(#c)} d]]\n{::P(#d)} z', 'P(#a)=P1 P(#b)=P2 P(#c)=P3 P(#d)=P4']
    ])('numbers items %s', (_name, text, expected) => {
        expect(describeItems(text)).toBe(expected);
    });

    it('tells the line and content of items', () => {
        const lines = ['text', '{::P} x {::P}', '', `x[^1] y^[{::Q} n]`, '', ...GRID.split('\n'), '', '[^1]: {::R} *z*'];
        expect(read(lines.join('\n')).all.map(({ label, line, content }) => [label, line, content])).toEqual([
            ['P', 1, 'x {::P}'], ['R', 11, '*z*'], ['Q', 3, 'n'], ['P1', 5, 'x'], ['P2', 5, 'x'], ['P3', 5, 'z']
        ]);
    });

    it('resolves references to items and expressions', () => {
        const labels = read("see {::P(#b)}\n\n{::P(#a)'} x\n\n{::P(#b)} y");
        const references = ['P(#b)', "P(#a)'", 'P(#a)', '(#a)+(#b)', 'P(#c)', 'Q(#a)', 'P'];
        expect(references.map(label => labels.getLabel(label))).toEqual(['P2', "P1'", 'P1', '1+2', null, 'Q1', null]);
        expect(references.filter(label => labels.isDefined(label))).toEqual(['P(#b)', "P(#a)'"]);
    });
});
