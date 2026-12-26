/**
 * A preview cannot run scripts, and without its script, reveal.js hides all slides. This shows them
 * one below the other, with the theme of the file.
 */
export const SLIDE_LIST_CSS = `
html, body { height: auto !important; overflow: auto !important; }
body { background: var(--r-background, var(--r-background-color, white)); margin: 0; }
.reveal, .reveal .slides {
    height: auto !important; inset: auto !important; margin: 0 !important; overflow: visible !important;
    perspective: none !important; position: static !important; transform: none !important;
    width: auto !important; zoom: 1 !important;
}
.reveal { font-size: 24px !important; }
.reveal .slides section { transform: none !important; opacity: 1 !important; visibility: visible !important; }
.reveal .slides section:not(:has(> section)) {
    border-bottom: 1px solid rgb(128 128 128 / 50%); box-sizing: border-box; display: flex !important;
    flex-direction: column; justify-content: center; min-height: 56.25vw !important;
    padding: 24px !important; position: static !important; width: auto !important;
}
.reveal .slides section:has(> section) { display: block !important; padding: 0 !important; position: static !important; }
.reveal .slides section .fragment { opacity: 1 !important; visibility: visible !important; }
.reveal .slides section > * { flex: none; }
.reveal aside.notes { display: none !important; }
`;

export const SLIDE_LIST_NOTICE = 'All slides, one below the other. A browser shows them one at a time.';
