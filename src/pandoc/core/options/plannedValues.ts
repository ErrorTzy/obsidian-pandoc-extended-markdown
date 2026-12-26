import { toLatexEngine } from '../pdf/pdfOptions';
import { basename } from '../utils/pathUtils';
import type { CitationPlan } from '../citations/citationPlan';
import type { FormatPlan } from '../formats/formatPlan';
import type { PdfPlan } from '../pdf/pdfPlan';
import type { OptionEntry } from './optionEntries';

export interface ExportPlans {
    citations?: CitationPlan;
    format?: FormatPlan;
    pdf?: PdfPlan;
}

/** Names what the plugin or the note uses for an option which the preset does not set, if there is something. */
export function findPlannedValue(entry: OptionEntry, { citations, pdf }: ExportPlans): string | undefined {
    if (entry.variable) return pdf && findVariable(pdf.args, entry.variable);
    if (entry.option === '--pdf-engine') return pdf && describeEngine(pdf);
    if (!citations?.isOn) return undefined;
    if (entry.option === '--citeproc') return citations.isAutomatic ? 'On' : undefined;
    if (entry.option === '--csl') return citations.style.origin === 'preset' ? undefined : citations.style.name;
    if (entry.option !== '--bibliography') return undefined;
    return citations.sources.filter(({ origin }) => origin !== 'preset').map(({ name }) => name).join(', ') || undefined;
}

function describeEngine({ engineFile, engineSetBy }: PdfPlan): string | undefined {
    if (!engineFile || engineSetBy === 'preset') return undefined;
    return toLatexEngine(engineFile) ?? basename(engineFile);
}

function findVariable(args: string[], name: string): string | undefined {
    const prefix = `${name}=`;
    return args.find((arg, index) => args[index - 1] === '-V' && arg.startsWith(prefix))?.slice(prefix.length);
}
