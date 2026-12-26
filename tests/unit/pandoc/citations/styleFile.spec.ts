import { describe, expect, it } from '@jest/globals';
import { readdirSync, readFileSync } from 'fs';

import { readStyleFile } from '../../../../src/pandoc/core/citations/styleFile';
import { readStyleSample } from '../../../../src/pandoc/core/citations/styleSample';
import { bundledSample, bundledStyleValue, BUNDLED_STYLES } from '../../../../src/pandoc/core/citations/styles';

const NAMESPACE = 'xmlns="http://purl.org/net/xbiblio/csl"';

describe('citation style files', () => {
    it('tell their title and language', () => {
        expect(readStyleFile(`<?xml version="1.0"?>\n<!-- <title>No</title> -->\n<style ${NAMESPACE} default-locale="zh-CN">
            <info><title>A &amp; B\n  &#x4e2d;</title></info><citation/></style>`))
            .toEqual({ title: 'A & B 中', language: 'zh-CN', parent: undefined });
    });

    it('can only refer to another style, which Pandoc would download', () => {
        expect(readStyleFile(`<style ${NAMESPACE}><info><title>Journal</title>
            <link href="http://www.zotero.org/styles/journal" rel="self"/>
            <link href="http://www.zotero.org/styles/elsevier-harvard" rel="independent-parent"/></info></style>`))
            .toEqual({ title: 'Journal', language: undefined, parent: 'elsevier-harvard' });
    });

    it.each(['', 'text', '<html></html>', '<style>p {}</style>', `<style ${NAMESPACE}><info/></style>`])(
        'are not files such as %j', text => {
            expect(readStyleFile(text)).toBeUndefined();
        });
});

describe('bundled styles', () => {
    const files = readdirSync('csl').filter(file => file.endsWith('.csl'));

    it('have a file, except for the one of Pandoc, and two samples', () => {
        const [first, ...others] = BUNDLED_STYLES;
        expect(bundledStyleValue(first.id)).toBe(first.id);
        expect(others.map(({ id }) => `${id}.csl`).sort()).toEqual(files.sort());
        for (const { id } of BUNDLED_STYLES) {
            expect(bundledSample(id, 'en').citation[0]).toContain('The proof is standard');
            expect(bundledSample(id, 'zh').entry.length).toBeGreaterThan(0);
        }
    });

    it.each(files)('%s has its license, and works without another file', file => {
        const text = readFileSync(`csl/${file}`, 'utf8');
        expect(text).toContain('<rights license="http://creativecommons.org/licenses/by-sa/3.0/">');
        expect(readStyleFile(text)).toMatchObject({ parent: undefined });
    });
});

describe('samples of styles', () => {
    it('have the formatting of Pandoc', () => {
        const para = (...c: unknown[]) => ({ t: 'Para', c });
        const text = (c: string) => ({ t: 'Str', c });
        const json = JSON.stringify({ blocks: [
            para(text('A'), { t: 'Space' }, { t: 'Cite', c: [[], [text('(1)'), { t: 'Superscript', c: [text('2')] }]] }),
            { t: 'Div', c: [['refs', [], []], [para(
                { t: 'Span', c: [['', ['csl-left-margin'], []], [text('[1]')]] },
                { t: 'Span', c: [['', ['csl-right-inline'], []], [
                    { t: 'Quoted', c: [{ t: 'DoubleQuote' }, [{ t: 'Emph', c: [text('T')] }]] }, text('.')
                ]] }
            )]] }
        ] });

        expect(readStyleSample(json)).toEqual({
            citation: ['A (1)', ['2', 's']],
            entry: ['[1] “', ['T', 'i'], '”.']
        });
        expect(readStyleSample('{"blocks":[]}')).toBeUndefined();
    });
});
