// Searches the built `main.js` for what the review of the Obsidian community directory forbids, which reads
// that file too: `npm run review:bundle`, after `npm run build`. The lint sees `src/` only, so a library can
// bring such code unseen. Each place which is there on purpose is in a list below, with the reason.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';

/** How much of the bundle is shown and compared around a place. */
const CONTEXT = 120;

const RULES = [
    // Also as `(0, eval)(code)`, and after `\n` in a text, where no word starts for a regular expression.
    { name: 'eval', pattern: /(?:\b|\\n)eval\s*\(|,\s*eval\s*\)/g },
    { name: 'new Function', pattern: /(?:\b|\\n)new Function\b/g },
    // iOS before 16.4 cannot read them, and fails to load the whole plugin.
    { name: 'lookbehind', pattern: /\(\?<[=!]/g },
    { name: 'script element', pattern: /\bcreateElement(?:NS)?\((?:[^(),]{1,40},)?\s*["'`]script["'`]/g },
    { name: 'style element', pattern: /\bcreateElement(?:NS)?\((?:[^(),]{1,40},)?\s*["'`]style["'`]/g },
    { name: 'HTML from text', pattern: /\.(?:inner|outer)HTML\s*\+?=(?!=)(?!\s*(?:""|''|``))|\binsertAdjacentHTML\b|\bdocument\.write(?:ln)?\b/g },
    { name: 'network', pattern: /\bfetch\(|\bXMLHttpRequest\b|\bWebSocket\b|\bsendBeacon\b|\bEventSource\b|\bimportScripts\b/g },
    { name: 'code from elsewhere', pattern: /\bWebAssembly\b|\bnew (?:Shared)?Worker\b|\bserviceWorker\b/g },
    { name: 'dialog', pattern: /(?:\bwindow\.|[^.\w$])(?:alert|confirm|prompt)\(/g },
];
const REMOTE_ADDRESS = /\bhttps?:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;

/**
 * Files which the bundle has as text (`loader` in esbuild.config.mjs). The plugin writes them to the disk
 * for Pandoc or for a browser, or shows them, and runs none of them itself. They are not reviewed.
 */
const TEXT_FOLDERS = [
    // reveal.js, which web slides load in a browser. The plugin shows them in a frame only.
    'reveal',
    // Citation styles, which are XML.
    'csl',
    // Filters which Pandoc runs.
    'lua_filter',
    // The section of the manual of Pandoc about the options, and the samples of the citation styles.
    'src/pandoc/metadata',
];

/**
 * The places which are there on purpose: `near` is in the bundle within CONTEXT characters of the place,
 * `times` says how many such places there are (1 unless given), and `why` it is no harm.
 */
const ALLOWED = [
    {
        rule: 'new Function',
        near: /setImmediate=function\(\w+\)\{typeof \w+!="function"/,
        why: 'setimmediate inside JSZip: only for a call with a text in place of a function, and JSZip passes functions.',
    },
    {
        rule: 'script element',
        near: /"onreadystatechange"\s*in\b/,
        times: 4,
        why: 'setimmediate and immediate inside JSZip: a timer for Internet Explorer, which other browsers do not reach. ' +
            'The element gets no code and no address.',
    },
    {
        rule: 'network',
        near: /postMessage&&!\w+\.importScripts/,
        why: 'setimmediate inside JSZip asks whether it runs in a worker. It imports nothing.',
    },
    {
        rule: 'style element',
        near: /createStyleElement\(/,
        why: 'docx-preview writes the styles of a DOCX file next to its pages, inside the container of the preview.',
    },
    {
        rule: 'HTML from text',
        near: /innerHTML="&nbsp;"|innerHTML=`&#x\$\{\w+\.char\};`|innerHTML="&emsp;"/,
        times: 3,
        why: 'docx-preview writes one character as an entity: a space, a tab, or a symbol by its number.',
    },
    {
        rule: 'HTML from text',
        near: /"error__header"|"error__dismiss"/,
        times: 2,
        why: 'pptxviewjs builds a message for errors of its own, which the preview never shows: it has no element for it.',
    },
    {
        rule: 'network',
        near: /loadFromUrl\(/,
        why: 'pptxviewjs can load a PPTX file from an address. The preview calls loadFile() with the bytes of the export.',
    },
    {
        rule: 'network',
        near: /Obsidian has no font at/,
        why: 'Reads the math fonts of Obsidian itself, from an address of the app, for an export with formulas.',
    },
];

/** The hosts which the bundle names, and why. An address in a string loads nothing by itself. */
const HOSTS = {
    'cdn.jsdelivr.net': 'The address of MathJax which Pandoc writes into an exported web page (--mathjax). The page loads it.',
    'purl.org': 'The namespace of citation styles, by which a CSL file is known.',
    'www.zotero.org': 'A link of the dialog to the citation styles which one can download.',
    'fonts.google.com': 'Links to fonts which the dialog offers to a user who lacks them.',
    'pandoc.org': 'Links to the manual and the installers of Pandoc.',
    'miktex.org': 'A link to the installer of LaTeX.',
    'www.tug.org': 'A link to the installer of LaTeX.',
    'github.com': 'Links of the settings, and the comments of libraries about their license.',
    'raw.github.com': 'The comment of JSZip about its license.',
    'stuartk.com': 'The comment of JSZip about its license.',
    'stuk.github.io': 'An error message of JSZip.',
    'schemas.openxmlformats.org': 'Namespaces of XML in DOCX and PPTX files.',
    'schemas.microsoft.com': 'Namespaces of XML in DOCX and PPTX files.',
    'www.w3.org': 'Namespaces of XML.',
    'www.youtube.com': 'pptxviewjs makes this address for a film of YouTube in a slide. Pandoc writes no films into PPTX files.',
    'img.youtube.com': 'As above: its picture.',
    'archive.invalid': 'Stands for the folder of an archive when a preview resolves relative addresses. `.invalid` is never a host.',
};

/**
 * The problems of the bundle: what a rule finds and no list allows, and what a list allows and is not there.
 * `lists` replaces the lists of this file.
 */
export function reviewBundle(code, { allowed = ALLOWED, hosts = HOSTS, texts = readTexts() } = {}) {
    const isText = findTexts(code, texts);
    const problems = [];
    const uses = new Map(allowed.map(entry => [entry, 0]));
    for (const { name, pattern } of RULES) {
        for (const { index, 0: found } of code.matchAll(pattern)) {
            if (isText(index)) continue;
            const context = code.slice(Math.max(0, index - CONTEXT), index + found.length + CONTEXT);
            const entry = allowed.find(({ rule, near }) => rule === name && near.test(context));
            if (entry) uses.set(entry, uses.get(entry) + 1);
            else problems.push(`${name}: ${JSON.stringify(context)}`);
        }
    }
    for (const [{ rule, near, times = 1 }, count] of uses) {
        if (count > times) problems.push(`${rule}: ${count} places near ${near}, and the list allows ${times}.`);
        if (count < times) problems.push(`${rule}: ${count} places near ${near}, so ${times} in the list is not needed any more.`);
    }

    return [...problems, ...reviewHosts(code, hosts, isText)];
}

function reviewHosts(code, hosts, isText) {
    const found = new Map();
    for (const { index, 0: address, 1: host } of code.matchAll(REMOTE_ADDRESS)) {
        if (!isText(index)) found.set(host.toLowerCase(), code.slice(Math.max(0, index - CONTEXT), index + address.length + CONTEXT));
    }
    const unknown = [...found].filter(([host]) => !(host in hosts))
        .map(([host, context]) => `remote address: ${host} in ${JSON.stringify(context)}`);
    const unused = Object.keys(hosts).filter(host => !found.has(host))
        .map(host => `remote address: the bundle does not name ${host}, so it is not needed in the list any more.`);

    return [...unknown, ...unused];
}

/** Tells whether a place of the bundle is in the text of one of the files. */
function findTexts(code, texts) {
    const ranges = [];
    parse(code, {
        ecmaVersion: 'latest',
        sourceType: 'script',
        onToken({ type, value, start, end }) {
            if ((type.label === 'string' || type.label === 'template') && texts.has(value)) ranges.push([start, end]);
        },
    });

    return index => ranges.some(([start, end]) => start <= index && index < end);
}

function readTexts(root = fileURLToPath(new URL('..', import.meta.url))) {
    const texts = new Set();
    const visit = folder => {
        for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
            const path = `${folder}/${entry.name}`;
            if (entry.isDirectory()) visit(path);
            else texts.add(readFileSync(join(root, path), 'utf8'));
        }
    };
    TEXT_FOLDERS.forEach(visit);

    return texts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const file = process.argv[2] ?? 'main.js';
    const problems = reviewBundle(readFileSync(file, 'utf8'));
    if (problems.length) {
        console.error(`${file} has ${problems.length} places which the review of the Obsidian community directory may reject.\n` +
            `Remove them, or say in build/reviewBundle.mjs why they are no harm:\n\n${problems.join('\n\n')}`);
        process.exit(1);
    }
    process.stdout.write(`${file} has nothing which build/reviewBundle.mjs does not know.\n`);
}
