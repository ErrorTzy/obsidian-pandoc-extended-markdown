/**
 * Central constants index file
 * Re-exports constants from split files and defines remaining constants
 */

// Core list-related constants
export { LIST_MARKERS, LIST_TYPES, INDENTATION } from './constants/listConstants';

// CSS and styling constants
export { CSS_CLASSES, COMPOSITE_CSS, DECORATION_STYLES } from './constants/cssConstants';

// Add missing syntax markers
export const SYNTAX_MARKERS = {
    CUSTOM_LABEL_OPEN: '{::',
    CUSTOM_LABEL_CLOSE: '}}',
    CUSTOM_LABEL_BRACKET_CLOSE: '}',
    EXAMPLE_LIST_OPEN: '(@',
    EXAMPLE_LIST_CLOSE: ')',
    ELLIPSIS: '…',
    DEFINITION_LIST_COLON: 'DL:',
} as const;

// Messages and user-facing strings
export const MESSAGES = {
    // Success messages
    FORMAT_SUCCESS: 'Document formatted to pandoc standard',
    FORMAT_ALREADY_COMPLIANT: 'Document already follows pandoc standard',
    PANDOC_COMPLIANT: 'Document follows pandoc formatting standards',
    TOGGLE_BOLD_SUCCESS: 'Definition terms bold style toggled',
    TOGGLE_UNDERLINE_SUCCESS: 'Definition terms underline style toggled',
    LABEL_COPIED: 'Label copied to clipboard',

    // Error messages
    NO_DEFINITION_TERMS: 'No definition terms found to toggle',

    // View messages
    NO_ACTIVE_FILE: 'No active file',
    NO_CUSTOM_LABELS: 'No custom labels found',
    NO_EXAMPLE_LISTS: 'No example lists found',
    NO_DEFINITION_LISTS: 'No definition lists found',
    NO_FENCED_DIVS: 'No fenced divs found',
    NO_FOOTNOTES: 'No footnotes found',
    FOOTNOTE_REFERENCE_NOT_FOUND: 'No matching footnote reference found',
    LIST_PANEL_DISABLED: 'List panel is disabled in settings',
    TABLE_TEXT_REFUSED: 'This text does not fit into the table cell. Edit the table source instead.',
    TABLE_COMMAND_UNSUPPORTED: 'This table can only be changed this way in its source. Use "Edit table source".',
    CUSTOM_LABELS_VIEW_TITLE: 'Custom Labels',
    EXAMPLE_LISTS_VIEW_TITLE: 'Example Lists',
    DEFINITION_LISTS_VIEW_TITLE: 'Definition Lists',
    FENCED_DIVS_VIEW_TITLE: 'Fenced Divs',
    FOOTNOTE_VIEW_TITLE: 'Footnotes',

    // Formatting issue messages
    FORMATTING_ISSUES: (count: number) => `Found ${count} formatting issues`,
} as const;

// Command identifiers
export const COMMANDS = {
    CHECK_PANDOC: 'check-pandoc-formatting',
    FORMAT_PANDOC: 'format-to-pandoc-standard',
    TOGGLE_DEFINITION_BOLD: 'toggle-definition-bold-style',
    TOGGLE_DEFINITION_UNDERLINE: 'toggle-definition-underline-style',
    OPEN_LIST_PANEL: 'open-list-panel',
    EDIT_TABLE_SOURCE: 'edit-table-source',
    PANDOC_EXPORT: 'pandoc-export',
    PANDOC_EXPORT_PREVIOUS: 'pandoc-export-previous',
} as const;

