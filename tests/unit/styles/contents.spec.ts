import { readFileSync } from 'fs';
import { join } from 'path';

describe('contents of the styles', () => {
    const styles = readFileSync(join(process.cwd(), 'styles.css'), 'utf8');

    it('lists all parts in their order', () => {
        const contents = styles.slice(0, styles.indexOf('*/')).match(/(?<=^ \* - ).+$/gm);
        const parts = styles.match(/(?<=^\/\* === ).+(?= === \*\/$)/gm);

        expect(parts).toEqual(contents);
    });
});
