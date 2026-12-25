import { readFileSync } from 'fs';
import { join } from 'path';

import { edit, type Key } from '../../helpers/listEditing';

const DOCS = join(__dirname, '../../../docs/list-editing.md');
const KEY_LINE = /^--- (Enter|Shift\+Enter|Tab|Shift\+Tab)(, without renumbering)?\n/m;

interface Step {
    before: string;
    key: Key;
    hasNumbering: boolean;
    after: string;
}

/** Read the examples: a text, and then a key with the text after it, once or more. */
function readSteps(): Step[] {
    const blocks = readFileSync(DOCS, 'utf8').matchAll(/^( *)```text\n(.*?)^\1```$/gms);
    return [...blocks].flatMap(([, indent, block]) => {
        const [start, ...rest] = block.replace(new RegExp(`^${indent}`, 'gm'), '').split(KEY_LINE);
        const texts = [start, ...rest.filter((_, index) => index % 3 === 2)]
            .map(text => text.replace(/\n$/, ''));
        return texts.slice(1).map((after, index) => ({
            before: texts[index],
            key: rest[index * 3].replace('+', '-') as Key,
            hasNumbering: !rest[index * 3 + 1],
            after
        }));
    });
}

describe('examples in docs/list-editing.md', () => {
    const steps = readSteps();

    it('are found', () => {
        expect(steps.length).toBeGreaterThan(15);
    });

    it.each(steps)('$key in $before', ({ before, key, hasNumbering, after }) => {
        expect(edit(before, [key], { autoRenumberLists: hasNumbering })).toBe(after);
    });
});
