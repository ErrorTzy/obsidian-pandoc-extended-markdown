/** What the user can do about a problem. Each one is a button. */
export type PandocProblemAction =
    | 'get-pandoc'
    | 'get-latex'
    | 'check-again'
    | 'locate-pandoc'
    | 'choose-font'
    | 'use-automatic'
    | 'copy-details';

export type PandocProblemId =
    | 'pandoc-missing'
    | 'pandoc-old'
    | 'latex-missing'
    | 'latex-failed'
    | 'engine-missing'
    | 'package-missing'
    | 'font-missing'
    | 'font-not-found'
    | 'characters-missing'
    | 'file-missing'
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
        case 'copy-details': return 'Copy details';
    }
}
