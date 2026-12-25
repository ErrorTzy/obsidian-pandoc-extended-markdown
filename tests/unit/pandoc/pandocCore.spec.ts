import { describe, expect, it } from '@jest/globals';

import {
    buildPandocProfileArgs,
    DEFAULT_EXPORT_PROFILES
} from '../../../src/pandoc';
import {
    buildProfileDraftPreview,
    compileProfileDraft,
    createProfileDraft,
    hasValidationErrors,
    quoteTokenForPlatform,
    validateProfileDraft
} from '../../../src/pandoc/core';
import type { ExportVariables } from '../../../src/pandoc/core/export/types';
import { BUNDLED_CATALOG } from './catalogFixture';

const variables: ExportVariables = {
    vaultDir: '/vault',
    pluginDir: '/plugin',
    luaFilterDir: '/plugin/lua_filter',
    currentPath: '/vault/note.md',
    currentDir: '/vault',
    currentFileName: 'note',
    currentFileFullName: 'note.md',
    outputPath: '/exports/note.docx',
    outputDir: '/exports',
    outputFileName: 'note',
    outputFileFullName: 'note.docx',
    attachmentFolderPath: '/vault/assets',
    embedDirs: '/vault/assets',
    fromFormat: 'markdown',
    metadata: {}
};

