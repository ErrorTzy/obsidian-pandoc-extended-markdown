/** Wait until Obsidian and other processors have finished with the elements which they add now. */
export function waitForFrames(): Promise<void> {
    return new Promise(resolve =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
}
