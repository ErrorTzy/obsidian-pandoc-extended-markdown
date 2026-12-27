import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';

import { getFormatExtensionChoices, parsePandocFormatValue } from '../../../src/pandoc/core/catalog/formatExtensions';
import { loadPandocOptionCatalog } from '../../../src/pandoc/core/catalog/loadCatalog';
import { findOptionSpec, optionNames } from '../../../src/pandoc/core/catalog/optionSpecs';
import { searchOptions } from '../../../src/pandoc/core/catalog/search';
import { resolvePandocValueWidget } from '../../../src/pandoc/core/catalog/valueWidgets';
import type { PandocShellRequest } from '../../../src/pandoc/core/ports';
import type { OptionSpec, PandocOptionCatalog } from '../../../src/pandoc/core/types';
import { parseExtensionList } from '../../../src/pandoc/core/catalog/formatExtensions';
import { parsePandocHelp } from '../../../src/pandoc/core/catalog/helpOptions';
import { parsePandocExtensionDescriptions } from '../../../src/pandoc/core/catalog/manPageExtensions';
import { parsePandocManPage } from '../../../src/pandoc/core/catalog/manPageOptions';
import { parseValueSyntax } from '../../../src/pandoc/core/catalog/valueSyntax';
import { BUNDLED_CATALOG, FORMAT_EXTENSION_CATALOG } from './catalogFixture';
import { createRunResult } from './guiFixture';

const HELP_TEXT = readFileSync('tests/unit/pandoc/fixtures/pandoc-help.txt', 'utf8');

