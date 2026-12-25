import { parseTaskCheckboxPrefix, stripTaskCheckboxFromContent } from '../../../../src/shared/lists/taskCheckbox';

describe('task checkboxes', () => {
    it('exposes task prefix geometry without treating task state as content', () => {
        expect(parseTaskCheckboxPrefix('  ', '[X]   content')).toEqual({
            spaces: '  [x]   ',
            content: 'content',
            taskState: 'checked',
            leadingSpaces: '  ',
            trailingSpaces: '   ',
            checkboxOffset: 2,
            contentOffset: 8,
            sourceCharacter: 'X'
        });
        expect(stripTaskCheckboxFromContent('[ ] content')).toBe('content');
        expect(stripTaskCheckboxFromContent('[x]content')).toBe('[x]content');
    });
});
