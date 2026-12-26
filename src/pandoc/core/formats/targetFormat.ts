import { parsePandocFormatValue } from '../catalog/formatExtensions';

/** The name of an output format without its extensions. */
export function inferTargetFormat(to: string): string {
    return parsePandocFormatValue(to).baseFormat.toLowerCase();
}