const BUNDLED_MAN_PAGE = readFileSync('src/pandoc/metadata/pandoc-options.man.txt', 'utf8');
const BUNDLED_OPTIONS = parsePandocManPage(BUNDLED_MAN_PAGE);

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
        ['=DIRECTORY', 'directory', undefined],
        // The name of a folder inside of an EPUB file, not one of the computer.
        ['=DIRNAME', 'string', undefined],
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

    it('takes no line of a description for an option, however it begins', () => {
        const options = parsePandocManPage(`
OPTIONS
   General writer options
     --toc[=true|false], --table-of-contents[=true|false]
          Include a table of contents.  For PDF output via roff, use
          --pdf-engine pdfroff.

          It has no effect otherwise.

     --pdf-engine=PROGRAM
          Use the specified engine.
`);

        expect(options.map(({ key, description }) => [key, description])).toEqual([
            ['--toc', 'Include a table of contents. For PDF output via roff, use --pdf-engine pdfroff.\n\nIt has no effect otherwise.'],
            ['--pdf-engine', 'Use the specified engine.']
        ]);
    });

    it('measures the indentation in columns, as a tab stands for up to eight', () => {
        const options = parsePandocManPage([
            'OPTIONS',
            '   General options',
            '       -F PROGRAM, --filter=PROGRAM',
            '\t      Specify a filter (which must be',
            '\t\t non-executable),',
            '\t      and so on.',
            '   Reader options',
            '       --columns=NUMBER',
            '\t      Specify the width.'
        ].join('\n'));

        expect(options.map(({ key, description }) => [key, description])).toEqual([
            ['-F', 'Specify a filter (which must be non-executable), and so on.'],
            ['--columns', 'Specify the width.']
        ]);
    });

    it('keeps the first of two options with the same name', () => {
        const options = parsePandocManPage(`
     --columns=NUMBER
          The width.
     --columns=TEXT
          Something else.
`);

        expect(options.map(({ key, valueKind }) => [key, valueKind])).toEqual([['--columns', 'integer']]);
    });

    it.each([
        ['mandoc, as on macOS', 'pandoc-options.mandoc.txt'],
        ['groff with seven spaces before an option', 'pandoc-options.groff7.txt']
    ])('reads the same options from the manual as %s writes it', (_name, file) => {
        const options = parsePandocManPage(readFileSync(`tests/unit/pandoc/fixtures/${file}`, 'utf8'));
        const withoutSpaces = ({ description }: OptionSpec) => description.replace(/[\s\u2010—-]/g, '');

        expect(options.map(option => ({ ...option, description: '' })))
            .toEqual(BUNDLED_OPTIONS.map(option => ({ ...option, description: '' })));
        expect(options.map(withoutSpaces)).toEqual(BUNDLED_OPTIONS.map(withoutSpaces));
        expect(repeatedNames(options)).toEqual([]);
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
    ])('reads %s as "%s" with the value "%s"', (key, label, valueType) => {
        const option = findOptionSpec(BUNDLED_CATALOG, key)!;

        expect(optionNames(option).join(', ')).toBe(label);
        expect(option.valueAlternatives?.map(alternative => alternative.label).join(' | ') ?? option.valuePlaceholder ?? '')
            .toBe(valueType);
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
        expect(calls.length).toBeLessThanOrEqual(7);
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

    it('is not asked again for the extensions if it is too old to list them', async () => {
        const cache = createCache();
        const calls: string[] = [];
        const load = (version: string) => {
            calls.length = 0;
            return loadCatalog({ version, lua: '', cache, calls });
        };

        expect((await load('2.17.1.1')).formatExtensions).toEqual({});
        await load('2.17.1.1');
        expect(calls).toEqual(['--version']);

        // A newer one can list them, so that it has only failed this time.
        await load('3.1.3');
        await load('3.1.3');
        expect(calls).toContain('lua');
    });

    it('asks for the manual in a layout which does not depend on the terminal', async () => {
        const shells: PandocShellRequest[] = [];
        await loadCatalog({ manPage: HIGHLIGHTING_MAN_PAGE, shells, env: { PATH: '/opt/bin' } });

        expect(shells).toEqual([expect.objectContaining({
            command: 'man pandoc | col -b',
            env: { PATH: '/opt/bin', MANWIDTH: '80', MANPAGER: 'cat', PAGER: 'cat', MANROFFOPT: '-rHY=0' }
        })]);
    });

    it.each([
        ['with the manual of a newer one', BUNDLED_MAN_PAGE],
        ['without a manual', '']
    ])('only has the options which the installed Pandoc lists, %s', async (_name, manPage) => {
        const help = HELP_TEXT.split('\n').filter(line => !/--lof|--typst-input|-N\[/.test(line)).join('\n');
        const catalog = await loadCatalog({ manPage, help });

        expect(['--lof', '--list-of-figures', '--typst-input', '-N', '--number-sections']
            .filter(name => findOptionSpec(catalog, name))).toEqual([]);
        expect(findOptionSpec(catalog, '--lot')?.description).toContain('list of tables');
        expect(catalog.options).toHaveLength(BUNDLED_CATALOG.options.length - 4);
        expect(repeatedNames(catalog.options)).toEqual([]);
    });

    it('describes an extension in its own words, and in those of the manual only if it has none', async () => {
        const manPage = `${HIGHLIGHTING_MAN_PAGE}
   Extension: grid_tables
     Grid tables look like this:

            : Sample grid table.

   Extension: brand_new
     Only this version has it.
`;
        const { extensionDescriptions } = await loadCatalog({ manPage });

        expect(extensionDescriptions.grid_tables).toBe(BUNDLED_CATALOG.extensionDescriptions.grid_tables);
        expect(extensionDescriptions.brand_new).toBe('Only this version has it.');
    });

    it('has all options which it knows if Pandoc does not list its own', async () => {
        const catalog = await loadCatalog({ manPage: HIGHLIGHTING_MAN_PAGE, help: '' });

        expect(findOptionSpec(catalog, '--brand-new')).toBeDefined();
        expect(findOptionSpec(catalog, '--lof')).toBeDefined();
    });

    it('prefers the man page and adds the options which it lacks', async () => {
        const catalog = await loadCatalog({ manPage: HIGHLIGHTING_MAN_PAGE, help: `${HELP_TEXT}\n  --brand-new=TEXT\n` });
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

    // What newcomers mean with “font” or “margins” is in the words of the options: `optionEntries.spec.ts`.
});

describe('format extensions', () => {
    it('have a description for each one which Pandoc 3.14 lists', () => {
        const names = readFileSync('tests/unit/pandoc/fixtures/pandoc-extensions.txt', 'utf8').split('\n').filter(Boolean);

        expect(names).toHaveLength(90);
        expect(names.filter(name => !BUNDLED_CATALOG.extensionDescriptions[name])).toEqual([]);
    });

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

    it.each([
        ['/my-dir/reader.lua-smart', '/my-dir/reader.lua', ['-smart']],
        ['${luaFilterDir}/CustomLabelReader.lua-smart+alerts', '${luaFilterDir}/CustomLabelReader.lua', ['-smart', '+alerts']],
        ['/home/me/My Notes - copy/reader.lua', '/home/me/My Notes - copy/reader.lua', []],
        ['C:\\my-notes\\writer.lua', 'C:\\my-notes\\writer.lua', []],
        ['/notes.v2/gfm-alerts', '/notes.v2/gfm', ['-alerts']],
        ['${my-format}+smart', '${my-format}', ['+smart']],
        [' gfm+alerts ', 'gfm', ['+alerts']]
    ])('looks for extensions like Pandoc in %s, after the name of a file', (value, baseFormat, modifiers) => {
        const parsed = parsePandocFormatValue(value);

        expect(parsed.baseFormat).toBe(baseFormat);
        expect(parsed.modifiers.map(({ operator, name }) => operator + name)).toEqual(modifiers);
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
    help = HELP_TEXT,
    lua = 'markdown +footnotes\nmarkdown -alerts\n',
    cache = createCache(),
    calls = [] as string[],
    shells = [] as PandocShellRequest[],
    env = undefined as Record<string, string> | undefined
}): Promise<PandocOptionCatalog> {
    const outputs: Record<string, string> = {
        '--version': version && `pandoc ${version}\n`,
        '--help': help,
        '--list-input-formats': formats,
        '--list-output-formats': formats && 'html\nmarkdown\n',
        lua,
        '--list-highlight-styles': 'pygments\nsolarized\n'
    };

    return loadPandocOptionCatalog({
        findProgram: async name => name,
        runProcess: async ({ args: [arg] }) => {
            calls.push(arg);
            return createRunResult({ ok: outputs[arg] !== '', stdout: outputs[arg] ?? '' });
        },
        runShell: async request => {
            calls.push('man');
            shells.push(request);
            return createRunResult({ ok: manPage !== '', stdout: manPage });
        }
    }, { env }, cache);
}

function repeatedNames(options: OptionSpec[]): string[] {
    const names = options.flatMap(option => [option.key, ...option.aliases]);
    return names.filter((name, index) => names.indexOf(name) !== index);
}
