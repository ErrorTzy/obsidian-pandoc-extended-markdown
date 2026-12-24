import { ActiveFencedDiv } from './types';

/** Add a line to all open divs. */
export function addFencedDivContent(stack: ActiveFencedDiv[], text: string): void {
    stack[stack.length - 1]?.content.addLine(text);
    stack.forEach(referToContent);
}

export function closeFencedDiv(stack: ActiveFencedDiv[]): void {
    const closed = stack.pop();
    if (!closed) {
        return;
    }
    closed.content.end();
    referToContent(closed);
    // A div with the same label has the content of the reference again.
    stack.filter(({ reference }) => reference === closed.reference)
        .forEach(active => {
            active.isReferenced = false;
        });
}

/** Let a reference have the content of its div, which is only joined to show it. */
export function referToContent(active: ActiveFencedDiv): void {
    if (active.isReferenced) {
        return;
    }
    active.isReferenced = true;
    Object.defineProperty(active.reference, 'content', {
        configurable: true,
        enumerable: true,
        get: () => active.content.text
    });
}
