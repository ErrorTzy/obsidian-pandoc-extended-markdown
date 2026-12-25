import { extractCustomLabels } from '../../../src/shared/extractors/customLabelExtractor';
import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';

describe('Custom Label Extractor', () => {
    describe('extractCustomLabels', () => {
        it('should extract custom labels from markdown content', () => {
            const content = `{::P(#a)} First proposition
{::P(#b)} Second proposition
{::Q} Third statement
Regular text without labels`;

            const labels = extractCustomLabels(content, DEFAULT_SETTINGS);
            
            expect(labels).toHaveLength(3);
            expect(labels[0]).toMatchObject({
                label: 'P1',
                syntax: '{::P(#a)}',
                content: 'First proposition',
                lineNumber: 0
            });
            expect(labels[1]).toMatchObject({
                label: 'P2',
                syntax: '{::P(#b)}',
                content: 'Second proposition',
                lineNumber: 1
            });
            expect(labels[2]).toMatchObject({
                label: 'Q',
                syntax: '{::Q}',
                content: 'Third statement',
                lineNumber: 2
            });
        });

        it('should process placeholders correctly', () => {
            const content = `{::P(#a)} First
{::P(#b)} Second
{::P(#c)} Third
{::Q(#a)} Another first`;

            const labels = extractCustomLabels(content, DEFAULT_SETTINGS);
            
            expect(labels[0].label).toBe('P1');
            expect(labels[1].label).toBe('P2');
            expect(labels[2].label).toBe('P3');
            expect(labels[3].label).toBe('Q1');
        });

        it('should return empty array when enableCustomLabelLists is false', () => {
            const content = `{::P(#a)} First proposition
{::P(#b)} Second proposition`;

            const labels = extractCustomLabels(content, { ...DEFAULT_SETTINGS, enableCustomLabelLists: false });
            expect(labels).toHaveLength(0);
        });

        it('should handle complex labels with multiple placeholders', () => {
            const content = `{::P(#a),(#b)} Combined reference
{::Q(#a)-(#c)} Range reference`;

            const labels = extractCustomLabels(content, DEFAULT_SETTINGS);
            
            expect(labels[0].label).toBe('P1,2');
            expect(labels[1].label).toBe('Q1-3');
        });

        it('should handle empty content', () => {
            const labels = extractCustomLabels('', DEFAULT_SETTINGS);
            expect(labels).toHaveLength(0);
        });

        it('should give labels the numbers of Pandoc', () => {
            const content = '```\n{::P(#z)} code\n```\n\n{::P(#a)} x[^1]\n\n- {::P(#b)} y {::P(#n)}\n\n[^1]: {::P(#n)} z';

            const labels = extractCustomLabels(content, DEFAULT_SETTINGS);
            expect(labels.map(({ label, lineNumber }) => [label, lineNumber])).toEqual([['P1', 4], ['P3', 6], ['P2', 8]]);
        });

        it('should ignore non-label lines', () => {
            const content = `Regular paragraph
{::P(#a)} Label line
Another regular paragraph
   {::Q} Indented label
Final paragraph`;

            const labels = extractCustomLabels(content, DEFAULT_SETTINGS);
            expect(labels).toHaveLength(2);
            expect(labels[0].lineNumber).toBe(1);
            expect(labels[1].lineNumber).toBe(3);
        });
    });
});
