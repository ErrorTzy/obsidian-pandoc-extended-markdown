import { existsSync, readFileSync, readdirSync } from 'fs';
import { dirname, join, normalize } from 'path';

const ROOT = join(__dirname, '../../..');
const DOCUMENTS = [
    'AGENTS.md', 'README.md', 'tests/README.md', 'docs/README.md',
    ...listFiles('docs').filter(path => path.endsWith('.md'))
];
/** Documents about the code, whose names in code style have to be those of something in it. */
const CODE_DOCUMENTS = ['docs/architecture.md', 'docs/pandoc-architecture.md', 'tests/README.md'];

/** Folders with files of the repository, and not of a build or a test run. */
const files = [
    'src', 'tests/unit', 'tests/integration', 'tests/helpers', 'tests/fixtures', 'tests/e2e/specs', 'lua_filter'
].flatMap(listFiles);
const folders = new Set(files.flatMap(file => file.split('/').map((_, index, parts) =>
    parts.slice(0, index).join('/'))));
const code = [...files.filter(file => /\.(?:ts|lua)$/.test(file)), 'package.json'].map(read).join('\n');
const words = new Set(code.match(/[\w$]+/g));

function listFiles(folder: string): string[] {
    return readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap(entry => {
        const path = `${folder}/${entry.name}`;
        return entry.isDirectory() ? listFiles(path) : [path];
    });
}

function read(path: string): string {
    return readFileSync(join(ROOT, path), 'utf8');
}

function getAnchors(document: string): string[] {
    return Array.from(document.matchAll(/^#+ (.*)$/gm), ([, heading]) =>
        heading.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-'));
}

/** Whether there is a file or folder, whose path can leave out the folders which contain it. */
function exists(path: string): boolean {
    if (existsSync(join(ROOT, path)) || existsSync(join(ROOT, 'tests', path))) {
        return true;
    }
    const pattern = new RegExp(`(?:^|/)${path.replace(/\/$/, '').replace(/[.+()[\]]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
    return [...files, ...Array.from(folders)].some(file => pattern.test(file));
}

/** Get the names in code style which look like a file, a folder, or something in the code. */
function findUnknownNames(document: string): string[] {
    const names = document.replace(/```[^]*?```/g, '').match(/`[^`\n]+`/g) ?? [];
    return names.map(name => name.slice(1, -1)).filter(name => {
        if (/^[\w*-][\w.*-]*(?:\/[\w.*-]+)*\/?$/.test(name) && /\/|\.(?:ts|css|lua|md|sh|json)$/.test(name)) {
            return !exists(name);
        }
        return /^[A-Za-z][\w.]*(?:\(.*\))?$/.test(name) &&
            !name.replace(/\(.*/, '').split('.').every(word => words.has(word)) &&
            !['.ts', '.spec.ts', '.e2e.ts'].some(ending => exists(name + ending));
    });
}

it.each(CODE_DOCUMENTS)('%s only names what the code has', path => {
    expect(findUnknownNames(read(path))).toEqual([]);
});

it.each(DOCUMENTS)('%s only links to what there is', path => {
    const document = read(path).replace(/`[^`\n]+`/g, '');
    const broken = Array.from(document.matchAll(/\]\((?!\w+:)([^)#\s]*)(?:#([^)]+))?\)/g))
        .filter(([, target, anchor]) => {
            const linked = target ? normalize(join(dirname(path), target)) : path;
            return !existsSync(join(ROOT, linked)) ||
                (anchor !== undefined && !getAnchors(read(linked)).includes(anchor));
        });
    expect(broken.map(([link]) => link)).toEqual([]);
});
