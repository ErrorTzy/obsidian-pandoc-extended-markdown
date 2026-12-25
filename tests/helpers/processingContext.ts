import type { EditorView } from '@codemirror/view';
import type { ProcessingContext } from '../../src/live-preview/pipeline/types';
import type { PandocExtendedMarkdownSettings } from '../../src/shared/types/settingsTypes';

import { PluginStateManager } from '../../src/core/state/pluginStateManager';
import { ProcessingContextFactory } from '../../src/live-preview/pipeline/context/ProcessingContextFactory';
import { normalizeSettings } from '../../src/shared/types/settingsTypes';

/** Read an editor like the pipeline does, for specs of single processors. */
export function createProcessingContext(
    view: EditorView,
    settings: Partial<PandocExtendedMarkdownSettings> = {}
): ProcessingContext {
    return new ProcessingContextFactory(new PluginStateManager()).create(view, normalizeSettings(settings));
}