// Settings keys
export const SETTINGS = {
    PANDOC_LIST_SPACING: 'enableListsWithoutPrecedingBlankline',
    READABLE_FENCED_DIV_SYNTAX: 'enableReadableFencedDivSyntax',
    AUTO_RENUMBER: 'autoRenumberLists',
    HASH_AUTO_NUMBER: 'enableHashAutoNumber',
    FANCY_LISTS: 'enableFancyLists',
    EXAMPLE_LISTS: 'enableExampleLists',
    DEFINITION_LISTS: 'enableDefinitionLists',
    FENCED_DIVS: 'enableFencedDivs',
    FENCED_DIV_EXTRAS: 'enableFencedDivExtras',
    SUPERSCRIPT: 'enableSuperscript',
    SUBSCRIPT: 'enableSubscript',
    UNDERLINE: 'enableUnderline',
    SMALL_CAPS: 'enableSmallCaps',
    SMART_DASHES: 'enableSmartDashes',
    PIPE_TABLES: 'enablePipeTables',
    SIMPLE_TABLES: 'enableSimpleTables',
    MULTILINE_TABLES: 'enableMultilineTables',
    GRID_TABLES: 'enableGridTables',
    TABLE_CAPTIONS: 'enableTableCaptions',
    TABLE_ATTRIBUTES: 'enableTableAttributes',
    CUSTOM_LABEL: 'enableCustomLabelLists',
    UNORDERED_LIST_MARKER_ORDER: 'unorderedListMarkerOrder',
    ORDERED_LIST_MARKER_CYCLING: 'enableOrderedListMarkerCycling',
    ORDERED_LIST_MARKER_ORDER: 'orderedListMarkerOrder',
    LIST_PANEL: 'enableListPanel',
    PANEL_ORDER: 'panelOrder',
} as const;

