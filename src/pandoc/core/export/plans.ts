import { applyCitationPlan, withCitedText } from '../citations/citationPlan';
import { applyFormatPlan } from '../formats/formatPlan';
import { applyPdfPlan } from '../pdf/pdfPlan';
import type { CitationPlan } from '../citations/citationPlan';
import type { FormatPlan } from '../formats/formatPlan';
import type { ExportPlans } from '../options/plannedValues';
import type { PdfPlan } from '../pdf/pdfPlan';
import type { PandocExportProfile } from './types';

/** What decides about a part of an export. `Request` says what is exported, and `source` is the text of the note. */
export interface ExportPlanners<Request> {
    planCitations?: (request: Request, source?: string) => Promise<CitationPlan | undefined>;
    planPdf?: (request: Request, source?: string) => Promise<PdfPlan | undefined>;
    planFormat?: (request: Request, source?: string) => Promise<FormatPlan | undefined>;
}

/**
 * Makes the plans of an export. The dialog, the export, and the question for a font all ask here, so
 * that they decide the same. `source` is the text of the note, if it could be read.
 */
export async function planExport<Request>(
    planners: ExportPlanners<Request>,
    request: Request,
    source?: string
): Promise<ExportPlans> {
    const citations = planners.planCitations && await planners.planCitations(request, source);
    // The fonts must also have the characters of the references.
    const pdf = await planners.planPdf?.(request, withCitedText(source, citations));
    const format = await planners.planFormat?.(request, source);
    return { citations, format, pdf };
}

/**
 * Adds what the plans have decided to a profile, which itself does not change: the format first, the
 * citations after all filters, then the engine and the fonts.
 */
export function applyPlans(profile: PandocExportProfile, { citations, format, pdf }: ExportPlans): PandocExportProfile {
    return applyPdfPlan(applyCitationPlan(applyFormatPlan(profile, format), citations), pdf);
}
