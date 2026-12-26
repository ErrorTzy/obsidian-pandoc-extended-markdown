import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';

import { getFormatExtensionChoices, parsePandocFormatValue } from '../../../src/pandoc/core/catalog/formatExtensions';
import { loadPandocOptionCatalog } from '../../../src/pandoc/core/catalog/loadCatalog';
import { findOptionSpec, optionLabel, optionValueTypeText } from '../../../src/pandoc/core/catalog/optionSpecs';
import { searchOptionKeys, searchOptions } from '../../../src/pandoc/core/catalog/search';
import { resolvePandocValueWidget } from '../../../src/pandoc/core/catalog/valueWidgets';
import type { OptionSpec, PandocOptionCatalog } from '../../../src/pandoc/core/types';
import { parseExtensionList } from '../../../src/pandoc/core/catalog/formatExtensions';
import { parsePandocHelp } from '../../../src/pandoc/core/catalog/helpOptions';
import { parsePandocExtensionDescriptions } from '../../../src/pandoc/core/catalog/manPageExtensions';
import { parsePandocManPage } from '../../../src/pandoc/core/catalog/manPageOptions';
import { parseValueSyntax } from '../../../src/pandoc/core/catalog/valueSyntax';
import { BUNDLED_CATALOG, FORMAT_EXTENSION_CATALOG } from './catalogFixture';
import { createRunResult } from './guiFixture';

const HELP_TEXT = readFileSync('tests/unit/pandoc/fixtures/pandoc-help.txt', 'utf8');

const HIGHLIGHTING_MAN_PAGE = `
OPTIONS
   General writer options
     --syntax-highlighting=default|none|idiomatic|STYLE|FILE
          Set the syntax highlighting source.

     --brand-new=NUMBER
          Only this version has it.
`;

describe('value syntax', () => {
    it.each([
        [undefined, 'none', undefined],
        ['=FORMAT', 'format', undefined],
        ['=SEARCHPATH', 'pathList', undefined],
        ['=NUMBER', 'integer', undefined],
        ['=auto|none|preserve', 'enum', ['ENUM']],
        ['=default|none|idiomatic|STYLE|FILE', 'enum', ['ENUM', 'STYLE', 'FILE']],
        ['=DIR|FILE.zip', 'directory', ['DIR', 'FILE.zip']],
        ['=FILE|URL', 'file', ['FILE', 'URL']],
        ['[=FORMAT]', 'none', ['none', 'FORMAT']],
        ['[=true|false]', 'none', ['none', 'BOOLEAN']],
        ['=[true|false]', 'none', ['none', 'BOOLEAN']],
        [' KEY[=VAL]', 'keyValue', ['KEY', 'KEY=VAL']],
        ['=KEY[:VAL]', 'keyValue', ['KEY', 'KEY:VAL']],
        ['=NUMBER[,NUMBER,...]', 'integer', ['NUMBER', 'NUMBER,NUMBER,...']]
    ])('reads %s', (syntax, valueKind, alternatives) => {
        const value = parseValueSyntax(syntax);

        expect(value.valueKind).toBe(valueKind);
        expect(value.valueAlternatives?.map(alternative => alternative.id)).toEqual(alternatives);
    });

    it('lists the values to choose from', () => {
        expect(parseValueSyntax('=auto|none|preserve').values).toEqual(['auto', 'none', 'preserve']);
        expect(parseValueSyntax('[=true|false]').valueAlternatives?.[1].values).toEqual(['true', 'false']);
        expect(parseValueSyntax('=default|none|STYLE').valueAlternatives?.[0].values).toEqual(['default', 'none']);
    });
});

