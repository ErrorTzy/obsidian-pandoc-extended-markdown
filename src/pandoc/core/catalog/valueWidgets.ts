import type { OptionSpec, OptionValueAlternative, OptionValueKind } from '../types';

export type PandocValueWidgetType =
    | 'noneWidget'
    | 'selectWidget'
    | 'formatWidget'
    | 'numberWidget'
    | 'outputFileWidget'
    | 'keyWidget'
    | 'keyValueWidget'
    | 'pathWidget'
    | 'textWidget';

export interface PandocValueWidget {
    type: PandocValueWidgetType;
    placeholder: string;
    /** Between the key and the value of a `keyValueWidget`. */
    separator?: string;
}

const KIND_WIDGET_TYPES: Record<OptionValueKind, PandocValueWidgetType> = {
    none: 'noneWidget',
    string: 'textWidget',
    integer: 'numberWidget',
    enum: 'selectWidget',
    format: 'formatWidget',
    file: 'pathWidget',
    directory: 'pathWidget',
    path: 'pathWidget',
    pathList: 'pathWidget',
    keyValue: 'keyWidget'
};

/** Placeholders which need another control than the rest of their kind. */
const PLACEHOLDER_WIDGET_TYPES: Record<string, PandocValueWidgetType> = {
    OFILE: 'outputFileWidget',
    URL: 'textWidget'
};

/** Chooses the control for the value of an option, or for one of the types which it takes. */
export function resolvePandocValueWidget(
    source: OptionSpec | OptionValueAlternative | undefined
): PandocValueWidget {
    if (!source) return { type: 'textWidget', placeholder: 'Value' };

    const placeholder = ('id' in source ? source.id : source.valuePlaceholder) ?? '';
    const separator = placeholder.match(/^[A-Z][A-Za-z0-9_.,-]*([:=])[A-Z][A-Za-z0-9_.,:=-]*$/)?.[1];
    if (separator) return { type: 'keyValueWidget', placeholder, separator };

    const type = PLACEHOLDER_WIDGET_TYPES[placeholder] ?? KIND_WIDGET_TYPES[source.valueKind];
    return {
        type,
        placeholder: type === 'numberWidget' || type === 'textWidget' ? 'Value' : placeholder
    };
}

export function looksLikePathValue(value: string): boolean {
    return /[\\/]/.test(value) || value.includes('.') || value.includes('${');
}

export function looksLikeUrlValue(value: string): boolean {
    return /^[a-z][a-z0-9+.-]*:/i.test(value);
}
