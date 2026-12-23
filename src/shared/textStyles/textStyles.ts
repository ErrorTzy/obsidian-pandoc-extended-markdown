/** The text styles which Pandoc creates from the attributes of a span. */
import type { PandocTableAttributes } from '../tables/types';
import type { PandocExtendedMarkdownSettings, SyntaxFeatureSettingKey } from '../types/settingsTypes';

import { CSS_CLASSES } from '../../core/constants';

import { isSyntaxFeatureEnabled } from '../types/settingsTypes';

export type TextStyle = 'underline' | 'smallcaps';

interface TextStyleDefinition {
    setting: SyntaxFeatureSettingKey;
    /** The element which Pandoc's HTML writer uses. */
    tag: 'u' | 'span';
    cssClass: string;
    /** Set on the editor, so that styles can apply to HTML spans. */
    enabledClass: string;
}

export const TEXT_STYLE_DEFINITIONS: Readonly<Record<TextStyle, TextStyleDefinition>> = {
    underline: {
        setting: 'enableUnderline',
        tag: 'u',
        cssClass: CSS_CLASSES.UNDERLINE,
        enabledClass: CSS_CLASSES.UNDERLINE_ENABLED
    },
    smallcaps: {
        setting: 'enableSmallCaps',
        tag: 'span',
        cssClass: CSS_CLASSES.SMALL_CAPS,
        enabledClass: CSS_CLASSES.SMALL_CAPS_ENABLED
    }
};

export const TEXT_STYLES = Object.keys(TEXT_STYLE_DEFINITIONS) as readonly TextStyle[];

const STYLES_BY_CLASS: ReadonlyMap<string, TextStyle> = new Map([
    ['underline', 'underline'],
    ['ul', 'underline'],
    ['smallcaps', 'smallcaps']
]);
const STYLED_ATTRIBUTE = /\b(?:underline|ul|smallcaps|style)\b/;

/** Cheaply rule out text without any styled span. */
export function mayContainStyledText(text: string): boolean {
    return text.includes(']{') && STYLED_ATTRIBUTE.test(text);
}

export function getEnabledTextStyles(settings: PandocExtendedMarkdownSettings): TextStyle[] {
    return TEXT_STYLES.filter(style =>
        isSyntaxFeatureEnabled(settings, TEXT_STYLE_DEFINITIONS[style].setting));
}

/** Return the styles of a span from the outermost to the innermost, as Pandoc nests them. */
export function getTextStyles({ classes, keyValues }: PandocTableAttributes): TextStyle[] {
    const styles = classes.flatMap(name => STYLES_BY_CLASS.get(name) ?? []);
    // Pandoc ignores all but the first of several attributes with the same name.
    const css = keyValues.find(([key]) => key === 'style')?.[1] ?? '';
    return isSmallCapsDeclaration(css) ? [...styles, 'smallcaps'] : styles;
}

/** Pandoc keeps a `style` with any other declaration as it is. */
function isSmallCapsDeclaration(css: string): boolean {
    return css.replace(/[ \t;]/g, '').toLowerCase() === 'font-variant:small-caps';
}