describe('man page', () => {
    it('reads names, description and meaning of an option', () => {
        const [option] = parsePandocManPage(`
OPTIONS
   General options
     -f FORMAT, -r FORMAT, --from=FORMAT, --read=FORMAT
          Specify input format. FORMAT can be:

          • markdown (Pandoc's Markdown)

          • gfm  (GitHub-Flavored Markdown), or the deprecated and less accu‐
            rate markdown_github.

          Extensions can be individually enabled or disabled.
   Reader options
     --columns=NUMBER
          Specify the column width.

EXIT CODES
     --not-an-option
`);

        expect(option).toEqual({
            key: '-f',
            aliases: ['-r', '--from', '--read'],
            name: 'from',
            description: [
                'Specify input format. FORMAT can be:',
                '• markdown (Pandoc\'s Markdown)',
                '• gfm (GitHub-Flavored Markdown), or the deprecated and less accurate markdown_github.',
                'Extensions can be individually enabled or disabled.'
            ].join('\n\n'),
            valueKind: 'format',
            valuePlaceholder: 'FORMAT',
            valueSeparators: { '-f': 'space', '-r': 'space', '--from': 'equals', '--read': 'equals' },
            repeatable: false,
            mapsTo: 'from'
        });
    });

    it('separates the names of an option which take different values', () => {
        const options = parsePandocManPage(`
     -H FILE, --include-in-header=FILE|URL
          Include contents of FILE, verbatim, at the end of the header.

     -p, --preserve-tabs[=true|false]
          Preserve tabs.
`);

        expect(options.map(option => [option.key, option.valuePlaceholder])).toEqual([
            ['-H', 'FILE'],
            ['--include-in-header', 'FILE|URL'],
            ['-p', undefined],
            ['--preserve-tabs', 'NONE|BOOLEAN']
        ]);
        expect(options[1].description).toBe(options[0].description);
    });

    it('ignores prose which only mentions options', () => {
        const options = parsePandocManPage(`
     --from and --to options below. Pandoc can also produce PDF output.
     --pdf-engine option or -t context, -t html, or -t ms to the command line.
     -t FORMAT, -w FORMAT, --to=FORMAT, --write=FORMAT
          Specify output format.
          --resource-path baz:bim is equivalent to --resource-path
     --resource-path=SEARCHPATH
          List of paths to search for images and other resources.
`);

        expect(options.map(option => [option.key, option.mapsTo])).toEqual([
            ['-t', 'to'],
            ['--resource-path', 'resourcePath']
        ]);
    });

    it('reads the descriptions of extensions', () => {
        expect(parsePandocExtensionDescriptions(`
   Extension: smart
     Interpret straight quotes as curly quotes in docu‐
     ments.

     This extension can be enabled/disabled for the following formats:

     input formats
            markdown, commonmark

   Extension: superscript, subscript
     Allows super/subscript markup.

     More about it.

   Extension: citations (org)
     Enables org citation syntax:

            [cite:@a]

     More about it.
`)).toEqual({
            smart: 'Interpret straight quotes as curly quotes in documents.',
            superscript: 'Allows super/subscript markup.',
            subscript: 'Allows super/subscript markup.',
            citations: 'Enables org citation syntax: [cite:@a]'
        });
    });
});

describe('bundled catalog', () => {
    it('has the options, sections and styles of the manual', () => {
        expect(BUNDLED_CATALOG.options.length).toBeGreaterThan(100);
        for (const key of ['--data-dir', '--columns', '--wrap', '--css', '--citeproc', '--mathjax', '--dump-args']) {
            expect(findOptionSpec(BUNDLED_CATALOG, key)?.description).not.toBe('');
        }
        const styles = findOptionSpec(BUNDLED_CATALOG, '--syntax-highlighting')?.valueAlternatives
            ?.find(alternative => alternative.id === 'STYLE');
        expect(styles?.values).toContain('pygments');
    });

    it.each([
        ['--standalone', '-s, --standalone', ''],
        ['--read', '-f, -r, --from, --read', 'FORMAT'],
        ['-o', '-o, --output', 'OFILE'],
        ['--id-prefix', '--id-prefix', 'STRING'],
        ['--toc', '--toc, --table-of-contents', 'none | BOOLEAN'],
        ['--extract-media', '--extract-media', 'DIR | FILE.zip'],
        ['--syntax-highlighting', '--syntax-highlighting', 'ENUM | STYLE | FILE'],
        ['-M', '-M', 'KEY | KEY=VAL'],
        ['--metadata', '--metadata', 'KEY | KEY:VAL']
    ])('shows %s as "%s" with the value "%s"', (key, label, valueType) => {
        const option = findOptionSpec(BUNDLED_CATALOG, key)!;

        expect(optionLabel(option)).toBe(label);
        expect(optionValueTypeText(option)).toBe(valueType);
    });

    it.each([
        ['--standalone', 'noneWidget'],
        ['-t', 'formatWidget'],
        ['-o', 'outputFileWidget'],
        ['--resource-path', 'pathWidget'],
        ['--css', 'textWidget'],
        ['--eol', 'selectWidget'],
        ['--columns', 'numberWidget'],
        ['-M', 'keyWidget']
    ])('edits %s with a %s', (key, type) => {
        expect(resolvePandocValueWidget(findOptionSpec(BUNDLED_CATALOG, key)).type).toBe(type);
    });

    it('edits a key with a value as a pair', () => {
        const pairOf = (key: string) =>
            resolvePandocValueWidget(findOptionSpec(BUNDLED_CATALOG, key)?.valueAlternatives?.[1]);

        expect(pairOf('--metadata')).toMatchObject({ type: 'keyValueWidget', separator: ':' });
        expect(pairOf('-M')).toMatchObject({ type: 'keyValueWidget', separator: '=' });
    });
});

