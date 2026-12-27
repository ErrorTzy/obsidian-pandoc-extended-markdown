import { load } from 'js-yaml';

import { CitationLibrary } from '../../../../src/pandoc/core/citations/citationLibrary';
import { planCitations } from '../../../../src/pandoc/core/citations/citationPlan';
import { SourceSuggestions } from '../../../../src/pandoc/core/citations/sourceSuggestion';
import { createSystem } from '../guiFixture';
import type { CitationPlanContext, CitationSettings } from '../../../../src/pandoc/core/citations/citationPlan';
import type { ExportVariables, PandocExportProfile } from '../../../../src/pandoc/core/export/types';
import type { PandocSystemPort } from '../../../../src/pandoc/core/ports';

export const STYLE = '<style xmlns="http://purl.org/net/xbiblio/csl"><info><title>Institute</title></info><citation/></style>';
export const JOURNAL = STYLE.replace('<citation/>', '')
    .replace('</info>', '<link href="http://www.zotero.org/styles/elsevier-harvard" rel="independent-parent"/></info>');

/** The files of the computer in the tests of citations. */
export const FILES: Record<string, string> = {
    '/vault/References.bib': '@book{rudin, title = {Analysis}}\n@book{chen, title = {一致}}',
    '/vault/Papers/library.bib': '@book{rudin, title = {Analysis}}\n@book{hewitt, title = {Role}}',
    '/vault/data.json': '{"nodes": []}',
    '/home/institute.csl': STYLE,
    '/home/journal.csl': JOURNAL,
    '/home/text.csl': 'text'
};

export function createFileSystem(
    files: Record<string, string> = FILES,
    overrides: Partial<PandocSystemPort> = {}
): PandocSystemPort {
    return createSystem({
        exists: async path => path in files,
        // A file has changed if its text has.
        statFile: async path => path in files ? { size: files[path].length, modified: checksum(files[path]) } : undefined,
        readText: async path => {
            if (!(path in files)) throw new Error(`No file ${path}`);
            return files[path];
        },
        ...overrides
    });
}

export interface PlanOptions {
    profile?: Partial<PandocExportProfile>;
    metadata?: Record<string, unknown>;
    settings?: Partial<CitationSettings>;
    files?: Record<string, string>;
    /** For several plans of one dialog. */
    context?: CitationPlanContext;
}

export const VAULT_SOURCES = ['/vault/data.json', '/vault/References.bib', '/vault/Papers/library.bib'];

export function createContext(
    system: PandocSystemPort = createFileSystem(),
    settings: Partial<CitationSettings> = {},
    listVaultSources = () => VAULT_SOURCES
): CitationPlanContext {
    const library = new CitationLibrary(system, load);
    return {
        settings: { bibliography: '', style: '', styleFiles: [], ...settings },
        library,
        pathDelimiter: ':',
        suggestions: new SourceSuggestions(library, listVaultSources)
    };
}

export function plan(source: string, { context, files, metadata, profile, settings }: PlanOptions = {}) {
    return planCitations({
        profile: { id: 'x', name: 'X', type: 'pandoc', extension: '.docx', to: 'docx', ...profile },
        variables: VARIABLES(metadata),
        source
    }, context ?? createContext(createFileSystem(files), settings));
}

function checksum(text: string): number {
    return Array.from(text).reduce((sum, character, index) => sum + character.charCodeAt(0) * (index + 1), 0);
}

const VARIABLES = (metadata?: Record<string, unknown>) => ({
    vaultDir: '/vault', pluginDir: '/vault/.obsidian/plugins/pem', luaFilterDir: '/vault/.obsidian/plugins/pem/lua_filter',
    currentPath: '/vault/Papers/note.md', currentDir: '/vault/Papers', fromFormat: 'markdown', metadata
}) as unknown as ExportVariables;
