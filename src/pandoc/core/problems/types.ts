/** What the user can do about a problem. Each one is a button. */
export type PandocProblemAction =
    | 'get-pandoc'
    | 'get-latex'
    | 'check-again'
    | 'locate-pandoc'
    | 'choose-font'
    | 'use-automatic'
    | 'use-lualatex'
    | 'use-xelatex'
    | 'use-pdflatex'
    | CitationAction
    | 'copy-details';

/** Actions which change where the references come from, or their style. */
export const CITATION_ACTIONS = [
    'choose-style', 'find-style', 'use-default-style', 'find-source', 'use-default-source', 'keep-citations'
] as const;

export type CitationAction = typeof CITATION_ACTIONS[number];

export function isCitationAction(action: PandocProblemAction): action is CitationAction {
    return (CITATION_ACTIONS as readonly string[]).includes(action);
}

export type PandocProblemId =
    | 'pandoc-missing'
    | 'pandoc-old'
    | 'latex-missing'
    | 'latex-failed'
    | 'engine-missing'
    | 'engine-incompatible'
    | 'package-missing'
    | 'font-missing'
    | 'font-not-found'
    | 'characters-missing'
    | 'engine-chosen'
    | 'file-missing'
    | 'style-missing'
    | 'style-invalid'
    | 'source-missing'
    | 'source-invalid'
    | 'sources-unknown'
    | 'file-locked'
    | 'properties-invalid'
    | 'unknown';

/** Why an export or a preview has not worked, or not completely, in words for people who do not know Pandoc. */
export interface PandocProblem {
    id: PandocProblemId;
    title: string;
    explanation: string;
    /** The first one is what we recommend. */
    actions: PandocProblemAction[];
    /** The page of `get-pandoc` or `get-latex`. */
    url?: string;
    /** Installs what is missing, for people who know the command line. */
    installCommand?: string;
    /** Pages which help, such as those of free fonts. */
    links?: Array<{ text: string; url: string }>;
    /** A less important remark. */
    hint?: string;
    /** What the programs have written. */
    details?: string;
}

/** Labels of buttons, which are shorter than what they do. */
export function problemActionLabel({ id }: PandocProblem, action: PandocProblemAction): string {
    switch (action) {
        case 'get-pandoc': return id === 'pandoc-old' ? 'Get the newest Pandoc' : 'Get Pandoc';
        case 'get-latex': return 'Get LaTeX';
        case 'check-again': return id.endsWith('-missing') ? 'Check again' : 'Try again';
        case 'locate-pandoc': return 'Locate it…';
        case 'choose-font': return 'Choose a font';
        case 'use-automatic': return 'Use automatic';
        case 'use-lualatex': return 'Use LuaLaTeX';
        case 'use-xelatex': return 'Use XeLaTeX';
        case 'use-pdflatex': return 'Use pdfLaTeX';
        case 'choose-style': return 'Choose another style';
        case 'find-style': return 'Find the file…';
        case 'use-default-style':
        case 'use-default-source': return 'Use the default';
        case 'find-source': return id === 'source-missing' ? 'Find the file…' : 'Choose another file…';
        case 'keep-citations': return 'Leave citations as written';
        case 'copy-details': return 'Copy details';
    }
}

/** The engine for PDF files which an action puts into the preset. With nothing, the plugin chooses it. */
export const ENGINE_ACTIONS = {
    'use-automatic': undefined,
    'use-lualatex': 'lualatex',
    'use-xelatex': 'xelatex',
    'use-pdflatex': 'pdflatex'
} as const satisfies Partial<Record<PandocProblemAction, string | undefined>>;

export function isEngineAction(action: PandocProblemAction): action is keyof typeof ENGINE_ACTIONS {
    return action in ENGINE_ACTIONS;
}