// Settings UI text
export const SETTINGS_UI = {
    SYNTAX_FEATURES: {
        NAME: 'Syntax features',
        DESCRIPTION: 'Choose which Pandoc syntaxes the plugin should recognize and render.'
    },
    LIST_AUTOCOMPLETION: {
        NAME: 'List auto-completion',
        DESCRIPTION: 'Configure automatic list editing behavior.'
    },
    PANEL_FEATURES: {
        NAME: 'Panel features',
        DESCRIPTION: 'Configure sidebar panel visibility and ordering.'
    },
    PANDOC_LIST_SPACING: {
        NAME: 'Pandoc list lenient spacing',
        DESCRIPTION: 'Match Pandoc\'s lists_without_preceding_blankline extension. When enabled, a list may interrupt paragraph text without a preceding blank line, including inside containers such as block quotes and footnotes.'
    },
    READABLE_FENCED_DIV_SYNTAX: {
        NAME: 'Readable fenced div shorthand',
        DESCRIPTION: 'Recognize plugin-specific fenced div shorthand such as readable titles outside braced attributes. Native Pandoc fenced div attributes remain controlled by the Fenced divs setting.'
    },
    AUTO_RENUMBER: {
        NAME: 'Auto-renumber lists',
        DESCRIPTION: 'Automatically renumber all list items when inserting a new item. This ensures proper sequential ordering of fancy lists (A, B, C... or i, ii, iii...) when you add items in the middle of a list.'
    },
    HASH_AUTO_NUMBER: {
        NAME: 'Hash auto-number lists',
        DESCRIPTION: 'Enable `#.` auto-numbering lists in live preview, reading mode, and list continuation logic.'
    },
    FANCY_LISTS: {
        NAME: 'Fancy lists',
        DESCRIPTION: 'Enable alphabetic and Roman numeral list markers such as `A.` and `iv.`.'
    },
    EXAMPLE_LISTS: {
        NAME: 'Example lists',
        DESCRIPTION: 'Enable Pandoc example lists using `(@label)` markers and example reference rendering.'
    },
    DEFINITION_LISTS: {
        NAME: 'Definition lists',
        DESCRIPTION: 'Enable Pandoc definition lists with term lines followed by `:` or `~` definitions.'
    },
    FENCED_DIVS: {
        NAME: 'Fenced divs',
        DESCRIPTION: 'Enable Pandoc fenced div blocks such as `::: {.theorem #thm:label}` in Live Preview and Reading mode.'
    },
    NON_NATIVE_SYNTAX: {
        NAME: 'Non-native Pandoc syntax',
        DESCRIPTION: 'Configure plugin extensions that require bundled filters or generated preview behavior.'
    },
    FENCED_DIV_EXTRAS: {
        NAME: 'Fenced div titles and references',
        DESCRIPTION: 'Generate fenced div titles, numbering, and `@id` reference rendering for fenced div blocks.'
    },
    SUPERSCRIPT: {
        NAME: 'Superscript',
        DESCRIPTION: 'Render inline superscript syntax like `2^10^`.'
    },
    SUBSCRIPT: {
        NAME: 'Subscript',
        DESCRIPTION: 'Render inline subscript syntax like `H~2~O`.'
    },
    UNDERLINE: {
        NAME: 'Underline',
        DESCRIPTION: 'Render text with the `underline` or `ul` class, like `[text]{.underline}`, as underlined in Live Preview and Reading mode.'
    },
    SMALL_CAPS: {
        NAME: 'Small caps',
        DESCRIPTION: 'Render text with the `smallcaps` class, like `[text]{.smallcaps}`, in small caps in Live Preview and Reading mode.'
    },
    SMART_DASHES: {
        NAME: 'Smart dashes',
        DESCRIPTION: 'Render Pandoc smart dash syntax: `--` as en dash and `---` as em dash.'
    },
    PIPE_TABLES: {
        NAME: 'Pipe tables',
        DESCRIPTION: 'Render `pipe_tables` as Pandoc does, including relative column widths and captions. In Live Preview, pipe tables that Obsidian already renders the same way keep its table editor.'
    },
    SIMPLE_TABLES: {
        NAME: 'Simple tables',
        DESCRIPTION: 'Render `simple_tables`: one line per row, with columns marked by a line of dashes.'
    },
    MULTILINE_TABLES: {
        NAME: 'Multiline tables',
        DESCRIPTION: 'Render `multiline_tables`: dashed tables whose rows span several lines and are separated by blank lines.'
    },
    GRID_TABLES: {
        NAME: 'Grid tables',
        DESCRIPTION: 'Render `grid_tables`: boxed tables with block content, column and row spans, and table feet.'
    },
    TABLE_CAPTIONS: {
        NAME: 'Table captions',
        DESCRIPTION: 'Render `table_captions`: a `: Caption` or `Table: Caption` paragraph before or after a table.'
    },
    TABLE_ATTRIBUTES: {
        NAME: 'Table attributes',
        DESCRIPTION: 'Apply `table_attributes` such as `{#tbl:id .class key="value"}` at the end of a caption.'
    },
    CUSTOM_LABEL: {
        NAME: 'Custom label lists',
        DESCRIPTION: 'Enable `{::LABEL}` custom label lists and references. Use together with `CustomLabelList.lua` for Pandoc output.'
    },
    UNORDERED_LIST_MARKER_CYCLING: {
        NAME: 'Cycle unordered list markers',
        DESCRIPTION: 'When indenting or outdenting unordered list items, choose `-`, `+`, or `*` from the final nesting depth.'
    },
    UNORDERED_LIST_MARKER_STYLES: {
        NAME: 'Distinct unordered list markers',
        DESCRIPTION: 'Render `+` unordered list markers as squares and `*` markers as hollow circles in Live Preview and Reading mode.'
    },
    ORDERED_LIST_MARKER_CYCLING: {
        NAME: 'Cycle ordered list markers',
        DESCRIPTION: 'When indenting or outdenting ordered list items, choose the marker style from the surrounding list context and configured order.'
    },
    LIST_PANEL: {
        NAME: 'List panel',
        DESCRIPTION: 'Enable the list panel view and its ribbon icon in the sidebar.'
    }
} as const;

