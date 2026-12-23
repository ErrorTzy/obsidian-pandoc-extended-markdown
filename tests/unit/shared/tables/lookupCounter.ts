/** Footnote labels which count how many references were looked up in them. */
export class LookupCounter extends Set<string> {
    lookups = 0;

    has(label: string): boolean {
        this.lookups++;
        return super.has(label);
    }
}

/** A document of tables which each follow, and contain, one footnote reference. */
export function createNoteTables(count: number): string {
    return Array.from({ length: count }, () => 'Text[^a]\n\nA    B\n---  ------\n1    2[^a]\n').join('\n');
}
