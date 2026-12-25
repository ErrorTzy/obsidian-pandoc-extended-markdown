import { DEFAULT_SETTINGS } from '../../../src/shared/types/settingsTypes';
import { replaceCitations } from '../../../src/shared/inline/citations';
import { DocumentDivs } from '../../../src/shared/document/documentDivs';
import { readDocsTable } from '../../helpers/docsTables';

function readDivs(...openings: string[]): DocumentDivs {
    return DocumentDivs.read(openings.flatMap(opening => [opening, 'Text', ':::', '']), DEFAULT_SETTINGS);
}

describe('examples in docs/fenced-divs.md', () => {
    it.each(readDocsTable('fenced-divs.md', 'Openings'))('%s is the same as %s', (opening, native) => {
        const [div, expected] = readDivs(opening, native).all;

        expect(div.attributes).toEqual(expected.attributes);
    });

    it.each(readDocsTable('fenced-divs.md', 'Titles'))('%s has the title "%s"', (opening, title, reference) => {
        const { all, labels } = readDivs(opening);

        expect(all[0].reference.blockTitleText).toBe(title);
        expect(labels.get('a')?.referenceText).toBe(reference);
    });

    it('have these numbers', () => {
        const rows = readDocsTable('fenced-divs.md', 'Numbers');

        expect(readDivs(...rows.map(([opening]) => opening)).all.map(div => div.reference.blockTitleText))
            .toEqual(rows.map(([, title]) => title));
    });

    it.each(readDocsTable('fenced-divs.md', 'References'))('%s is shown as %s', (source, shown) => {
        const { labels } = readDivs('::: Theorem & #thm', '::: Lemma & #lem');

        expect(replaceCitations(source, key => labels.get(key)?.referenceText)).toBe(shown);
    });
});
