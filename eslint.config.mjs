import { fileURLToPath } from 'node:url';
import tsparser from '@typescript-eslint/parser';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import obsidianmd from 'eslint-plugin-obsidianmd';

const tsconfigRootDir = fileURLToPath(new URL('.', import.meta.url));
const recommendedConfigs = obsidianmd.configs.recommended.filter((config) => {
    const ruleNames = Object.keys(config.rules ?? {});
    const hasObsidianRules = ruleNames.some((ruleName) => ruleName.startsWith('obsidianmd/'));

    return config.files || !hasObsidianRules;
});

// Layers of src/pandoc: only os/ uses these modules, and only obsidianDependencies.ts imports both os/ and gui/.
const hostModuleMessage = 'Only src/pandoc/os may use Node and Electron.';
const hostModules = ['electron', 'fs', 'path', 'os', 'child_process', 'crypto', 'http', 'https']
    .map(name => ({ name, message: hostModuleMessage }));
const hostModulePaths = { group: ['node:*', 'fs/*'], message: hostModuleMessage };

// Layers of the rest, as in docs/architecture.md. Everything can use shared/, which uses none of the others.
const pluginEntryPattern = {
    regex: '(^|/)core/(main|settings)$',
    message: 'Only the plugin entry knows everything. Pass what is needed, or import its type.',
    allowTypeImports: true
};
function restrictLayer(folder, otherFolders, ...patterns) {
    return {
        files: [`src/${folder}/**/*.ts`],
        rules: {
            '@typescript-eslint/no-restricted-imports': ['error', {
                patterns: [
                    pluginEntryPattern,
                    {
                        group: otherFolders.map(name => `**/${name}/**`),
                        message: `src/${folder} must not depend on this folder. Move what both need to src/shared.`
                    },
                    ...patterns,
                ],
            }],
        },
    };
}

export default defineConfig([
    {
        ignores: [
            '.claude/**',
            'main.js',
            'jest.config.js',
            'esbuild.config.mjs',
            'wdio.conf.mts',
            'tests/**',
            '__mocks__/**',
        ],
    },
    {
        languageOptions: {
            globals: {
                ...globals.browser,
                ...globals.node,
            },
        },
    },
    ...recommendedConfigs,
    {
        files: ['**/*.ts'],
        languageOptions: {
            parser: tsparser,
            parserOptions: {
                project: './tsconfig.json',
                tsconfigRootDir,
            },
        },
        rules: {
            'obsidianmd/prefer-active-doc': 'off',
            // Only recommended by the review of Obsidian. `npm run lint:obsidian:all` lists it.
            'obsidianmd/prefer-create-el': 'off',
        },
    },
    restrictLayer('shared', ['live-preview', 'reading-mode', 'editor-extensions', 'views'], {
        group: ['**/core/state/**', '**/pandoc/gui/**', '**/pandoc/os/**', '**/obsidianDependencies'],
        message: 'src/shared only uses the constants of the plugin and the settings of the export.'
    }),
    restrictLayer('live-preview', ['reading-mode', 'editor-extensions', 'views', 'pandoc']),
    restrictLayer('reading-mode', ['live-preview', 'editor-extensions', 'views', 'pandoc']),
    restrictLayer('editor-extensions', ['live-preview', 'reading-mode', 'views', 'pandoc']),
    restrictLayer('views', ['live-preview', 'reading-mode', 'editor-extensions', 'pandoc']),
    {
        files: ['src/pandoc/core/**/*.ts'],
        rules: {
            'no-restricted-globals': ['error', {
                name: 'process',
                message: 'Pandoc core must receive runtime environment through injected ports.'
            }, {
                name: 'window',
                message: 'Pandoc core must not depend on browser globals.'
            }, {
                name: 'document',
                message: 'Pandoc core must not depend on DOM globals.'
            }],
            'no-restricted-imports': ['error', {
                paths: [
                    { name: 'obsidian', message: 'Pandoc core must not depend on Obsidian.' },
                    ...hostModules,
                ],
                patterns: [
                    hostModulePaths,
                    {
                        group: ['**/gui/**', '**/os/**', '**/obsidianDependencies'],
                        message: 'Pandoc core must not import the outer layers. Add a port in core/ports.ts instead.'
                    },
                ],
            }],
            'no-restricted-syntax': ['error', {
                selector: "MemberExpression[object.name='globalThis'][property.name=/^(process|window|document)$/]",
                message: 'Pandoc core must receive host runtime access through injected ports.'
            }, {
                selector: "TSTypeReference > Identifier[name=/^(Document|HTMLElement|HTMLButtonElement|HTMLDivElement|Node|Window)$/]",
                message: 'Pandoc core must not use DOM types.'
            }],
        },
    },
    {
        files: ['src/pandoc/gui/**/*.ts'],
        rules: {
            'no-restricted-imports': ['error', {
                paths: hostModules,
                patterns: [
                    hostModulePaths,
                    {
                        group: ['**/os/**', '**/obsidianDependencies'],
                        message: 'The Pandoc UI gets these through ObsidianPandocGuiDependencies.'
                    },
                ],
            }],
        },
    },
    {
        files: ['src/pandoc/os/**/*.ts'],
        rules: {
            'no-restricted-imports': ['error', {
                paths: [{ name: 'obsidian', message: 'The system layer must not depend on Obsidian.' }],
                patterns: [{
                    group: ['**/gui/**', '**/obsidianDependencies'],
                    message: 'The system layer must not import the UI.'
                }],
            }],
        },
    },
]);
