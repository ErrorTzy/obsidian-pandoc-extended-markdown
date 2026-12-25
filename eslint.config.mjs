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

export default defineConfig([
    {
        ignores: [
            'main.js',
            'jest.config.js',
            'esbuild.config.mjs',
            'wdio.conf.mts',
            'tests/**',
            'lua_filter/**/*.spec.ts',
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
        },
    },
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
