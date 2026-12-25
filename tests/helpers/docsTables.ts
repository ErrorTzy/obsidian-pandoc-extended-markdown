import { readFileSync } from 'fs';
import { join } from 'path';

/** Read the rows of the first table below a heading of a document, without the marks of code. */
export function readDocsTable(file: string, heading: string): string[][] {
    const text = readFileSync(join(__dirname, '../../docs', file), 'utf8');
    const [, section] = text.split(new RegExp(`^## ${heading}$`, 'm'));
    const [, rows] = section.match(/^\|(?: --- \|)+\n((?:\|.*\n)+)/m) ?? [];
    return rows.trimEnd().split('\n').map(row =>
        row.slice(1, -1).split('|').map(cell => cell.trim().replace(/^`(.*)`$/, '$1')));
}