describe('pandoc core', () => {
    it('validates formats, integers, and unknown keys', () => {
        const draft = {
            id: 'bad',
            name: 'Bad',
            type: 'pandoc' as const,
            extension: '.html',
            from: 'markdown',
            to: 'html',
            standalone: false,
            resourcePaths: [],
            luaFilters: [],
            metadata: {},
            optionRows: [
                { id: 'one', key: '--columns', value: 'wide', enabled: true },
                { id: 'two', key: '--not-real', value: '', enabled: true },
                { id: 'three', key: '--to', value: 'docx', enabled: true }
            ],
            customCommandTemplate: '',
            customShell: false
        };

        expect(validateProfileDraft(draft, BUNDLED_CATALOG)).toEqual(expect.arrayContaining([
            expect.objectContaining({ severity: 'error', rowId: 'one' }),
            expect.objectContaining({ severity: 'warning', rowId: 'two' })
        ]));
    });

    it('warns when manually added core options override built-in rows', () => {
        const draft = {
            id: 'duplicates',
            name: 'Duplicates',
            type: 'pandoc' as const,
            extension: '.html',
            from: '',
            to: '',
            standalone: false,
            resourcePaths: [],
            luaFilters: [],
            metadata: {},
            optionRows: [
                { id: 'input', key: 'input file', value: '${currentPath}', enabled: true, role: 'input' as const },
                { id: 'from', key: '-f', value: 'markdown', enabled: true },
                { id: 'to', key: '-t', value: 'html', enabled: true },
                { id: 'output', key: '-o', value: '${outputPath}', enabled: true },
                { id: 'from-duplicate', key: '--from', value: 'html', enabled: true },
                { id: 'to-duplicate', key: '--write', value: 'plain', enabled: true },
                { id: 'output-duplicate', key: '--output', value: '${outputDir}/other.txt', enabled: true }
            ],
            customCommandTemplate: '',
            customShell: false
        };

        expect(validateProfileDraft(draft, BUNDLED_CATALOG)).toEqual(expect.arrayContaining([
            expect.objectContaining({
                severity: 'warning',
                rowId: 'from-duplicate',
                message: expect.stringContaining('later value wins')
            }),
            expect.objectContaining({
                severity: 'warning',
                rowId: 'to-duplicate',
                message: expect.stringContaining('later value wins')
            }),
            expect.objectContaining({
                severity: 'warning',
                rowId: 'output-duplicate',
                message: expect.stringContaining('later value wins')
            })
        ]));
    });

    it('does not warn for supported path template variables', () => {
        const draft = {
            id: 'paths',
            name: 'Paths',
            type: 'pandoc' as const,
            extension: '.html',
            from: 'markdown',
            to: 'html',
            standalone: false,
            resourcePaths: [],
            luaFilters: [],
            metadata: {},
            optionRows: [
                { id: 'known', key: '--resource-path', value: '${currentDir}', enabled: true },
                { id: 'unknown', key: '--data-dir', value: '${missingDir}', enabled: true }
            ],
            customCommandTemplate: '',
            customShell: false
        };

        const issues = validateProfileDraft(draft, BUNDLED_CATALOG);

        expect(issues).not.toEqual(expect.arrayContaining([
            expect.objectContaining({ rowId: 'known' })
        ]));
        expect(issues).toEqual(expect.arrayContaining([
            expect.objectContaining({
                severity: 'warning',
                rowId: 'unknown',
                message: expect.stringContaining('missingDir')
            })
        ]));
    });

    it.each([
        ['--number-offset', '1,4', false],
        ['--number-offset', '2', false],
        ['--columns', '1,4', true]
    ])('checks whether %s takes the number "%s"', (key, value, isError) => {
        const draft = createProfileDraft({
            id: 'html',
            name: 'HTML',
            type: 'pandoc',
            extension: '.html',
            to: 'html',
            extraArgs: [`${key}=${value}`]
        });

        expect(hasValidationErrors(validateProfileDraft(draft, BUNDLED_CATALOG))).toBe(isError);
    });

    it('does not warn for file values on hybrid enum options', () => {
        const draft = {
            id: 'hybrid',
            name: 'Hybrid',
            type: 'pandoc' as const,
            extension: '.html',
            from: 'markdown',
            to: 'html',
            standalone: false,
            resourcePaths: [],
            luaFilters: [],
            metadata: {},
            optionRows: [
                { id: 'highlight', key: '--syntax-highlighting', value: '${pluginDir}/theme.theme', enabled: true }
            ],
            customCommandTemplate: '',
            customShell: false
        };

        expect(validateProfileDraft(draft, BUNDLED_CATALOG)).not.toEqual(expect.arrayContaining([
            expect.objectContaining({
                rowId: 'highlight',
                message: expect.stringContaining('not a known value')
            })
        ]));
    });

    it('accepts runtime env variables when they are part of the template context', () => {
        const draft = {
            id: 'paths',
            name: 'Paths',
            type: 'pandoc' as const,
            extension: '.html',
            from: 'markdown',
            to: 'html',
            standalone: false,
            resourcePaths: [],
            luaFilters: [],
            metadata: {},
            optionRows: [
                { id: 'input', key: 'input file', value: '${currentPath}', enabled: true, role: 'input' as const },
                { id: 'from', key: '-f', value: 'markdown', enabled: true },
                { id: 'to', key: '-t', value: 'html', enabled: true },
                { id: 'output', key: '-o', value: '${PEM_OUTPUT_DIR}/note.html', enabled: true }
            ],
            customCommandTemplate: '',
            customShell: false
        };

        expect(validateProfileDraft(draft, BUNDLED_CATALOG))
            .toEqual(expect.arrayContaining([
                expect.objectContaining({ rowId: 'output', message: expect.stringContaining('PEM_OUTPUT_DIR') })
            ]));
        expect(validateProfileDraft(draft, BUNDLED_CATALOG, [
            ...Object.keys(variables),
            'PEM_OUTPUT_DIR'
        ])).not.toEqual(expect.arrayContaining([
            expect.objectContaining({ rowId: 'output' })
        ]));
    });

    it('round-trips a default profile through the draft model', () => {
        const profile = DEFAULT_EXPORT_PROFILES.find(item => item.id === 'docx');
        expect(profile?.type).toBe('pandoc');
        if (profile?.type !== 'pandoc') return;

        const draft = createProfileDraft(profile);
        const compiled = compileProfileDraft(draft, BUNDLED_CATALOG);
        const fromRow = draft.optionRows.find(row => row.key === '-f');
        const toRow = draft.optionRows.find(row => row.key === '-t');

        expect(compiled).toMatchObject({
            ...profile,
            inputPath: '${currentPath}',
            outputPath: '${outputDir}/${currentFileName}${outputExtension}'
        });
        expect(fromRow?.value).toBe('${fromFormat}');
        expect(toRow?.value).toBe(profile.to);
        expect(validateProfileDraft(draft, BUNDLED_CATALOG)).toEqual([]);
        expect(draft.optionRows.map(row => row.key)).toEqual(expect.arrayContaining([
            'input file',
            '-f',
            '-t',
            '-o',
            '--resource-path',
            '-L'
        ]));
        expect(draft.optionRows.map(row => row.key)).not.toContain('-s');
        expect(buildPandocProfileArgs({ profile: compiled, variables })).toEqual(
            buildPandocProfileArgs({ profile, variables })
        );
    });

    it('builds a quoted command preview with resolved variables from a draft', () => {
        const preview = buildProfileDraftPreview({
            id: 'html',
            name: 'HTML',
            type: 'pandoc',
            extension: '.html',
            from: 'markdown',
            to: 'html',
            standalone: true,
            resourcePaths: ['${currentDir}'],
            luaFilters: [],
            metadata: { title: 'My note' },
            optionRows: [{ id: 'toc', key: '--toc', value: '', enabled: true }],
            customCommandTemplate: '',
            customShell: false
        }, BUNDLED_CATALOG, variables);

        expect(preview.tokens).toEqual(expect.arrayContaining([
            'pandoc',
            '/vault/note.md',
            '-f',
            '/plugin/lua_filter/CustomLabelReader.lua',
            '-t',
            'html',
            '--preserve-tabs',
            '--lua-filter',
            '/plugin/lua_filter/FencedDivExtendedSyntax.lua',
            '/plugin/lua_filter/CustomLabelList.lua',
            '--resource-path',
            '/vault',
            '--toc'
        ]));
        expect(preview.display).not.toContain('${');
        expect(preview.display).toContain('pandoc');
    });

    it('compiles colon-separated metadata rows from the command builder', () => {
        const compiled = compileProfileDraft({
            id: 'html',
            name: 'HTML',
            type: 'pandoc',
            extension: '.html',
            from: 'markdown',
            to: 'html',
            standalone: false,
            resourcePaths: [],
            luaFilters: [],
            metadata: {},
            optionRows: [
                { id: 'title', key: '--metadata', value: 'title:My note', enabled: true }
            ],
            customCommandTemplate: '',
            customShell: false
        }, BUNDLED_CATALOG);

        expect(compiled).toMatchObject({
            metadata: { title: 'My note' }
        });
    });

    it('keeps metadata rows which are not one value for one key', () => {
        const draft = createProfileDraft(DEFAULT_EXPORT_PROFILES[0]);
        const values = ['author=A', 'author=B', 'draft', 'subtitle=', ''];
        draft.optionRows.push(...values.map((value, index) =>
            ({ id: `metadata-${index}`, key: '-M', value, enabled: true })));

        const compiled = compileProfileDraft(draft, BUNDLED_CATALOG);
        const { tokens } = buildProfileDraftPreview(draft, BUNDLED_CATALOG, variables);

        expect(tokens.filter((_, index) => ['-M', '--metadata'].includes(tokens[index - 1])))
            .toEqual(['author=A', 'author=B', 'draft', 'subtitle=']);
        expect(createProfileDraft(compiled).optionRows.filter(row => row.key === '-M').map(row => row.value))
            .toEqual(['author=A', 'author=B', 'draft', 'subtitle=']);
    });

    it('uses parsed equals syntax for long option values in command previews', () => {
        const preview = buildProfileDraftPreview({
            id: 'html',
            name: 'HTML',
            type: 'pandoc',
            extension: '.html',
            from: 'markdown',
            to: 'html',
            standalone: false,
            resourcePaths: [],
            luaFilters: [],
            metadata: {},
            optionRows: [
                { id: 'tabs', key: '--preserve-tabs', value: 'false', enabled: true },
                { id: 'header', key: '-H', value: 'header.html', enabled: true },
                { id: 'long-header', key: '--include-in-header', value: 'header-url', enabled: true }
            ],
            customCommandTemplate: '',
            customShell: false
        }, BUNDLED_CATALOG, variables);

        expect(preview.tokens).toEqual(expect.arrayContaining([
            '--preserve-tabs=false',
            '-H',
            'header.html',
            '--include-in-header=header-url'
        ]));
        expect(preview.tokens).not.toEqual(expect.arrayContaining(['--preserve-tabs', 'false']));
    });

    it('quotes Windows path tokens without doubling path separators', () => {
        expect(quoteTokenForPlatform(
            'C:\\Users\\Scott\\My Note.md',
            'windows'
        )).toBe('"C:\\Users\\Scott\\My Note.md"');
        expect(quoteTokenForPlatform(
            'C:\\Images;D:\\Shared',
            'windows'
        )).toBe('"C:\\Images;D:\\Shared"');
    });
});
