import { updateFencedDivLabels } from '../../../shared/utils/documentDivs';
import { scheduleFencedDivProcessing } from '../../features/fenced-divs/processor';
import { isInDivPreview, processDivSection } from '../../features/fenced-divs/divPreviews';
import { prepareCapturedListClosingSignatures } from '../../features/fenced-divs/capturedListSignatures';
import { scheduleCoordinatedFencedDivRun } from '../../features/fenced-divs/processingCoordinator';
import { processHydratedFencedDivReferences } from '../../features/fenced-divs/rendering';
import { readSourceDivs } from '../../features/fenced-divs/sourceDivs';
import { showStaticDivs } from '../../features/fenced-divs/staticDivs';
import { isStaticDocument, readShownSource } from '../shownSource';
import { readFullSourceText } from '../sourceText';
import { BlockDomProcessor, ReadingModeContext } from '../types';

export class FencedDivBlockProcessor implements BlockDomProcessor {
    name = 'fenced-div-blocks';
    phase = 'block' as const;
    priority = 60;

    isEnabled(context: ReadingModeContext): boolean {
        return context.config.enableFencedDivs;
    }

    process(context: ReadingModeContext): void {
        if (processDivSection(context)) {
            return;
        }
        if (context.app) {
            scheduleCoordinatedFencedDivRun(context.element, isCurrent => isStaticDocument(context)
                ? processStaticDocument(context, isCurrent)
                : scheduleFencedDivProcessingWithFullSource(context, isCurrent));
            return;
        }

        void scheduleFencedDivProcessing(
            context.element,
            context.sourcePath,
            context.config,
            context.sectionInfo?.text
        );
    }
}

async function processStaticDocument(
    context: ReadingModeContext,
    isCurrent: () => boolean
): Promise<void> {
    const { config, counters, element, sourcePath } = context;
    const shownSource = context.shownSource ?? readShownSource(context);
    await waitForPreviewDomToSettle();
    const text = await shownSource;
    if (text === undefined || !isCurrent()) {
        return;
    }
    showStaticDivs(element, text, config);
    updateFencedDivLabels(counters.fencedDivLabels, readSourceDivs(text, config));
    processHydratedFencedDivReferences(element, sourcePath, config);
}

async function scheduleFencedDivProcessingWithFullSource(
    context: ReadingModeContext,
    isCurrent: () => boolean
): Promise<void> {
    const fullSourcePromise = readFullSourceText(context.sourcePath, context.app);
    await waitForPreviewDomToSettle();
    const fullSourceText = await fullSourcePromise;
    // The text around such an element already has its divs, so that only wrong ones could be found.
    if (!isCurrent() || isInDivPreview(context.element)) {
        return;
    }
    const processingRoot = fullSourceText
        ? context.element.closest<HTMLElement>('.markdown-preview-view') ?? context.element
        : context.element;
    const sourceText = fullSourceText ?? context.sectionInfo?.text;

    const capturedListClosingSignatures = sourceText === undefined
        ? undefined
        : await prepareCapturedListClosingSignatures(processingRoot, sourceText, context, isCurrent);
    if (!isCurrent()) {
        return;
    }

    await scheduleFencedDivProcessing(
        processingRoot,
        context.sourcePath,
        context.config,
        sourceText,
        { capturedListClosingSignatures, isCurrent }
    );
}

function waitForPreviewDomToSettle(): Promise<void> {
    return new Promise(resolve => {
        if (typeof window.requestAnimationFrame !== 'function') {
            window.setTimeout(resolve, 0);
            return;
        }
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
    });
}
