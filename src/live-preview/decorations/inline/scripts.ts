import type { InlineMatcher } from '../types';

import { ListPatterns } from '../../../shared/patterns';
import { findStyledSpans } from '../../../shared/textStyles/inlineSpans';
import { findScriptMatches } from '../../../shared/textStyles/scriptMatches';
import { getEnabledTextStyles } from '../../../shared/textStyles/textStyles';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { ScriptWidget } from '../../widgets/textWidgets';
import { replaceText } from './replaceText';

/** Finds superscripts, as in `x^2^`. */
export const findSuperscripts: InlineMatcher = (text, offset, { settings }) =>
    isSyntaxFeatureEnabled(settings, 'enableSuperscript')
        ? findScripts('sup', ListPatterns.SUPERSCRIPT_INLINE, text, offset, settings)
        : [];

/** Finds subscripts, as in `H~2~O`. */
export const findSubscripts: InlineMatcher = (text, offset, { settings }) =>
    isSyntaxFeatureEnabled(settings, 'enableSubscript')
        ? findScripts('sub', ListPatterns.SUBSCRIPT_INLINE, text, offset, settings)
        : [];

function findScripts(
    tag: 'sup' | 'sub',
    pattern: RegExp,
    text: string,
    offset: number,
    settings: Parameters<typeof getEnabledTextStyles>[0]
): ReturnType<InlineMatcher> {
    const styles = getEnabledTextStyles(settings);
    return findScriptMatches(text, pattern, findStyledSpans(text, styles), true)
        .map(({ from, to, content }) => ({
            from: offset + from,
            to: offset + to,
            decoration: replaceText(new ScriptWidget(tag, content, styles))
        }));
}
