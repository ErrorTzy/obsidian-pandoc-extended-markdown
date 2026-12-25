/** The text styles which Pandoc creates from the attributes of a span. */
import type { PandocTableAttributes } from '../tables/types';
import type { PandocExtendedMarkdownSettings, SettingSwitch } from '../types/settingsTypes';

import { CSS_CLASSES } from '../../core/constants';

import { isSyntaxFeatureEnabled } from '../types/settingsTypes';

export type TextStyle = 'underline' | 'smallcaps';

interface TextStyleDefinition {
    setting: SettingSwitch;
    /** The classes which make a span in the source have this style. */
    sourceClasses: readonly string[];
    /** The element which Pandoc's HTML writer uses. */
    tag: 'u' | 'span';
    cssClass: string;
    /** The class which Pandoc gives the element, if any. */
    pandocClass?: string;
    /** Set on the editor, so that styles can apply to HTML spans. */
    enabledClass: string;
}

export const TEXT_STYLE_DEFINITIONS: Readonly<Record<TextStyle, TextStyleDefinition>> = {
    underline: {
        setting: 'enableUnderline',
        sourceClasses: ['underline', 'ul'],
        tag: 'u',
        cssClass: CSS_CLASSES.UNDERLINE,
        enabledClass: CSS_CLASSES.UNDERLINE_ENABLED
    },
    smallcaps: {
        setting: 'enableSmallCaps',
        sourceClasses: ['smallcaps'],
        tag: 'span',
        cssClass: CSS_CLASSES.SMALL_CAPS,
        pandocClass: 'smallcaps',
        enabledClass: CSS_CLASSES.SMALL_CAPS_ENABLED
    }
};

/** What the attributes of a span make of its text. */
export interface SpanStyle {
    /** From the outermost to the innermost, as Pandoc nests them. */
    styles: readonly TextStyle[];
    /** Any other attributes, which Pandoc sets on an element around the styles. */
    attributes?: PandocTableAttributes;
}

export const TEXT_STYLES = Object.keys(TEXT_STYLE_DEFINITIONS) as readonly TextStyle[];

const STYLES_BY_CLASS: ReadonlyMap<string, TextStyle> = new Map(TEXT_STYLES.flatMap(style =>
    TEXT_STYLE_DEFINITIONS[style].sourceClasses.map((name): [string, TextStyle] => [name, style])));
/** Pandoc also makes small caps of one kind of `style` attribute. */
const STYLED_ATTRIBUTE = new RegExp(`\\b(?:${[...STYLES_BY_CLASS.keys(), 'style'].join('|')})\\b`);

/** Cheaply rule out text without any styled span. */
export function mayContainStyledText(text: string): boolean {
    return text.includes(']{') && STYLED_ATTRIBUTE.test(text);
}

/** Rule out text without any attributes of styled text, wherever they are. */
export function mayContainStyledAttributes(text: string): boolean {
    return text.includes('{') && STYLED_ATTRIBUTE.test(text);
}

export function getEnabledTextStyles(
    settings: Partial<PandocExtendedMarkdownSettings>
): TextStyle[] {
    return TEXT_STYLES.filter(style =>
        isSyntaxFeatureEnabled(settings, TEXT_STYLE_DEFINITIONS[style].setting));
}

/** Read the attributes of a span. Without any of the given styles, it is not styled. */
export function getSpanStyle(
    { id, classes, keyValues }: PandocTableAttributes,
    enabledStyles: readonly TextStyle[]
): SpanStyle | null {
    const styles = classes.flatMap(name => STYLES_BY_CLASS.get(name) ?? []);
    // Pandoc ignores all but the first of several attributes with the same name.
    const css = keyValues.find(([key]) => key === 'style')?.[1] ?? '';
    const hasStyleAttribute = isSmallCapsDeclaration(css);
    const enabled = [...styles, ...hasStyleAttribute ? ['smallcaps' as const] : []]
        .filter(style => enabledStyles.includes(style));
    if (enabled.length === 0) {
        return null;
    }
    const attributes = {
        id,
        classes: classes.filter(name => !STYLES_BY_CLASS.has(name)),
        keyValues: hasStyleAttribute ? keyValues.filter(([key]) => key !== 'style') : keyValues
    };
    const hasAttributes = id !== '' ||
        attributes.classes.length > 0 || attributes.keyValues.length > 0;
    return { styles: enabled, attributes: hasAttributes ? attributes : undefined };
}

/** Pandoc keeps a `style` with any other declaration as it is. */
function isSmallCapsDeclaration(css: string): boolean {
    return css.replace(/[ \t;]/g, '').toLowerCase() === 'font-variant:small-caps';
}
