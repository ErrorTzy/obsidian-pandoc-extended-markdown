// What esbuild.config.mjs checks and changes after it has built `main.js` for a release.
import { parse } from 'acorn';

const PACKAGE_PATH = /^(.*node_modules\/)((?:@[^/]+\/)?[^/]+)\/(.*)$/;
const NOT_ASCII = /[\u0080-\uffff]/g;
const NOT_LATIN_1 = /[\u0100-\uffff]/;
/** How much of the bundle an error shows around a character. */
const CONTEXT = 40;

/**
 * Fails if the bundle has a package twice: from two folders, or as a ready-made build in `dist/` together
 * with its other files. JSZip was there twice in this way, as one library imported it and another required it.
 */
export function checkInputs(metafile) {
    const packages = new Map();
    for (const path of Object.keys(metafile.inputs)) {
        const [, folder, name, file] = PACKAGE_PATH.exec(path.replaceAll('\\', '/')) ?? [];
        if (!name) continue;
        const known = packages.get(name) ?? { folders: new Set(), files: [] };
        known.folders.add(folder);
        known.files.push(file);
        packages.set(name, known);
    }
    for (const [name, { folders, files }] of packages) {
        const hasBuild = files.some(file => file.startsWith('dist/'));
        if (folders.size > 1 || (hasBuild && files.length > 1)) {
            throw new Error(`The bundle has ${name} twice: ${files.join(', ')} in ${[...folders].join(', ')}. ` +
                'Give esbuild an alias, so that all imports of it mean the same file.');
        }
    }
}

/**
 * Writes the characters of regular expressions which are not ASCII as `\uXXXX`, which esbuild does for strings
 * and names only. With one character outside of Latin-1 in `main.js`, V8 keeps all of it with two bytes for
 * each character, at each start of Obsidian. So this fails if one is left, which then is in a comment or in a
 * template with a tag, where an escape would not mean the same.
 */
export function escapeRegExps(code) {
    const parts = [];
    let end = 0;
    parse(code, {
        ecmaVersion: 'latest',
        sourceType: 'script',
        onToken({ type, start, end: tokenEnd }) {
            if (type.label !== 'regexp') return;
            parts.push(code.slice(end, start), escapeRegExp(code.slice(start, tokenEnd)));
            end = tokenEnd;
        },
    });
    const escaped = parts.join('') + code.slice(end);

    const left = NOT_LATIN_1.exec(escaped);
    if (left) {
        throw new Error(`${describe(escaped, left.index)} is neither in a string nor in a regular expression. ` +
            'V8 would keep main.js with two bytes for each character. Write the character in another way in the source.');
    }
    return escaped;
}

function escapeRegExp(literal) {
    return literal.replace(NOT_ASCII, (character, index) => {
        const backslashes = /\\*$/.exec(literal.slice(0, index))[0].length;
        if (backslashes % 2) {
            throw new Error(`${describe(literal, index)} has a backslash before it in a regular expression, ` +
                'so the build cannot write it as an escape. Remove the backslash in the source.');
        }
        return `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`;
    });
}

function describe(text, index) {
    const code = text.codePointAt(index).toString(16).toUpperCase().padStart(4, '0');
    return `The character U+${code} in "${text.slice(Math.max(0, index - CONTEXT), index + CONTEXT)}"`;
}
