import { describe, expect, it } from '@jest/globals';

import { buildPandocProfileArgs } from '../../../src/pandoc/core/args/profileArgs';
import { buildPandocEnv } from '../../../src/pandoc/core/export/environment';
import { DEFAULT_EXPORT_PROFILES } from '../../../src/pandoc/core/settings/defaultProfiles';
import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { buildTemplateVariableContext } from '../../../src/pandoc/core/templates/templateVariables';
import type { ExportVariables, PandocExportProfile } from '../../../src/pandoc/core/export/types';
import { VARIABLES } from './draftFixture';

const variables: ExportVariables = {
    ...VARIABLES,
    fromFormat: 'markdown+wikilinks_title_after_pipe'
};

describe('export profiles', () => {
    it.each([undefined, []])('automatically applies bundled syntax to Markdown profiles with filters %j', luaFilters => {
        const profile: PandocExportProfile = {
            id: 'saved', name: 'Saved', type: 'pandoc', to: 'html', extension: '.html',
            from: 'markdown-smart+wikilinks_title_after_pipe', luaFilters
        };
        const before = JSON.stringify(profile);
        const args = buildPandocProfileArgs({ profile, variables });
        expect(args[2]).toBe('/plugin/lua_filter/CustomLabelReader.lua-smart+wikilinks_title_after_pipe');
        expect(args).toContain('--preserve-tabs');
        expect(args.filter(arg => arg === '--lua-filter')).toHaveLength(2);
        expect(args).toEqual(expect.arrayContaining([
            '/plugin/lua_filter/FencedDivExtendedSyntax.lua',
            '/plugin/lua_filter/CustomLabelList.lua'
        ]));
        expect(JSON.stringify(profile)).toBe(before);
    });

    it('does not apply bundled syntax automatically to other readers', () => {
        const args = buildPandocProfileArgs({
            profile: {
                id: 'html', name: 'HTML input', type: 'pandoc', to: 'docx', extension: '.docx',
                from: 'html', luaFilters: ['/custom/filter.lua']
            }, variables
        });
        expect(args[2]).toBe('html');
        expect(args.filter(arg => arg === '--lua-filter')).toHaveLength(1);
        expect(args).not.toContain('--preserve-tabs');
    });

    it('applies bundled filters only once when already configured', () => {
        const args = buildPandocProfileArgs({
            profile: {
                id: 'html', name: 'HTML', type: 'pandoc', to: 'html', extension: '.html',
                luaFilters: ['${luaFilterDir}/FencedDivExtendedSyntax.lua', '${luaFilterDir}/CustomLabelList.lua']
            }, variables
        });
        expect(args.filter(arg => arg === '/plugin/lua_filter/FencedDivExtendedSyntax.lua')).toHaveLength(1);
        expect(args.filter(arg => arg === '/plugin/lua_filter/CustomLabelList.lua')).toHaveLength(1);
    });

    it.each(['FencedDivExtendedSyntax.lua', 'CustomLabelList.lua'])
    ('keeps the bundled processing order when only %s is configured', file => {
        const args = buildPandocProfileArgs({
            profile: {
                id: 'html', name: 'HTML', type: 'pandoc', to: 'html', extension: '.html',
                luaFilters: [`${variables.luaFilterDir}/${file}`]
            }, variables
        });
        expect(args.indexOf('/plugin/lua_filter/FencedDivExtendedSyntax.lua'))
            .toBeLessThan(args.indexOf('/plugin/lua_filter/CustomLabelList.lua'));
    });

    it.each([
        ['--lua-filter', '${luaFilterDir}/CustomLabelList.lua'],
        ['--lua-filter=${luaFilterDir}/CustomLabelList.lua'],
        ['-L', '${luaFilterDir}/CustomLabelList.lua'],
        ['-L${luaFilterDir}/CustomLabelList.lua']
    ])('does not repeat a bundled filter configured in extra args %j', (...extraArgs) => {
        const args = buildPandocProfileArgs({
            profile: {
                id: 'html', name: 'HTML', type: 'pandoc', to: 'html', extension: '.html', extraArgs
            }, variables
        });
        expect(args.filter(arg => arg.includes('/plugin/lua_filter/CustomLabelList.lua'))).toHaveLength(1);
        expect(args).toContain('/plugin/lua_filter/FencedDivExtendedSyntax.lua');
    });

    it('adds the label filter after a fenced-div filter supplied in extra args', () => {
        const args = buildPandocProfileArgs({
            profile: {
                id: 'html', name: 'HTML', type: 'pandoc', to: 'html', extension: '.html',
                extraArgs: ['--lua-filter=/plugin/lua_filter/FencedDivExtendedSyntax.lua']
            }, variables
        });
        expect(args.filter(arg => arg.includes('FencedDivExtendedSyntax.lua'))).toHaveLength(1);
        expect(args.indexOf('--lua-filter=/plugin/lua_filter/FencedDivExtendedSyntax.lua'))
            .toBeLessThan(args.indexOf('/plugin/lua_filter/CustomLabelList.lua'));
    });

    it('automatically selects the source-aware reader for saved bundled-filter profiles', () => {
        const profile: PandocExportProfile = {
            id: 'saved', name: 'Saved', type: 'pandoc', to: 'html', extension: '.html',
            from: 'markdown-smart+wikilinks_title_after_pipe',
            luaFilters: ['${luaFilterDir}/CustomLabelList.lua']
        };
        const before = JSON.stringify(profile);
        const args = buildPandocProfileArgs({ profile, variables });
        expect(args[2]).toBe('/plugin/lua_filter/CustomLabelReader.lua-smart+wikilinks_title_after_pipe');
        expect(args).toContain('--preserve-tabs');
        expect(JSON.stringify(profile)).toBe(before);
    });

    it.each(['html', 'commonmark', '/custom/reader.lua'])('retains an explicit %s reader', from => {
        const args = buildPandocProfileArgs({
            profile: {
                id: 'saved', name: 'Saved', type: 'pandoc', to: 'html', extension: '.html',
                from, luaFilters: ['${luaFilterDir}/CustomLabelList.lua']
            }, variables
        });
        expect(args[2]).toBe(from);
        expect(args).not.toContain('--preserve-tabs');
    });

    it('keeps unrelated custom filters alongside the bundled syntax filters', () => {
        const args = buildPandocProfileArgs({
            profile: {
                id: 'custom', name: 'Custom', type: 'pandoc', to: 'html', extension: '.html',
                luaFilters: ['/custom/CustomLabelList.lua']
            }, variables
        });
        expect(args).toContain('/custom/CustomLabelList.lua');
        expect(args).toContain('/plugin/lua_filter/CustomLabelList.lua');
        expect(args[2]).toBe('/plugin/lua_filter/CustomLabelReader.lua+wikilinks_title_after_pipe');
    });

    describe('for the text of the note', () => {
        const FENCED_DIVS = '/plugin/lua_filter/FencedDivExtendedSyntax.lua';
        const CUSTOM_LABELS = '/plugin/lua_filter/CustomLabelList.lua';
        const BOTH = ['${luaFilterDir}/FencedDivExtendedSyntax.lua', '${luaFilterDir}/CustomLabelList.lua'];

        function filtersFor(source: string | undefined, overrides: Partial<PandocExportProfile> = {}): string[] {
            const args = buildPandocProfileArgs({
                profile: {
                    id: 'pdf', name: 'PDF', type: 'pandoc', to: 'pdf', extension: '.pdf', luaFilters: BOTH, ...overrides
                },
                variables,
                source
            });
            return args.filter((_arg, index) => args[index - 1] === '--lua-filter');
        }

        it.each([
            ['neither syntax', '*Text* with @citation', []],
            ['custom labels', '{::P1} text', [CUSTOM_LABELS]],
            ['a div', '::: Theorem #thm\ntext\n:::', [FENCED_DIVS]],
            ['a div in a quote', '> ::: {.theorem}\n> text\n> :::', [FENCED_DIVS]],
            ['a div in HTML', '<DIV class="theorem">text</DIV>', [FENCED_DIVS]],
            ['both', '::: Theorem\n{::P1} text\n:::', [FENCED_DIVS, CUSTOM_LABELS]]
        ])('uses only the bundled filters which it needs: %s', (_name, source, expected) => {
            expect(filtersFor(source)).toEqual(expected);
            expect(filtersFor(source, { luaFilters: undefined })).toEqual(expected);
        });

        it('keeps the filter for divs if callouts become divs', () => {
            const source = '> [!note]\n> text';
            expect(filtersFor(source)).toEqual([]);
            expect(filtersFor(source, { from: 'markdown+alerts' })).toEqual([FENCED_DIVS]);
        });

        it('keeps all if a filter of the user could add the syntax', () => {
            expect(filtersFor('text', { luaFilters: ['/custom/callouts.lua', ...BOTH] }))
                .toEqual(['/custom/callouts.lua', FENCED_DIVS, CUSTOM_LABELS]);
        });

        it('keeps all if the text is not known or not the input', () => {
            expect(filtersFor(undefined)).toEqual([FENCED_DIVS, CUSTOM_LABELS]);
            expect(filtersFor('text', { inputPath: '/vault/other.md' })).toEqual([FENCED_DIVS, CUSTOM_LABELS]);
        });

        it('does not change the filters of other input formats', () => {
            expect(filtersFor('text', { from: 'html' })).toEqual([FENCED_DIVS, CUSTOM_LABELS]);
        });
    });

    it('keeps an explicit reader override in extra arguments', () => {
        const args = buildPandocProfileArgs({
            profile: {
                id: 'saved', name: 'Saved', type: 'pandoc', to: 'html', extension: '.html',
                luaFilters: ['${luaFilterDir}/CustomLabelList.lua'],
                extraArgs: ['--from=html']
            }, variables
        });
        expect(args.at(-1)).toBe('--from=html');
    });

    it('ships the reference plugin core export formats as default profiles', () => {
        expect(DEFAULT_EXPORT_PROFILES.map(profile => profile.name)).toEqual([
            'Markdown',
            'HTML',
            'Typst',
            'PDF',
            'DOCX',
            'ODT',
            'RTF',
            'EPUB',
            'LaTeX',
            'MediaWiki',
            'reStructuredText',
            'Textile',
            'OPML',
            'Bibliography',
            'PPTX',
            'PDF slides',
            'Web slides'
        ]);
    });

    it('keeps an explicit saved profile list instead of re-adding deleted defaults', () => {
        const settings = normalizePandocExportSettings({
            profiles: [{
                id: 'html',
                name: 'HTML',
                type: 'pandoc',
                to: 'html',
                extension: '.html'
            }],
            presetsVersion: normalizePandocExportSettings().presetsVersion
        });

        expect(settings.profiles.map(profile => profile.id)).toEqual(['html']);
    });

    it('builds argument arrays with paths, filters, metadata, and extra args', () => {
        const profile: PandocExportProfile = {
            id: 'html',
            name: 'HTML',
            type: 'pandoc',
            to: 'html',
            extension: '.html',
            standalone: true,
            resourcePaths: ['${currentDir}', '${attachmentFolderPath}'],
            luaFilters: ['${luaFilterDir}/FencedDivExtendedSyntax.lua'],
            metadata: { title: '${currentFileName}' },
            extraArgs: ['--embed-resources', '--toc']
        };

        expect(buildPandocProfileArgs({ profile, variables })).toEqual([
            '/vault/note.md',
            '-f',
            '/plugin/lua_filter/CustomLabelReader.lua+wikilinks_title_after_pipe',
            '-t',
            'html',
            '--preserve-tabs',
            '-o',
            '/exports/note.html',
            '--standalone',
            '--resource-path',
            '/vault',
            '--resource-path',
            '/vault/assets',
            '--lua-filter',
            '/plugin/lua_filter/FencedDivExtendedSyntax.lua',
            '--lua-filter',
            '/plugin/lua_filter/CustomLabelList.lua',
            '--metadata',
            'title=note',
            '--embed-resources',
            '--toc'
        ]);
    });

    it('lets a profile override the output argument, as stored copies of the old TextBundle preset do', () => {
        const profile: PandocExportProfile = {
            id: 'textbundle', name: 'TextBundle', type: 'pandoc', to: 'commonmark_x-attributes', extension: '.md',
            extraArgs: ['-o', '${outputDir}/${outputFileName}.textbundle/text.md']
        };

        const args = buildPandocProfileArgs({ profile, variables });

        expect(args.filter(arg => arg === '-o')).toHaveLength(1);
        expect(args).toContain('/exports/note.textbundle/text.md');
        expect(args).not.toContain('/exports/note.html');
    });

    it('resolves outputExtension from the output format for editable output rows', () => {
        const profile: PandocExportProfile = {
            id: 'markdown',
            name: 'Markdown',
            type: 'pandoc',
            to: 'markdown',
            extension: '.html',
            outputPath: '${outputDir}/${currentFileName}${outputExtension}'
        };

        expect(buildPandocProfileArgs({ profile, variables })).toEqual([
            '/vault/note.md',
            '-f',
            '/plugin/lua_filter/CustomLabelReader.lua+wikilinks_title_after_pipe',
            '-t',
            'markdown',
            '--preserve-tabs',
            '-o',
            '/exports/note.md',
            '--lua-filter',
            '/plugin/lua_filter/FencedDivExtendedSyntax.lua',
            '--lua-filter',
            '/plugin/lua_filter/CustomLabelList.lua'
        ]);
    });

    it('includes bundled plugin syntax filters in Pandoc defaults', () => {
        const profile = DEFAULT_EXPORT_PROFILES.find(item => item.id === 'docx');

        expect(profile?.type).toBe('pandoc');
        if (profile?.type !== 'pandoc') return;

        const args = buildPandocProfileArgs({ profile, variables });

        expect(args).toEqual(expect.arrayContaining([
            '--lua-filter',
            '/plugin/lua_filter/FencedDivExtendedSyntax.lua',
            '--lua-filter',
            '/plugin/lua_filter/CustomLabelList.lua'
        ]));
    });

    it('merges injected platform defaults, user env, and runtime variables', () => {
        const env = buildPandocEnv({
            TEXINPUTS: '${pluginDir}/tex:',
            CUSTOM_OUT: '${outputPath}'
        }, variables, {
            PATH: '/opt/homebrew/bin:${PATH}'
        }, {
            HOME: '/home/test',
            PATH: '/usr/bin'
        });

        expect(env.TEXINPUTS).toBe('/plugin/tex:');
        expect(env.CUSTOM_OUT).toBe('/exports/note.html');
        expect(env.HOME).toBe('/home/test');
        expect(env.PATH).toBe('/opt/homebrew/bin:/usr/bin');
    });

    it('finds the search path of Windows, which names it Path', () => {
        const env = buildPandocEnv({ PATH: 'C:\\tools;${PATH}' }, variables, {}, {
            Path: 'C:\\Windows',
            USERPROFILE: 'C:\\Users\\me'
        });

        expect(env.PATH).toBe('C:\\tools;C:\\Windows');
        expect(env.HOME).toBe('C:\\Users\\me');
    });

    it('keeps the folders which the system names for LaTeX, after the one of the plugin', () => {
        const build = (platformEnv: Record<string, string>, runtimeEnv: Record<string, string>) =>
            buildPandocEnv({}, variables, platformEnv, runtimeEnv).TEXINPUTS;
        const windows = { TEXINPUTS: '${pluginDir}/textemplate/;${TEXINPUTS}' };

        expect(build({}, {})).toBe('/plugin/textemplate/:');
        expect(build({}, { TEXINPUTS: '/home/me/texmf//:' })).toBe('/plugin/textemplate/:/home/me/texmf//:');
        expect(build(windows, {})).toBe('/plugin/textemplate/;');
        expect(build(windows, { TEXINPUTS: 'C:\\tex;' })).toBe('/plugin/textemplate/;C:\\tex;');
        // A value of the user is all there is, unless it names the variable itself.
        expect(buildPandocEnv({ TEXINPUTS: '/mine:' }, variables, {}, { TEXINPUTS: '/system:' }).TEXINPUTS).toBe('/mine:');
    });

    it('has no variable whose default names something unknown', () => {
        expect(buildPandocEnv({}, variables, {}, {})).toEqual({ TEXINPUTS: '/plugin/textemplate/:' });
        expect(buildPandocEnv({}, {}, { PROXY: '${proxy}' }, { HOME: '/home/test' })).toEqual({ HOME: '/home/test' });
        // What the user has written stays to be seen.
        expect(buildPandocEnv({ MINE: '${nothing}' }, {}, {}, {})).toEqual({ MINE: '${nothing}' });
    });

    it('adds to the search path of the platform, and not only to the one of the system', () => {
        const env = buildPandocEnv({ PATH: '/opt/pandoc/bin:${PATH}' }, variables, {
            PATH: '/opt/homebrew/bin:${PATH}'
        }, { PATH: '/usr/bin' });

        expect(env.PATH).toBe('/opt/pandoc/bin:/opt/homebrew/bin:/usr/bin');
    });

    it('has one variable on Windows for names which differ in their case', () => {
        const system = { Path: 'C:\\Windows', USERPROFILE: 'C:\\Users\\me', TexInputs: 'C:\\tex;' };
        const user = { Path: 'C:\\tools;${PATH}', texinputs: 'C:\\mine;${TEXINPUTS}', Mine: 'a', MINE: 'b' };
        const env = buildPandocEnv(user, variables, {}, system, { os: 'windows' });

        expect(env).toEqual({
            HOME: 'C:\\Users\\me',
            PATH: 'C:\\tools;C:\\Windows',
            TEXINPUTS: 'C:\\mine;/plugin/textemplate/:C:\\tex;',
            Mine: 'b'
        });
        // Elsewhere these are different variables.
        expect(buildPandocEnv({ Path: '/tools' }, variables, {}, { PATH: '/usr/bin' }, { os: 'linux' }))
            .toMatchObject({ PATH: '/usr/bin', Path: '/tools' });
    });

    it('resolves opted-in runtime env variables in profile arguments', () => {
        const profile: PandocExportProfile = {
            id: 'html',
            name: 'HTML',
            type: 'pandoc',
            to: 'html',
            extension: '.html',
            resourcePaths: ['${PEM_RESOURCE_DIR}', '${currentDir}']
        };
        const context = buildTemplateVariableContext(variables, {
            PEM_RESOURCE_DIR: '/env/resources',
            currentDir: '/env/current'
        });

        expect(buildPandocProfileArgs({
            profile,
            variables: context.variables
        })).toEqual(expect.arrayContaining([
            '--resource-path',
            '/env/resources',
            '--resource-path',
            '/vault'
        ]));
    });
});
