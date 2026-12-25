import type { PandocExtendedMarkdownSettings } from '../../../../src/shared/types/settingsTypes';

import { DocumentDivs } from '../../../../src/shared/document/documentDivs';

describe('DocumentDivs', () => {
    const settings = {
        enableFencedDivs: true
    } as PandocExtendedMarkdownSettings;

    const read = (doc: string, options = {}) => DocumentDivs.read(doc.split('\n'), { ...settings, ...options });
    const scan = (doc: string) => read(doc).labels;

    it('collects labels from adjacent and nested Pandoc fenced divs', () => {
        const labels = scan([
            '::: {.outer #outer title="Outer &"}',
            '::: {.inner #inner title="Inner &"}',
            'Nested content.',
            ':::',
            '::: {.sibling #sibling title="Sibling &"}',
            'Sibling content.',
            ':::',
            ':::'
        ].join('\n'));

        expect([...labels.keys()]).toEqual(['outer', 'inner', 'sibling']);
        expect(labels.get('outer')?.content).toContain('Nested content.');
        expect(labels.get('inner')?.referenceText).toBe('Inner 1');
        expect(labels.get('sibling')?.referenceText).toBe('Sibling 1');
    });

    it.each([
        ['::: {.theorem title="Theorem &"}', 'Theorem 1'],
        ['::: {.lemma #lem}', 'Lemma'],
        ['::: {#standalone}', ''],
        ['::: & Note {.note}', '1 Note'],
        ['::: Case_&.&', 'Case 1.1'],
        ['::: {.case .no-num title="Case &.&"}', 'Case &.&'],
        ['::: Case_& no-num', 'Case &']
    ])('titles the block of %s', (opening, title) => {
        expect(read(`${opening}\ntext\n:::`).all[0].reference.blockTitleText).toBe(title);
    });

    it('has blocks without titles when fenced div extras are disabled', () => {
        const [div] = read('::: {.theorem #thm title="Theorem &"}\ntext\n:::', { enableFencedDivExtras: false }).all;
        expect(div.reference).toMatchObject({ label: 'thm', content: 'text', blockTitleText: '' });
    });

    it('tells the content of a div, and where it starts', () => {
        const { all } = read('> ::: {.a}\n>\n> ::: {.b}\n> text\n> :::\n> :::\n\n::: {.c}\n:::');
        expect(all.map(({ content, contentLine, startLine }) => [content, startLine, contentLine]))
            .toEqual([['text', 0, 3], ['text', 2, 3], ['', 7, 7]]);
    });

    it('collects labels from readable shorthand when readable shorthand is enabled', () => {
        const labels = scan([
            '::: Theorem #thm title="Theorem &"',
            'Readable content.',
            ':::',
            '',
            'See @thm.'
        ].join('\n'));

        expect(labels.get('thm')?.referenceText).toBe('Theorem 1');
        expect(labels.get('thm')?.content).toBe('Readable content.');
    });

    it('renders arbitrary fenced div classes without implicit numbering', () => {
        const labels = scan([
            '::: {.proposition #prop:a}',
            'A proposition.',
            ':::',
            '',
            '::: {.remark #rem:a}',
            'A remark.',
            ':::',
            '',
            '::: {.proposition #prop:b}',
            'Another proposition.',
            ':::'
        ].join('\n'));

        expect(labels.get('prop:a')?.referenceText).toBe('Proposition');
        expect(labels.get('rem:a')?.referenceText).toBe('Remark');
        expect(labels.get('prop:b')?.referenceText).toBe('Proposition');
    });

    it('uses title as the reference type label before falling back to class or unnumbered Div', () => {
        const labels = scan([
            '::: {.logic-block #prem:a title="Premise &"}',
            'Premise content.',
            ':::',
            '',
            '::: {.presupposition #pre:a}',
            'Presupposition content.',
            ':::',
            '',
            '::: {#misc:a}',
            'Misc content.',
            ':::'
        ].join('\n'));

        expect(labels.get('prem:a')).toMatchObject({
            title: 'Premise &',
            titleTemplate: 'Premise &',
            typeLabel: 'Premise',
            typeKey: 'premise',
            number: 1,
            numberParts: [1],
            numberingEnabled: true,
            referenceText: 'Premise 1',
            blockTitleText: 'Premise 1',
            classes: ['logic-block']
        });
        expect(labels.get('pre:a')?.referenceText).toBe('Presupposition');
        expect(labels.get('misc:a')?.referenceText).toBe('Div');
    });

    it('supports front placeholders, multi-part counters, and no-num literals', () => {
        const labels = scan([
            '::: {.case #c1 title="Case &"}',
            ':::',
            '',
            '::: {.case #c1a title="Case &.&"}',
            ':::',
            '',
            '::: {.case #c1b title="Case &.&"}',
            ':::',
            '',
            '::: {.case #c2 title="Case &"}',
            ':::',
            '',
            '::: {.case #c2a title="Case &.&.&"}',
            ':::',
            '',
            '::: {.note #front title="& Note"}',
            ':::',
            '',
            '::: {.warning #literal .no-num title="AT&T Warning"}',
            ':::'
        ].join('\n'));

        expect(labels.get('c1')?.referenceText).toBe('Case 1');
        expect(labels.get('c1a')?.referenceText).toBe('Case 1.1');
        expect(labels.get('c1b')?.referenceText).toBe('Case 1.2');
        expect(labels.get('c2')?.referenceText).toBe('Case 2');
        expect(labels.get('c2a')?.referenceText).toBe('Case 2.1.1');
        expect(labels.get('front')?.referenceText).toBe('1 Note');
        expect(labels.get('literal')?.referenceText).toBe('AT&T Warning');
    });

    it('numbers readable shorthand placeholder classes through synthesized titles', () => {
        const labels = scan([
            '::: Case & #c1',
            'Top-level case.',
            ':::',
            '',
            '::: Case &.& #c1a',
            'Nested case.',
            ':::',
            '',
            '::: & Note #n1',
            'Front-numbered note.',
            ':::',
            '',
            '::: Case_&.& #c1b',
            'Embedded placeholder class.',
            ':::',
            '',
            '::: Case & #literal no-num',
            'Numbering disabled.',
            ':::'
        ].join('\n'));

        expect(labels.get('c1')).toMatchObject({
            classes: ['Case', '&'],
            title: 'Case &',
            referenceText: 'Case 1',
            blockTitleText: 'Case 1'
        });
        expect(labels.get('c1a')?.referenceText).toBe('Case 1.1');
        expect(labels.get('n1')?.referenceText).toBe('1 Note');
        expect(labels.get('c1b')).toMatchObject({
            classes: ['Case_&.&'],
            title: 'Case &.&',
            referenceText: 'Case 1.2'
        });
        expect(labels.get('literal')?.referenceText).toBe('Case &');
    });

    it('matches Pandoc export escaping for literal ampersands in native titles', () => {
        const labels = scan([
            '::: {.case #single title="AT\\&T-&.&"}',
            'Single backslash is consumed by Markdown.',
            ':::',
            '',
            '::: {.case #double title="AT\\\\&T-&.&"}',
            'Doubled backslash preserves the numbering escape.',
            ':::'
        ].join('\n'));

        expect(labels.get('single')?.referenceText).toBe('AT1T-&.&');
        expect(labels.get('double')?.referenceText).toBe('AT&T-1.1');
    });

    it('does not collect labels from readable shorthand when readable shorthand is disabled', () => {
        const labels = DocumentDivs.read([
                '::: Theorem #thm data=1',
                'Readable content.',
                ':::'
            ], { ...settings, enableReadableFencedDivSyntax: false }).labels;

        expect(labels.has('thm')).toBe(false);
    });

    it('collects native labels when readable shorthand is disabled and fenced div extras are enabled', () => {
        const labels = DocumentDivs.read([
                '::: {.theorem #thm title="Theorem &"}',
                'Strict content.',
                ':::'
            ], { ...settings, enableReadableFencedDivSyntax: false }).labels;

        expect(labels.get('thm')?.referenceText).toBe('Theorem 1');
    });

    it('does not collect labels when fenced div extras are disabled', () => {
        const labels = DocumentDivs.read([
                '::: {.theorem #thm title="Theorem &"}',
                'Content.',
                ':::'
            ], { ...settings, enableFencedDivExtras: false }).labels;

        expect(labels.size).toBe(0);
    });

    it('does not collect labels from openings that Pandoc treats as paragraph text', () => {
        const labels = scan([
            'Paragraph before.',
            '::: {.note #invalid}',
            'Still paragraph text.',
            ':::',
            '',
            '::: {.note #valid}',
            'Actual div.',
            ':::'
        ].join('\n'));

        expect(labels.has('invalid')).toBe(false);
        expect(labels.has('valid')).toBe(true);
    });

    it('does not collect labels from indented openings', () => {
        const labels = scan([
            ' ::: {.note #invalid}',
            'content',
            ':::'
        ].join('\n'));

        expect(labels.size).toBe(0);
    });

    it('counts the divs in quotes, lists, definitions, and grid table cells like Pandoc', () => {
        const divs = read([
            '> ::: {.theorem #quote title="Theorem &"}',
            '> a',
            '> :::',
            '',
            '- b',
            '',
            '  ::: {.theorem #list title="Theorem &"}',
            '  b',
            '  :::',
            '',
            'Term',
            '',
            ':   ::: {.theorem #definition title="Theorem &"}',
            '    c',
            '    :::',
            '',
            '+------------------------------------------+',
            '| ::: {.theorem #cell title="Theorem &"}   |',
            '| d                                        |',
            '| :::                                      |',
            '+------------------------------------------+',
            '',
            '::: {.theorem #last title="Theorem &"}',
            'e',
            ':::'
        ].join('\n'));

        expect(Array.from(divs.labels.values(), ({ label, referenceText, content }) =>
            [label, referenceText, content])).toEqual([
            ['quote', 'Theorem 1', 'a'],
            ['list', 'Theorem 2', 'b'],
            ['definition', 'Theorem 3', 'c'],
            ['cell', 'Theorem 4', 'd'],
            ['last', 'Theorem 5', 'e']
        ]);
        expect(divs.all.map(({ startLine, contentLine, cell }) => [startLine, contentLine, cell])).toEqual([
            [0, 1, undefined], [6, 7, undefined], [12, 13, undefined], [16, 16, 0], [22, 23, undefined]
        ]);
        expect(divs.divs.map(({ startLine }) => startLine)).toEqual([22]);
        expect(divs.getInTable(16).map(({ reference }) => reference.label)).toEqual(['cell']);
        expect(Array.from(divs.contained.keys())).toEqual([0, 6, 12]);
    });

    it('reads divs between rules in a cell', () => {
        const divs = read(['+-----------+', '| ---       |', '|           |', '| ::: {#a}  |', '| x         |', '| :::       |',
            '|           |', '| ---       |', '|           |', '| ::: {#b}  |', '| y         |', '| :::       |', '+-----------+'
        ].join('\n'));
        expect(Array.from(divs.labels.keys())).toEqual(['a', 'b']);
    });

    it('reads no divs where Pandoc has code or indented text', () => {
        const divs = read(['```', '::: note', '```', '', '    ::: tip', '', '::: real', 'x', ':::'].join('\n'));
        expect(divs.all.map(({ attributes }) => attributes.classes)).toEqual([['real']]);
    });
});
