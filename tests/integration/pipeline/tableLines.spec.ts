import { PluginStateManager } from '../../../src/core/state/pluginStateManager';
import { ProcessingPipeline } from '../../../src/live-preview/pipeline/ProcessingPipeline';
import { SubscriptProcessor } from '../../../src/live-preview/pipeline/inline/SubscriptProcessor';
import { FancyListProcessor } from '../../../src/live-preview/pipeline/structural/FancyListProcessor';
import { FencedDivProcessor } from '../../../src/live-preview/pipeline/structural/FencedDivProcessor';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { createRenderedView, listDecorations } from '../../helpers/codemirror';

const DOCUMENT = [
    '::: note',
    'A.  B',
    '--- ---',
    'A.  H~2~O',
    ':::',
    '',
    'A.  item'
].join('\n');

function getDecorations(tableLines?: ReadonlySet<number>): Array<{ line: number; class: string }> {
    const view = createRenderedView(DOCUMENT);
    const pipeline = new ProcessingPipeline(new PluginStateManager());
    pipeline.registerStructuralProcessor(new FancyListProcessor());
    pipeline.registerStructuralProcessor(new FencedDivProcessor());
    pipeline.registerInlineProcessor(new SubscriptProcessor());

    return listDecorations(pipeline.process(view, normalizeSettings({}), tableLines))
        .map(({ from, spec }) => ({
            line: view.state.doc.lineAt(from).number,
            class: spec.class ?? spec.widget?.constructor.name ?? ''
        }));
}

describe('table lines in the processing pipeline', () => {
    const isOnTable = ({ line }: { line: number }): boolean => line >= 2 && line <= 4;
    const isFencedDiv = (decoration: { class: string }): boolean =>
        /fenced-div/i.test(decoration.class);

    it('reads the same lines as other syntax without a table', () => {
        expect(getDecorations().filter(isOnTable).some(found => !isFencedDiv(found))).toBe(true);
    });

    it('only continues the surrounding fenced div across a table', () => {
        const decorations = getDecorations(new Set([2, 3, 4]));
        const onTable = decorations.filter(isOnTable);

        expect(onTable.length).toBeGreaterThan(0);
        expect(onTable.every(isFencedDiv)).toBe(true);
        expect(decorations.some(found => found.line === 7)).toBe(true);
    });
});