// UI timing and sizing constants
export const UI_CONSTANTS = {
    NOTICE_DURATION_MS: 10000,
    STATE_TRANSITION_DELAY_MS: 100,
    MODE_REFRESH_DELAY_MS: 20,
    HIGHLIGHT_ANIMATION_DURATION_MS: 2000,
    // Custom Label View
    LABEL_MAX_LENGTH: 6,
    LABEL_TRUNCATION_LENGTH: 5,  // Length before adding ellipsis
    // Definition List View
    TERM_MAX_LENGTH: 100,
    TERM_TRUNCATION_LENGTH: 99,  // Length before adding ellipsis
    DEFINITION_MAX_LENGTH: 300,
    DEFINITION_TRUNCATION_LENGTH: 299,  // Length before adding ellipsis
    // Indentation
    MARKDOWN_INDENT_SIZE: 4,  // Standard markdown indent for continuations
    // Icon dimensions
    PANEL_ICON_SIZE: 20,
    CONTENT_MAX_LENGTH: 51,
    CONTENT_TRUNCATION_LENGTH: 50,  // Length before adding ellipsis
    CONTENT_TRUNCATE_LINES: 3,
    UPDATE_DEBOUNCE_MS: 300,
    SELECTION_CLEAR_DELAY_MS: 300,
    SELECTION_FADE_DELAY_MS: 100,
    HIGHLIGHT_DELAY_MS: 50,
    HIGHLIGHT_DURATION_MS: 2000,
    MAX_HOVER_WIDTH: '400px',
    MAX_HOVER_HEIGHT: '300px',
    HOVER_PADDING: '8px 12px',
    HOVER_Z_INDEX: '1000',
    // Hover positioning
    HOVER_OFFSET_BOTTOM: 5,
    HOVER_OFFSET_TOP: 5,
    HOVER_OFFSET_HORIZONTAL: 10,
    HOVER_CLEANUP_DELAY_MS: 100,
} as const;

// DOM-related attributes
export const DOM_ATTRIBUTES = {
    CONTENT_EDITABLE_FALSE: 'false',
    ELEMENT_DIV: 'div',
    OVERFLOW_AUTO: 'auto',
} as const;

// Math symbol mappings
export const MATH_SYMBOLS = {
    // LaTeX to Unicode mappings for math rendering
    LATEX_TO_UNICODE: {
        '\\therefore': '∴',
        '\\because': '∵',
        '\\alpha': 'α',
        '\\beta': 'β',
        '\\gamma': 'γ',
        '\\delta': 'δ',
        '\\epsilon': 'ε',
        '\\theta': 'θ',
        '\\lambda': 'λ',
        '\\mu': 'μ',
        '\\pi': 'π',
        '\\sigma': 'σ',
        '\\phi': 'φ',
        '\\psi': 'ψ',
        '\\omega': 'ω',
        '\\infty': '∞',
        '\\pm': '±',
        '\\times': '×',
        '\\div': '÷',
        '\\neq': '≠',
        '\\leq': '≤',
        '\\geq': '≥',
        '\\approx': '≈',
        '\\subset': '⊂',
        '\\supset': '⊃',
        '\\cup': '∪',
        '\\cap': '∩',
        '\\in': '∈',
        '\\notin': '∉',
        '\\exists': '∃',
        '\\forall': '∀',
        '\\land': '∧',
        '\\lor': '∨',
        '\\neg': '¬',
        '\\rightarrow': '→',
        '\\leftarrow': '←',
        '\\leftrightarrow': '↔',
        '\\Rightarrow': '⇒',
        '\\Leftarrow': '⇐',
        '\\Leftrightarrow': '⇔'
    } as const
} as const;

