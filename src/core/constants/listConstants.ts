export const LIST_MARKERS = {
    EXAMPLE_END: ')',
    EXAMPLE_FULL: '(@)',
    CUSTOM_LABEL_FULL: '{::}',
    UNORDERED_DASH: '-',
    UNORDERED_STAR: '*',
    UNORDERED_PLUS: '+',
} as const;

export const INDENTATION = {
    TAB_SIZE: 4,
    SINGLE_SPACE: 1,
    DOUBLE_SPACE: 2,
    TAB: '\t',
    FOUR_SPACES: '    ',
    CONTINUATION_MIN_VISUAL: 3,
} as const;
