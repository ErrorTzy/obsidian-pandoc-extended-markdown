import { CitationStyleModal } from './modals/CitationStyleModal';
import type { CitationAction, CitationChange, CitationPlan } from '../../core';
import type { PandocExportPlugin } from './exportPlugin';
import type { CitationFiles } from './workspace/citationFiles';

/**
 * Asks the user what an action needs, and returns what then changes in the preset for the export. It
 * has no values if only the settings had to change, and it is nothing if the user cancels.
 */
export async function solveCitations(
    plugin: PandocExportPlugin,
    files: CitationFiles,
    action: CitationAction,
    plan: CitationPlan
): Promise<CitationChange | undefined> {
    const { defaultSource, defaultStyle, sources, style } = plan;
    switch (action) {
        case 'choose-style': {
            const chosen = await new CitationStyleModal(plugin.app, files, plan).ask();
            return chosen === undefined ? undefined : { style: chosen };
        }
        case 'find-style': {
            const found = await files.addStyle(style.value);
            if (found === undefined) return undefined;
            return style.origin === 'settings' ? {} : { style: found };
        }
        case 'find-source': {
            const found = await files.chooseSource();
            if (found === undefined) return undefined;
            if (!sources.some(({ origin }) => origin === 'settings')) return { source: found };
            await files.change({ bibliography: found });
            return {};
        }
        case 'use-default-style': return { style: defaultStyle };
        case 'use-default-source': return { source: defaultSource };
        case 'keep-citations': return { isOn: false };
    }
}