// Icon SVGs
export const ICONS = {
    CUSTOM_LABEL_SVG: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <text x="50" y="50"
              text-anchor="middle"
              dominant-baseline="central"
              font-family="monospace"
              font-size="48"
              font-weight="bold"
              fill="currentColor">
            {::}
        </text>
    </svg>`,
    EXAMPLE_LIST_SVG: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <text x="50" y="50"
              text-anchor="middle"
              dominant-baseline="central"
              font-family="monospace"
              font-size="58"
              font-weight="bold"
              fill="currentColor">
            (@)
        </text>
    </svg>`,
    DEFINITION_LIST_SVG: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <g fill="currentColor" font-family="monospace" font-weight="bold">
            <text x="30" y="45" font-size="40" text-anchor="middle">DL</text>
            <text x="70" y="65" font-size="48" text-anchor="middle">:</text>
        </g>
    </svg>`,
    FOOTNOTE_SVG: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <text x="50" y="55"
              text-anchor="middle"
              dominant-baseline="central"
              font-family="monospace"
              font-size="56"
              font-weight="bold"
              fill="currentColor">
            [^]
        </text>
    </svg>`,
    FENCED_DIV_SVG: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <text x="50" y="55"
              text-anchor="middle"
              dominant-baseline="central"
              font-family="monospace"
              font-size="62"
              font-weight="bold"
              fill="currentColor">
            :::
        </text>
    </svg>`,
    LIST_PANEL_SVG: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
        <g fill="currentColor" font-family="monospace" font-weight="bold">
            <!-- 2x2 grid of Pandoc list markers for better visibility -->
            <!-- Top left: Roman numeral -->
            <text x="25" y="35" font-size="48" text-anchor="middle">i.</text>

            <!-- Top right: Letter with parenthesis -->
            <text x="75" y="35" font-size="48" text-anchor="middle">a)</text>

            <!-- Bottom left: Hash number -->
            <text x="25" y="75" font-size="48" text-anchor="middle">#.</text>

            <!-- Bottom right: Definition marker -->
            <text x="75" y="75" font-size="48" text-anchor="middle">~</text>
        </g>
    </svg>`,
    CUSTOM_LABEL_ID: 'custom-label-list',
    LIST_PANEL_ID: 'list-panel-view'
} as const;

// Panel settings configuration
export const PANEL_SETTINGS = {
    AVAILABLE_PANELS: [
        {
            id: 'custom-labels',
            displayName: 'Custom Label List Panel',
            icon: ICONS.CUSTOM_LABEL_SVG
        },
        {
            id: 'example-lists',
            displayName: 'Example List Panel',
            icon: ICONS.EXAMPLE_LIST_SVG
        },
        {
            id: 'definition-lists',
            displayName: 'Definition Lists',
            icon: ICONS.DEFINITION_LIST_SVG
        },
        {
            id: 'fenced-divs',
            displayName: 'Fenced Divs',
            icon: ICONS.FENCED_DIV_SVG
        },
        {
            id: 'footnotes',
            displayName: 'Footnotes',
            icon: ICONS.FOOTNOTE_SVG
        }
    ],
    UI_TEXT: {
        PANEL_ORDER_HEADING: 'Panel Order',
        PANEL_ORDER_DESC: 'Select a panel and use the buttons to change its order in the sidebar',
        UNORDERED_LIST_ORDER_HEADING: 'Unordered list marker order',
        UNORDERED_LIST_ORDER_DESC: 'Select an unordered list marker and use the buttons to change its nesting-depth order',
        ORDERED_LIST_ORDER_HEADING: 'Ordered list marker order',
        ORDERED_LIST_ORDER_DESC: 'Select an ordered list marker style and use the buttons to change its context-cycling order',
        BTN_MOVE_UP: 'Move up',
        BTN_MOVE_DOWN: 'Move down',
        BTN_MOVE_TOP: 'Move to top',
        BTN_MOVE_BOTTOM: 'Move to bottom',
        BTN_RESTORE_DEFAULT: 'Restore to Default'
    }
} as const;

// Error codes
export const ERROR_CODES = {
    PARSE_ERROR: 'PARSE_ERROR',
    RENDER_ERROR: 'RENDER_ERROR',
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    API_ERROR: 'API_ERROR',
    SETTINGS_ERROR: 'SETTINGS_ERROR',
    UNKNOWN_ERROR: 'UNKNOWN_ERROR',
} as const;

