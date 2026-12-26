/** Adds a number to a name which another preset has, whatever its case. */
export function uniqueName(base: string, existing: string[]): string {
    const normalized = existing.map(name => name.trim().toLowerCase());
    let candidate = base;
    for (let index = 2; normalized.includes(candidate.toLowerCase()); index += 1) candidate = `${base} ${index}`;
    return candidate;
}

/** An id like the name, which no other preset has. */
export function uniqueId(name: string, existing: string[]): string {
    const base = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'preset';
    let candidate = base;
    for (let index = 2; existing.includes(candidate); index += 1) candidate = `${base}-${index}`;
    return candidate;
}
