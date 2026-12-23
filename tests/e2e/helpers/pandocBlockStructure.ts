/**
 * Describe every block with text: the blocks which contain it, and its complete inline
 * DOM. This runs in Obsidian, so it must not refer to anything outside of it.
 */
export function describeBlocks(root: Element): string[] {
    const inlineTags = ['A', 'B', 'BR', 'CODE', 'DFN', 'EM', 'I', 'IMG', 'KBD', 'LABEL', 'MARK', 'S', 'DEL',
        'SPAN', 'STRONG', 'SUB', 'SUP', 'U'];
    const ignored = '.metadata-container, .mod-header, .mod-footer, .markdown-preview-pusher, .list-bullet, ' +
        '.collapse-indicator, .heading-collapse-indicator, .pem-fenced-div-title, .footnote-back, .copy-code-button, ' +
        '.footnote-backref, .callout-icon, hr, input, svg, button, colgroup';
    const containers = ['BLOCKQUOTE', 'UL', 'OL', 'LI', 'DL', 'DT', 'DD', 'SECTION', 'TABLE', 'CAPTION', 'TH', 'TD',
        'PRE', 'H1', 'H2', 'H3'];

    const describeAttributes = (element: Element): string => Array.from(element.attributes)
        .flatMap(({ name, value }) => {
            if (name === 'class') {
                const classes = value.split(/\s+/).filter(entry => entry && !entry.startsWith('pem-'));
                return classes.length > 0 ? [` class="${classes.join(' ')}"`] : [];
            }
            return name === 'dir' ? [] : [` ${name}="${value}"`];
        })
        .sort()
        .join('');
    const describeInline = (node: Node): string => {
        if (node.nodeType === Node.TEXT_NODE) {
            return node.textContent ?? '';
        }
        if (node.nodeType !== Node.ELEMENT_NODE || (node as Element).matches(ignored)) {
            return '';
        }
        const element = node as Element;
        // These have other markup in Obsidian.
        if (element.matches('.math, math')) {
            return '<math>';
        }
        if (element.matches('img, .internal-embed')) {
            return '<img>';
        }
        if (element.matches('code')) {
            return `<code>${(element.textContent ?? '').trimEnd()}</code>`;
        }
        if (element.matches('.footnote-ref')) {
            return '<note>';
        }
        const content = Array.from(element.childNodes).map(describeInline).join('');
        const tag = element.tagName.toLowerCase();
        switch (tag) {
            case 'br':
                return ' ';
            case 'a':
                return `<a>${content}</a>`;
            case 'label':
                return content;
            case 'del':
                return `<s>${content}</s>`;
            default: {
                const attributes = describeAttributes(element);
                // The plugin marks other syntax with spans, where Pandoc only has the text.
                return tag === 'span' && !attributes
                    ? content
                    : `<${tag}${attributes}>${content}</${tag}>`;
            }
        }
    };
    const describePath = (element: Element | null): string[] => {
        if (!element || element === root) {
            return [];
        }
        const isDiv = element.matches('.pem-fenced-div') ||
            (element.tagName === 'DIV' && element.matches('.note, .theorem'));
        return [
            ...describePath(element.parentElement),
            ...isDiv ? ['div'] : [],
            ...containers.includes(element.tagName) ? [element.tagName.toLowerCase()] : []
        ];
    };

    const blocks: string[] = [];
    const visit = (parent: Element): void => {
        let text = '';
        const finish = (): void => {
            const content = text.replace(/\s+/g, ' ').trim();
            if (content) {
                blocks.push(`${describePath(parent).join(' ')}: ${content}`);
            }
            text = '';
        };
        parent.childNodes.forEach(node => {
            const isElement = node.nodeType === Node.ELEMENT_NODE;
            if (!isElement || inlineTags.includes((node as Element).tagName) ||
                (node as Element).matches('.math, math')) {
                text += describeInline(node);
            } else if (!(node as Element).matches(ignored)) {
                finish();
                visit(node as Element);
            }
        });
        finish();
    };
    visit(root);
    return blocks;
}
