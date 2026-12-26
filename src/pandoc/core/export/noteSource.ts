import type { PandocSystemPort } from '../ports';

/** The text which Pandoc will read, or nothing if the file cannot be read. Pandoc then says why. */
export async function readNoteSource(
    system: Pick<PandocSystemPort, 'readText'>,
    path: string
): Promise<string | undefined> {
    try {
        return await system.readText(path);
    } catch {
        return undefined;
    }
}
