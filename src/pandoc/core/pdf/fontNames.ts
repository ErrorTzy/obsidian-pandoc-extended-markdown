/** Other characters could end the name in LaTeX, or belong to a font which macOS hides. */
export function isUsableFontName(name: string): boolean {
    return name.length <= 100 && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .+()'-]*$/u.test(name);
}
