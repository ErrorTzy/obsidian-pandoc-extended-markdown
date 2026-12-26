import type { PandocPlatformInfo } from '../ports';

export function dirname(filePath: string): string {
    const normalized = trimTrailingSeparators(filePath);
    const index = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));

    return index > 0 ? normalized.slice(0, index) : '';
}

export function basename(filePath: string): string {
    const normalized = trimTrailingSeparators(filePath);
    const index = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));

    return index >= 0 ? normalized.slice(index + 1) : normalized;
}

export function extname(filePath: string): string {
    const name = basename(filePath);
    const index = name.lastIndexOf('.');

    return index > 0 ? name.slice(index) : '';
}

export function removeExtension(fileName: string): string {
    const extension = extname(fileName);

    return extension ? fileName.slice(0, -extension.length) : fileName;
}

export function joinPath(...parts: string[]): string {
    const filtered = parts.filter(part => part.length > 0);
    if (filtered.length === 0) {
        return '';
    }

    return filtered
        .map((part, index) => index === 0 ? trimRight(part) : trimBoth(part))
        .join('/');
}

export function isAbsolutePath(filePath: string): boolean {
    return /^(?:[\\/]|[A-Za-z]:[\\/])/.test(filePath);
}

/** Resolves a relative path against `baseDir`. */
export function toAbsolutePath(filePath: string, baseDir: string): string {
    return isAbsolutePath(filePath) || !baseDir ? filePath : joinPath(baseDir, filePath);
}

/** Whether two absolute paths are the same by their text. Links need `PandocSystemPort.isSameFile`. */
export function isSamePath(a: string, b: string, { os }: PandocPlatformInfo): boolean {
    return comparablePath(a, os) === comparablePath(b, os);
}

function comparablePath(filePath: string, os: PandocPlatformInfo['os']): string {
    const parts: string[] = [];
    for (const part of (os === 'windows' ? filePath.replace(/\\/g, '/') : filePath).split('/')) {
        if (part === '..') parts.pop();
        else if (part && part !== '.') parts.push(part);
    }
    const path = parts.join('/');

    return os === 'windows' || os === 'mac' ? path.normalize('NFC').toLowerCase() : path;
}

function trimTrailingSeparators(filePath: string): string {
    return filePath.replace(/[\\/]+$/, '');
}

function trimRight(value: string): string {
    return value.replace(/[\\/]+$/, '');
}

function trimBoth(value: string): string {
    return value.replace(/^[\\/]+|[\\/]+$/g, '');
}
