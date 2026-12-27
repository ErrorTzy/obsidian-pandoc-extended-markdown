import { describe, expect, it } from '@jest/globals';

import { buildExportVariables } from '../../../src/pandoc/core/export/variables';
import { normalizePandocExportSettings } from '../../../src/pandoc/core/settings/settings';
import { renderExportTemplate } from '../../../src/pandoc/core/templates/template';
import {
    buildExampleVariables,
    buildFileVariables,
    getDefaultOutputFolder
} from '../../../src/pandoc/gui/obsidian/workspace/exportVariables';
import { createSystem } from './guiFixture';

describe('export variables', () => {
    it('resolves vault, current file, output, plugin, filter, attachment, and embed paths', () => {
        const variables = buildExportVariables({
            vault: {
                adapter: {
                    getBasePath: () => '/vault',
                    getFullPath: path => `/vault/${path}`
                },
                config: {
                    attachmentFolderPath: 'assets',
                    useMarkdownLinks: false
                }
            },
            metadataCache: {
                getCache: () => ({
                    frontmatter: { title: 'Note' },
                    embeds: [{ link: 'image.png' }]
                }),
                getFirstLinkpathDest: () => ({ path: 'assets/image.png' })
            },
            currentFile: {
                path: 'folder/note.md',
                name: 'note.md',
                basename: 'note'
            },
            outputPath: '/exports/note.html',
            pluginDir: '/vault/.obsidian/plugins/pandoc-extended-markdown'
        });

        expect(variables).toMatchObject({
            vaultDir: '/vault',
            pluginDir: '/vault/.obsidian/plugins/pandoc-extended-markdown',
            luaFilterDir: '/vault/.obsidian/plugins/pandoc-extended-markdown/lua_filter',
            currentPath: '/vault/folder/note.md',
            currentDir: '/vault/folder',
            currentFileName: 'note',
            currentFileFullName: 'note.md',
            outputPath: '/exports/note.html',
            outputDir: '/exports',
            outputFileName: 'note',
            outputFileFullName: 'note.html',
            attachmentFolderPath: '/vault/assets',
            embedDirs: '/vault/assets',
            fromFormat: 'markdown+wikilinks_title_after_pipe',
            metadata: { title: 'Note' }
        });
    });

    it('uses simple placeholders and preserves unknown variables', () => {
        expect(renderExportTemplate('${outputPath} ${missing}', {
            outputPath: '/tmp/out.pdf'
        })).toBe('/tmp/out.pdf ${missing}');
    });

    it('renders Windows-style environment paths literally', () => {
        expect(renderExportTemplate('${HOME}', {
            HOME: 'C:\\Users\\Admin'
        })).toBe('C:\\Users\\Admin');
    });

    it('does not evaluate JavaScript expression templates', () => {
        const template = 'pandoc ${ options.textemplate ? `--template="${options.textemplate}"` : `` }';

        expect(renderExportTemplate(template, {
            options: { textemplate: 'dissertation.tex' }
        })).toBe(template);
    });

    it('resolves relative attachment folders from the current file directory', () => {
        const variables = buildExportVariables({
            vault: {
                adapter: {
                    getBasePath: () => '/vault',
                    getFullPath: path => `/vault/${path}`
                },
                config: {
                    attachmentFolderPath: './attachments'
                }
            },
            currentFile: {
                path: 'folder/note.md',
                name: 'note.md',
                basename: 'note'
            },
            outputPath: '/exports/note.html',
            pluginDir: '/plugin'
        });

        expect(variables.attachmentFolderPath).toBe('/vault/folder/attachments');
    });

    it.each([
        ['.', '/vault/folder'],
        ['./', '/vault/folder'],
        ['./sub/files', '/vault/folder/sub/files'],
        // A dot only begins the name of this folder of the vault.
        ['.attachments', '/vault/.attachments'],
        ['..files', '/vault/..files']
    ])('finds the attachment folder %s as Obsidian does', (attachmentFolderPath, expected) => {
        const variables = buildExportVariables({
            vault: { adapter: { getBasePath: () => '/vault' }, config: { attachmentFolderPath } },
            currentFile: { path: 'folder/note.md', name: 'note.md', basename: 'note' },
            outputPath: '/exports/note.html',
            pluginDir: '/plugin'
        });

        expect(variables.attachmentFolderPath).toBe(expected);
    });

    it('reads the paths of a file from Obsidian', () => {
        expect(buildFileVariables(createHost(), {
            path: 'folder/note.md',
            name: 'note.md',
            basename: 'note'
        }, '/exports/note.html', ':')).toMatchObject({
            vaultDir: '/vault',
            currentPath: '/vault/folder/note.md',
            pluginDir: '/vault/.obsidian/plugins/pandoc-extended-markdown',
            luaFilterDir: '/vault/.obsidian/plugins/pandoc-extended-markdown/lua_filter',
            attachmentFolderPath: '/vault/assets',
            embedDirs: '/vault/assets',
            metadata: { title: 'Note' }
        });
    });

    it('takes the plugin folder from the manifest if it has one', () => {
        const host = createHost();
        host.manifest.dir = '.config/plugins/pem';

        expect(buildFileVariables(host, { path: 'note.md', name: 'note.md', basename: 'note' }, '/exports/note.html', ':').pluginDir)
            .toBe('/vault/.config/plugins/pem');
    });

    it('opens the export dialog with the default output folder', () => {
        const settings = normalizePandocExportSettings({ defaultOutputFolderMode: 'current' });

        expect(getDefaultOutputFolder(createHost().app, settings, 'folder/note.md')).toBe('/vault/folder');
    });

    it('builds example variables from the active file and output settings', () => {
        expect(buildExampleVariables(createExampleRequest())).toMatchObject({
            currentPath: '/vault/folder/note.md',
            currentDir: '/vault/folder',
            outputPath: '/vault/exports/note.html',
            outputDir: '/vault/exports',
            attachmentFolderPath: '/vault/assets'
        });
    });

    it('builds example variables without an active file', () => {
        const request = createExampleRequest();
        request.app.workspace.getActiveFile = () => null;

        expect(buildExampleVariables(request)).toMatchObject({
            currentPath: '/vault/Untitled.md',
            currentFileName: 'Untitled',
            outputPath: '/vault/exports/Untitled.html'
        });
    });

    it('shows an output name which does not replace the note', () => {
        const request = createExampleRequest();
        request.settings.defaultOutputFolderMode = 'current';
        request.profile = { ...request.profile, to: 'markdown', extension: '.md' };

        expect(buildExampleVariables(request).outputPath).toBe('/vault/folder/note (export).md');
    });

    it('shows example paths with backslashes on Windows', () => {
        expect(buildExampleVariables({
            ...createExampleRequest(),
            system: createSystem({ platform: () => ({ os: 'windows' }) })
        })).toMatchObject({
            currentPath: '\\vault\\folder\\note.md',
            outputDir: '\\vault\\exports'
        });
    });
});

function createHost() {
    return {
        app: {
            vault: {
                adapter: {
                    getBasePath: () => '/vault',
                    getFullPath: (path: string) => `/vault/${path}`
                },
                config: { attachmentFolderPath: 'assets' },
                configDir: '.obsidian'
            },
            metadataCache: {
                getCache: () => ({
                    frontmatter: { title: 'Note' },
                    embeds: [{ link: 'image.png' }]
                }),
                getFirstLinkpathDest: () => ({ path: 'assets/image.png' })
            },
            workspace: {
                getActiveFile: (): unknown => ({
                    path: 'folder/note.md',
                    name: 'note.md',
                    basename: 'note'
                })
            }
        },
        manifest: { id: 'pandoc-extended-markdown' }
    } as any;
}

function createExampleRequest() {
    return {
        ...createHost(),
        settings: normalizePandocExportSettings({
            defaultOutputFolderMode: 'custom',
            customOutputFolder: 'exports'
        }),
        profile: { id: 'html', name: 'HTML', type: 'pandoc' as const, to: 'html', extension: '.html' },
        system: createSystem()
    };
}