describe('catalog of the installed Pandoc', () => {
    it('is the bundled one without Pandoc', async () => {
        const cache = createCache();
        const catalog = await loadCatalog({ version: '', cache });

        expect(catalog).toEqual(BUNDLED_CATALOG);
        expect(cache.stored.size).toBe(0);
    });

    it('is asked for once for each version of Pandoc', async () => {
        const cache = createCache();
        const calls: string[] = [];
        const load = (version: string) => {
            calls.length = 0;
            return loadCatalog({ version, manPage: HIGHLIGHTING_MAN_PAGE, cache, calls });
        };

        const catalog = await load('3.14');
        expect(calls.length).toBeLessThanOrEqual(6);
        expect(await load('3.14')).toEqual(catalog);
        expect(calls).toEqual(['--version']);

        await load('3.15');
        expect(calls).toContain('man');
    });

    it('is asked for again if Pandoc did not answer', async () => {
        const cache = createCache();
        await loadCatalog({ formats: '', cache });

        expect(cache.stored.size).toBe(0);
    });

    it('prefers the man page and adds the options which it lacks', async () => {
        const catalog = await loadCatalog({ manPage: HIGHLIGHTING_MAN_PAGE });
        const highlighting = findOptionSpec(catalog, '--syntax-highlighting');

        expect(highlighting?.description).toBe('Set the syntax highlighting source.');
        expect(highlighting?.valueAlternatives?.map(({ id, values }) => [id, values])).toEqual([
            ['ENUM', ['default', 'none', 'idiomatic']],
            ['STYLE', ['pygments', 'solarized']],
            ['FILE', undefined]
        ]);
        expect(findOptionSpec(catalog, '--brand-new')?.valueKind).toBe('integer');
        expect(findOptionSpec(catalog, '--columns')).toBeDefined();
        expect(repeatedNames(catalog.options)).toEqual([]);
        expect(catalog).toMatchObject({
            inputFormats: ['markdown'],
            outputFormats: ['html', 'markdown'],
            formatExtensions: {
                markdown: [{ name: 'footnotes', defaultEnabled: true }, { name: 'alerts', defaultEnabled: false }]
            }
        });
    });

    it('adds new options from --help without a man page', async () => {
        const catalog = await loadCatalog({ manPage: '' });

        expect(findOptionSpec(catalog, '--typst-input')).toMatchObject({
            valueKind: 'keyValue',
            valueSeparators: { '--typst-input': 'equals' }
        });
        // The bundled options say more: --help has --template=FILE.
        expect(findOptionSpec(catalog, '--template')?.valuePlaceholder).toBe('FILE|URL');
        expect(repeatedNames(catalog.options)).toEqual([]);
    });

    it('finds the same options in --help as in the manual', () => {
        const names = parsePandocHelp(HELP_TEXT).flatMap(option => [option.key, ...option.aliases]);

        expect(names).toEqual(expect.arrayContaining(['-f', '--read', '--table-of-contents', '-L', '--csl', '-h']));
        expect(names.filter(name => !findOptionSpec(BUNDLED_CATALOG, name)))
            .toEqual([]);
    });
});

