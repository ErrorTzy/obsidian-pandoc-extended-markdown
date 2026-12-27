import { Setting } from 'obsidian';

import { renderProblem } from '../modals/problemView';
import { showFailure } from '../notices';
import { getPandocCallOptions } from '../pandocCalls';
import { PandocExportManager } from '../PandocExportManager';
import { checkPandocStatus } from '../../../core';
import type { ProgramStatus } from '../../../core';
import type { ObsidianPandocGuiDependencies } from '../dependencies';
import type { PandocExportPlugin } from '../exportPlugin';

/**
 * Shows which programs were found, and what to do about those which are missing. `onLocated` is
 * called when the user has chosen the file of Pandoc. Returns a function which checks again.
 */
export function renderPandocStatus(
    plugin: PandocExportPlugin,
    parent: HTMLElement,
    dependencies: ObsidianPandocGuiDependencies,
    onLocated: () => void
): () => Promise<void> {
    const container = document.createElement('div');
    parent.appendChild(container);
    let checkCount = 0;

    const check = async (): Promise<void> => {
        checkCount += 1;
        const count = checkCount;
        container.innerHTML = '';
        new Setting(container).setName('Status').setDesc('Looking for programs…');
        const { pandoc, latex } = await checkPandocStatus(dependencies.system, getPandocCallOptions(plugin, dependencies));
        if (count !== checkCount) return;

        container.innerHTML = '';
        renderRow('Pandoc', pandoc);
        renderRow('PDF files', latex);
    };
    const renderRow = (name: string, { problem, text = '' }: ProgramStatus): void => {
        const { infoEl } = new Setting(container).setName(name).setDesc(text);
        if (!problem) return;
        renderProblem(infoEl, problem, action => {
            showFailure(new PandocExportManager(plugin, dependencies).solveProblem(action).then(async isSolved => {
                if (isSolved && action === 'locate-pandoc') onLocated();
                else if (isSolved) await check();
            }), 'The problem could not be solved');
        });
    };

    showFailure(check(), 'The programs could not be checked');
    return check;
}