// Error messages
export const ERROR_MESSAGES = {
    PLUGIN_PREFIX: 'Pandoc Extended Markdown',
    UNEXPECTED_ERROR: 'An unexpected error occurred',
    PARSE_FAILED: 'failed',
    COPY_FAILED: 'Failed to copy label',
    HIGHLIGHT_ERROR: 'Error highlighting line',
    SCROLL_ERROR: 'Error scrolling to label',
    WIDGET_CREATION_ERROR: 'Failed to create definition widget',
    DECORATION_ERROR: 'Failed to add decoration',
    INVALID_POSITION: 'Invalid decoration position',
    INVALID_MARKER_POSITION: 'Invalid marker positions for definition',
} as const;

// Console log messages
export const LOG_MESSAGES = {
    COPY_FAILED: 'Failed to copy label:',
    LABEL_CLICK_ERROR: 'Error in label click handler:',
    SCROLL_ERROR: 'Error scrolling to label:',
    HIGHLIGHT_ERROR: 'Error highlighting line:',
    WIDGET_CREATION_ERROR: 'Failed to create definition widget:',
    DECORATION_ERROR: 'Failed to add decoration at',
    INVALID_DECORATION_WARN: 'Invalid decoration position:',
    INVALID_MARKER_WARN: 'Invalid marker positions for definition:',
} as const;

// Numeric constants and thresholds
export const NUMERIC_CONSTANTS = {
    // Document validation
    MIN_DOC_POSITION: 0,

    // Position validation
    POSITION_TOLERANCE: 0,

    // Line processing
    LINE_PROCESSING_BATCH_SIZE: 100,

    // Content limits
    MAX_CONTENT_LENGTH: 1000,
    MAX_LABEL_LENGTH: 100,

    // Timer intervals
    DEBOUNCE_INTERVAL_MS: 100,
    SELECTION_TIMEOUT_MS: 50,

    // Character limits
    SINGLE_CHARACTER: 1,
    EMPTY_LENGTH: 0,

    // Array indices
    FIRST_INDEX: 0,
    SECOND_INDEX: 1,
    THIRD_INDEX: 2,

    // List processing
    LIST_NESTING_LEVEL: 1,
    MAX_NESTING_DEPTH: 10,
} as const;

// Text processing constants
export const TEXT_PROCESSING = {
    // Preview truncation
    PREVIEW_TRUNCATE_LENGTH: 30,
    PREVIEW_ELLIPSIS: '...',

    // Tab/space conversion
    TAB_EQUIVALENT_SPACES: 4,

    // Content extraction
    MIN_CONTENT_LENGTH: 1,

    // Text formatting
    LINE_SEPARATOR: '\n',
    SPACE_CHARACTER: ' ',
} as const;

// File and path constants
export const FILE_CONSTANTS = {
    EXTENSION_TS: '.ts',
    EXTENSION_MD: '.md',
    PATH_SEPARATOR: '/',
    EMPTY_STRING: '',
    SPACE: ' ',
    NEWLINE: '\n',
    TAB_CHARACTER: '\t',
} as const;

// Roman numeral conversion mappings
export const ROMAN_NUMERALS = {
    VALUES: {
        'i': 1, 'iv': 4, 'v': 5, 'ix': 9, 'x': 10,
        'xl': 40, 'l': 50, 'xc': 90, 'c': 100,
        'cd': 400, 'd': 500, 'cm': 900, 'm': 1000,
        'I': 1, 'IV': 4, 'V': 5, 'IX': 9, 'X': 10,
        'XL': 40, 'L': 50, 'XC': 90, 'C': 100,
        'CD': 400, 'D': 500, 'CM': 900, 'M': 1000
    },
    TO_ROMAN_UPPER: [
        [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
        [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
        [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']
    ] as [number, string][],
    TO_ROMAN_LOWER: [
        [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'],
        [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'],
        [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']
    ] as [number, string][]
} as const;

// Helper function to create fancy list type class names
export function getFancyListClass(type: string): string {
    return `pem-list-${type}`;
}