describe('option search', () => {
    const search = (query: string) =>
        searchOptions(BUNDLED_CATALOG, query, 20).map(result => result.option.key);

    it('searches names and descriptions', () => {
        expect(search('from')[0]).toBe('-f');
        expect(search('--from')[0]).toBe('-f');
        expect(search('--read')[0]).toBe('-f');
        expect(search('table of contents')[0]).toBe('--toc');
        expect(search('Obsidian')).toEqual([]);
    });

    it.each([
        ['number sections', '--number-sections'],
        ['sections number', '--number-sections'],
        ['--number-sections', '--number-sections'],
        ['table contents', '--toc'],
        ['embed-resource', '--embed-resources'],
        ['tmplate', '--template']
    ])('finds %s without the exact text', (query, key) => {
        expect(search(query)).toContain(key);
    });

    it.each([
        ['toc', '--toc'],
        ['template', '--template'],
        ['css', '-c'],
        ['bibliography', '--bibliography']
    ])('puts the option %s first', (query, key) => {
        expect(search(query)[0]).toBe(key);
    });

    it.each([
        ['font', '-V'],
        ['margins', '-V'],
        ['page size', '-V'],
        ['Word template', '--reference-doc'],
        ['template for Word', '--reference-doc'],
        ['table of contents', '--toc'],
        ['citations', '-C']
    ])('knows what newcomers mean with %s', (query, key) => {
        expect(search(query)[0]).toBe(key);
    });

    it('suggests by name only', () => {
        expect(searchOptionKeys(BUNDLED_CATALOG, 'fr', 6)[0].option.key).toBe('-f');
        expect(searchOptionKeys(BUNDLED_CATALOG, 'number sections', 6)[0].option.key).toBe('--number-sections');
        expect(searchOptionKeys(BUNDLED_CATALOG, 'table contents', 6)).toEqual([]);
    });
});

describe('format extensions', () => {
    it('reads the extensions of all formats', () => {
        expect(parseExtensionList('gfm +footnotes\r\ngfm -smart\nignored\nhtml -smart\n')).toEqual({
            gfm: [{ name: 'footnotes', defaultEnabled: true }, { name: 'smart', defaultEnabled: false }],
            html: [{ name: 'smart', defaultEnabled: false }]
        });
    });

    it('splits a format into its base and modifiers', () => {
        expect(parsePandocFormatValue('markdown+wikilinks_title_after_pipe-alerts')).toEqual({
            baseFormat: 'markdown',
            modifiers: [
                { operator: '+', name: 'wikilinks_title_after_pipe' },
                { operator: '-', name: 'alerts' }
            ]
        });
    });

    it('classifies extensions as included, compatible, or incompatible', () => {
        const choices = getFormatExtensionChoices(
            FORMAT_EXTENSION_CATALOG,
            'markdown+wikilinks_title_after_pipe+not_real'
        );

        expect(choices).toEqual(expect.arrayContaining([
            expect.objectContaining({ name: 'fenced_divs', state: 'included', checked: true, editable: false }),
            {
                name: 'wikilinks_title_after_pipe',
                state: 'enabled',
                checked: true,
                editable: true,
                description: 'Supports URL-first wikilinks.'
            },
            expect.objectContaining({ name: 'not_real', state: 'incompatible', checked: true, editable: false })
        ]));
    });
});

function createCache() {
    const stored = new Map<string, string>();
    return {
        stored,
        read: async (version: string) => JSON.parse(stored.get(version) ?? 'null') ?? undefined,
        write: async (version: string, catalog: PandocOptionCatalog) => {
            stored.set(version, JSON.stringify(catalog));
        }
    };
}

function loadCatalog({
    version = '3.14',
    manPage = '',
    formats = 'markdown\n',
    cache = createCache(),
    calls = [] as string[]
}): Promise<PandocOptionCatalog> {
    const outputs: Record<string, string> = {
        '--version': version && `pandoc ${version}\n`,
        '--help': HELP_TEXT,
        '--list-input-formats': formats,
        '--list-output-formats': formats && 'html\nmarkdown\n',
        lua: 'markdown +footnotes\nmarkdown -alerts\n',
        '--list-highlight-styles': 'pygments\nsolarized\n'
    };

    return loadPandocOptionCatalog({
        findProgram: async name => name,
        runProcess: async ({ args: [arg] }) => {
            calls.push(arg);
            return createRunResult({ stdout: outputs[arg] ?? '' });
        },
        runShell: async () => {
            calls.push('man');
            return createRunResult({ ok: manPage !== '', stdout: manPage });
        }
    }, {}, cache);
}

function repeatedNames(options: OptionSpec[]): string[] {
    const names = options.flatMap(option => [option.key, ...option.aliases]);
    return names.filter((name, index) => names.indexOf(name) !== index);
}
