import type { PreviewPageSize } from './previewPageMetadata';

interface PageLayout {
    page: { width: number; height: number };
    /** The part of the page inside the margins, the header, and the footer. */
    content: { left: number; top: number; width: number; height: number };
}

interface WebOdfScript {
    source: string;
    path: string;
}

/** The page inside the frame of an ODT preview. Its script shows the document with WebODF and cuts it into pages. */
export function webOdfFrameSource(
    token: string,
    webOdf: WebOdfScript,
    odtBase64: string,
    pageSize: PreviewPageSize
): string {
    const layout = pageLayout(pageSize);

    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
${frameStyles(layout)}
</style>
</head>
<body>
<div id="odf-viewport">
<div id="odf-canvas" aria-label="ODT preview"></div>
</div>
<script>
${frameScript(token, webOdf, odtBase64, layout)}
</script>
</body>
</html>`;
}

function pageLayout(pageSize: PreviewPageSize): PageLayout {
    const margins = pageSize.marginsPx ?? { top: 0, right: 0, bottom: 0, left: 0 };
    const top = margins.top + (pageSize.headerHeightPx ?? 0);
    const bottom = margins.bottom + (pageSize.footerHeightPx ?? 0);

    return {
        page: { width: pageSize.widthPx, height: pageSize.heightPx },
        content: {
            left: margins.left,
            top,
            width: Math.max(1, pageSize.widthPx - margins.left - margins.right),
            height: Math.max(1, pageSize.heightPx - top - bottom)
        }
    };
}

function frameStyles({ page, content }: PageLayout): string {
    return `html, body {
    background: #fff;
    color: #000;
    height: 100%;
    margin: 0;
    overflow: hidden;
    width: 100%;
}
body {
    box-sizing: border-box;
    font-family: sans-serif;
    padding: 0;
}
#odf-viewport {
    box-sizing: border-box;
    height: ${px(page.height)};
    overflow: hidden;
    width: ${px(page.width)};
}
#odf-pages {
    display: block;
    height: ${px(page.height)};
    margin: 0;
    width: ${px(page.width)};
}
.odf-page-shell {
    background: transparent !important;
    box-shadow: none;
    box-sizing: border-box;
    height: ${px(page.height)};
    margin: 0;
    overflow: hidden;
    position: relative;
    width: ${px(page.width)};
}
.odf-page-content-viewport {
    background: transparent !important;
    box-sizing: border-box;
    height: ${px(content.height)};
    left: ${px(content.left)};
    overflow: hidden;
    position: absolute;
    top: ${px(content.top)};
    width: ${px(content.width)};
}
#odf-canvas,
.odf-page-content {
    background: #fff !important;
    box-sizing: border-box;
    min-height: ${px(page.height)};
    transform-origin: top left;
    width: ${px(page.width)};
}
.odf-page-content {
    left: 0;
    margin: 0;
    position: absolute;
    top: 0;
}`;
}

function frameScript(
    token: string,
    webOdf: WebOdfScript,
    odtBase64: string,
    { page, content }: PageLayout
): string {
    return `(() => {
    const token = ${scriptLiteral(token)};
    const documentUrl = ${scriptLiteral(`pandoc-preview-odt://${token}`)};
    const odtBase64 = ${scriptLiteral(odtBase64)};
    const webOdfSource = ${scriptLiteral(`${webOdf.source}\n//# sourceURL=${pathToFileUrl(webOdf.path)}`)};
    const drawNamespace = 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0';
    const maxTextLineBoxHeight = 120;
    const nonBodyTextAncestors = new Set([
        'automatic-styles',
        'font-face',
        'font-face-decls',
        'graphic-properties',
        'master-styles',
        'meta',
        'page-layout',
        'page-layout-properties',
        'paragraph-properties',
        'style',
        'styles',
        'tab-stops',
        'text-properties'
    ]);
    let currentPageIndex = 0;

    const report = message => {
        const state = { ...message, token };
        window.__pemOdtPreviewState = state;
        window.parent.postMessage(state, '*');
    };
    const fail = error => {
        report({
            type: 'error',
            message: error instanceof Error ? error.message : String(error)
        });
    };
    const bytesFromBase64 = value => {
        const binary = atob(value);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
        }
        return bytes;
    };
    // WebODF reads documents only from a URL. This gives it the bytes for a URL which does not exist.
    const installDocument = data => {
        const originalReadFile = runtime.readFile.bind(runtime);
        const originalRead = runtime.read?.bind(runtime);
        runtime.readFile = (path, encoding, callback) => {
            if (path === documentUrl && encoding === 'binary') {
                callback(null, data);
                return;
            }
            originalReadFile(path, encoding, callback);
        };
        if (originalRead) {
            runtime.read = (path, offset, length, callback) => {
                if (path === documentUrl) {
                    callback(null, data.subarray(offset, offset + length));
                    return;
                }
                originalRead(path, offset, length, callback);
            };
        }
    };
    // Without the text which WebODF shows while it loads.
    const visibleText = element => (
        element.innerText || element.textContent || ''
    ).replace(/^Loading.*\\.\\.\\.$/, '').trim();
    const fitOdtPreview = element => {
        const pages = element.id === 'odf-pages' ? element : document.getElementById('odf-pages') || element;
        const viewport = pages.parentElement;
        if (!viewport) return;

        pages.style.marginLeft = '';
        pages.style.marginRight = '';
        pages.style.transform = '';
        viewport.style.height = '${px(page.height)}';
        if (pages.id === 'odf-pages') applyOdtPageVisibility(pages);
    };
    const applyOdtPageVisibility = pages => {
        const pageElements = Array.from(pages.querySelectorAll('.odf-page-shell'));
        const pageCount = Math.max(1, pageElements.length);
        currentPageIndex = Math.max(0, Math.min(pageCount - 1, currentPageIndex));
        for (const [index, page] of pageElements.entries()) {
            page.hidden = index !== currentPageIndex;
            page.style.display = index === currentPageIndex ? '' : 'none';
        }
        pages.dataset.pemOdtPageCount = String(pageCount);
        return pageCount;
    };
    const scheduleOdtFit = element => {
        window.requestAnimationFrame(() => fitOdtPreview(element));
    };
    // WebODF shows the document as one long page. This cuts it into copies which each show one part.
    const paginateOdtPreview = element => {
        const existingPages = document.getElementById('odf-pages');
        if (existingPages) return existingPages;

        const pageWidth = ${page.width.toFixed(6)};
        const pageHeight = ${page.height.toFixed(6)};
        const contentLeft = ${content.left.toFixed(6)};
        const contentTop = ${content.top.toFixed(6)};
        const contentWidth = ${content.width.toFixed(6)};
        const contentHeight = ${content.height.toFixed(6)};
        const renderedHeight = Math.max(pageHeight, element.scrollHeight, element.offsetHeight, 1);
        const source = element.cloneNode(true);
        const baseBoxes = collectUnbreakableBoxes(element);
        const measuredBoxes = [];
        const flowStart = naturalFlowStart(contentTop, baseBoxes);
        const flowEnd = Math.max(flowStart + contentHeight, renderedHeight);
        let slices = calculateNaturalPageSlices({
            flowStart,
            flowEnd,
            pageHeight: contentHeight,
            unbreakableBoxes: baseBoxes
        });
        let pages = buildOdtPages(source, slices, {
            pageWidth,
            pageHeight,
            contentLeft,
            contentTop,
            contentWidth,
            renderedHeight
        });

        element.replaceWith(pages);
        // The copies can wrap differently than the long page. So look for cut lines, and cut again before them.
        for (let attempt = 0; attempt < 12; attempt += 1) {
            const clippedLines = clippedTextLines(pages, slices);
            if (clippedLines.length === 0) {
                applyOdtPageVisibility(pages);
                return pages;
            }
            measuredBoxes.push(...clippedLines);
            const refinedFlowStart = naturalFlowStart(flowStart, measuredBoxes);
            slices = calculateNaturalPageSlices({
                flowStart: refinedFlowStart,
                flowEnd,
                pageHeight: contentHeight,
                unbreakableBoxes: [...baseBoxes, ...measuredBoxes]
            });
            const nextPages = buildOdtPages(source, slices, {
                pageWidth,
                pageHeight,
                contentLeft,
                contentTop,
                contentWidth,
                renderedHeight
            });
            pages.replaceWith(nextPages);
            pages = nextPages;
        }

        applyOdtPageVisibility(pages);
        return pages;
    };
    const naturalFlowStart = (fallbackStart, boxes) => {
        return boxes.reduce((start, box) => {
            if (box.top < start - 0.5 && box.bottom > start + 0.5) {
                return Math.max(0, box.top);
            }
            return start;
        }, fallbackStart);
    };
    const buildOdtPages = (source, slices, options) => {
        const pages = document.createElement('div');
        pages.id = 'odf-pages';

        for (let pageIndex = 0; pageIndex < slices.length; pageIndex += 1) {
            const slice = slices[pageIndex];
            const shell = document.createElement('div');
            shell.className = 'odf-page-shell';
            shell.style.aspectRatio = \`\${options.pageWidth} / \${options.pageHeight}\`;
            const viewport = document.createElement('div');
            viewport.className = 'odf-page-content-viewport';
            viewport.style.left = \`\${options.contentLeft}px\`;
            viewport.style.top = \`\${options.contentTop}px\`;
            viewport.style.width = \`\${options.contentWidth}px\`;
            viewport.style.height = \`\${slice.height}px\`;

            const page = source.cloneNode(true);
            if (pageIndex === 0) {
                page.id = 'odf-canvas';
            } else {
                page.removeAttribute('id');
            }
            page.classList.add('odf-page-content');
            page.style.minHeight = \`\${options.renderedHeight}px\`;
            page.style.transform = \`translate(-\${options.contentLeft}px, -\${slice.start}px)\`;
            applyOdtPaperBackground(page);
            viewport.appendChild(page);
            shell.appendChild(viewport);
            pages.appendChild(shell);
        }

        return pages;
    };
    const clippedTextLines = (pages, slices) => {
        const clippedLines = [];
        const seen = new Set();
        const pageElements = Array.from(pages.querySelectorAll('.odf-page-shell'));
        for (const [pageIndex, page] of pageElements.entries()) {
            const viewport = page.querySelector('.odf-page-content-viewport');
            const content = page.querySelector('.odf-page-content');
            const slice = slices[pageIndex];
            if (!viewport || !content || !slice) continue;

            const viewportRect = viewport.getBoundingClientRect();
            const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
            let node = walker.nextNode();
            while (node) {
                if (isRenderableTextNode(node)) {
                    const range = document.createRange();
                    range.selectNodeContents(node);
                    for (const rect of Array.from(range.getClientRects())) {
                        if (!isClippedLineRect(rect, viewportRect)) continue;
                        const line = {
                            top: slice.start + rect.top - viewportRect.top,
                            bottom: slice.start + rect.bottom - viewportRect.top
                        };
                        const key = \`\${Math.round(line.top * 10)}:\${Math.round(line.bottom * 10)}\`;
                        if (!seen.has(key)) {
                            seen.add(key);
                            clippedLines.push(line);
                        }
                    }
                    range.detach();
                }
                node = walker.nextNode();
            }
        }

        return clippedLines;
    };
    const isClippedLineRect = (rect, viewportRect) => {
        if (rect.width <= 1 || rect.height <= 3 || rect.height > maxTextLineBoxHeight) return false;
        if (rect.bottom <= viewportRect.top || rect.top >= viewportRect.bottom) return false;
        return rect.top < viewportRect.top - 0.5 || rect.bottom > viewportRect.bottom + 0.5;
    };
    // From here to naturalPageBoundary, this is the same as in previewSizing.ts, which it cannot import.
    const calculateNaturalPageSlices = options => {
        const flowStart = Math.max(0, options.flowStart);
        const flowEnd = Math.max(flowStart, options.flowEnd);
        const pageHeight = Math.max(1, options.pageHeight);
        const boxes = normalizePaginationBoxes(options.unbreakableBoxes || [], flowStart, flowEnd);
        const slices = [];
        let current = flowStart;

        while (current < flowEnd - 0.5 && slices.length < 1000) {
            const target = Math.min(current + pageHeight, flowEnd);
            const boundary = target >= flowEnd - 0.5 ?
                target :
                naturalPageBoundary(current, target, pageHeight, boxes);
            const next = boundary > current + 0.5 ? boundary : target;
            slices.push({
                start: current,
                height: Math.max(1, Math.min(pageHeight, next - current))
            });
            current = next;
        }

        return slices.length > 0 ? slices : [{ start: flowStart, height: pageHeight }];
    };
    const collectUnbreakableBoxes = root => {
        const rootRect = root.getBoundingClientRect();
        return [
            ...collectTextLineBoxes(root, rootRect),
            ...collectAtomicElementBoxes(root, rootRect)
        ];
    };
    const collectTextLineBoxes = (root, rootRect) => {
        const boxes = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();

        while (node) {
            if (isRenderableTextNode(node)) {
                const range = document.createRange();
                range.selectNodeContents(node);
                for (const rect of Array.from(range.getClientRects())) {
                    if (rect.height > maxTextLineBoxHeight) continue;
                    addRectBox(boxes, rect, rootRect);
                }
                range.detach();
            }
            node = walker.nextNode();
        }

        return boxes;
    };
    // The ODT file is part of the DOM, with the text of its styles and metadata.
    const isRenderableTextNode = node => {
        if (!node.textContent || !node.textContent.trim()) return false;

        let element = node.parentElement;
        let hasOdtBody = false;
        while (element) {
            const name = odtLocalName(element);
            if (nonBodyTextAncestors.has(name)) return false;
            const nodeName = (element.nodeName || '').toLowerCase();
            const namespace = element.namespaceURI || '';
            if (
                (name === 'body' || name === 'text') &&
                (nodeName.startsWith('office:') || namespace.includes('opendocument'))
            ) {
                hasOdtBody = true;
            }
            element = element.parentElement;
        }

        return hasOdtBody;
    };
    const odtLocalName = element => {
        const localName = (element.localName || '').toLowerCase();
        return localName.includes(':') ? localName.split(':').pop() : localName;
    };
    const collectAtomicElementBoxes = (root, rootRect) => {
        return Array.from(root.querySelectorAll('*'))
            .filter(isAtomicPreviewElement)
            .flatMap(element => Array.from(element.getClientRects()))
            .reduce((boxes, rect) => {
                addRectBox(boxes, rect, rootRect);
                return boxes;
            }, []);
    };
    const isAtomicPreviewElement = element => {
        const localName = (element.localName || '').toLowerCase().split(':').pop() || '';
        return [
            'canvas',
            'embed',
            'frame',
            'iframe',
            'image',
            'img',
            'object',
            'pre',
            'svg',
            'table',
            'video'
        ].includes(localName);
    };
    const addRectBox = (boxes, rect, rootRect) => {
        if (rect.height <= 0.5 || rect.width <= 0.5) return;
        boxes.push({
            top: rect.top - rootRect.top,
            bottom: rect.bottom - rootRect.top
        });
    };
    const normalizePaginationBoxes = (boxes, flowStart, flowEnd) => {
        return boxes
            .map(box => ({
                top: Math.max(flowStart, box.top),
                bottom: Math.min(flowEnd, box.bottom)
            }))
            .filter(box => box.bottom > box.top + 0.5)
            .sort((first, second) => first.top - second.top || first.bottom - second.bottom);
    };
    const naturalPageBoundary = (start, target, pageHeight, boxes) => {
        let boundary = target;

        for (let attempts = 0; attempts < boxes.length; attempts += 1) {
            const crossing = boxes.find(box =>
                box.bottom - box.top <= pageHeight - 0.5 &&
                box.top > start + 0.5 &&
                box.top < boundary - 0.5 &&
                box.bottom > boundary + 0.5
            );
            if (!crossing) return boundary;
            boundary = crossing.top;
        }

        return boundary;
    };
    // Paper is white, whatever the document and the add-on say.
    const applyOdtPaperBackground = page => {
        ensureOdtPaperCss();
        setImportantBackground(page, '#fff');
        for (const element of Array.from(page.querySelectorAll('*'))) {
            if (!isOdtStructuralPaperElement(element)) continue;
            setImportantBackground(element, 'transparent');
        }
    };
    const ensureOdtPaperCss = () => {
        if (document.getElementById('pem-webodf-paper-css')) return;

        const style = document.createElement('style');
        style.id = 'pem-webodf-paper-css';
        style.textContent = [
            '@namespace office url(urn:oasis:names:tc:opendocument:xmlns:office:1.0);',
            '.odf-page-content, #odf-canvas { background: #fff !important; background-color: #fff !important; }',
            '.odf-page-content office|body,',
            '.odf-page-content office|document-content,',
            '.odf-page-content office|text { background: transparent !important; background-color: transparent !important; }'
        ].join('\\n');
        document.head.appendChild(style);
    };
    const setImportantBackground = (element, value) => {
        const style = element.getAttribute('style') || '';
        element.setAttribute(
            'style',
            \`\${style}; background: \${value} !important; background-color: \${value} !important;\`
        );
        element.style?.setProperty?.('background', value, 'important');
        element.style?.setProperty?.('background-color', value, 'important');
    };
    const isOdtStructuralPaperElement = element => {
        const localName = (element.localName || '').toLowerCase();
        const nodeName = (element.nodeName || '').toLowerCase();
        const name = localName.includes(':') ? localName.split(':').pop() : localName;
        if (!name || !['document-content', 'body', 'text'].includes(name)) return false;

        const namespace = element.namespaceURI || '';
        return namespace.includes('opendocument') || nodeName.startsWith('office:');
    };
    const imageBackgroundRuleCount = () => {
        let count = 0;
        for (const sheet of Array.from(document.styleSheets)) {
            let rules;
            try {
                rules = Array.from(sheet.cssRules || []);
            } catch {
                rules = [];
            }
            count += rules.filter(rule => (
                rule.cssText.includes('draw|image') &&
                rule.cssText.includes('background-image') &&
                rule.cssText.includes('data:')
            )).length;
        }
        return count;
    };
    const imageCssSheet = () => {
        let style = document.getElementById('pem-webodf-image-css');
        if (!style) {
            style = document.createElement('style');
            style.id = 'pem-webodf-image-css';
            style.textContent = [
                '@namespace draw url(urn:oasis:names:tc:opendocument:xmlns:drawing:1.0);',
                '@namespace webodfhelper url(urn:webodf:names:helper);'
            ].join('\\n');
            document.head.appendChild(style);
        }
        return style.sheet;
    };
    const cssString = value => value.replace(/["\\\\\\n\\r\\f]/g, '\\\\$&');
    const cssUrl = value => value.replace(/["\\\\\\n\\r\\f]/g, encodeURIComponent);
    // Loads the images which WebODF did not load itself.
    const ensureImageCss = canvas => {
        const container = canvas.odfContainer?.();
        if (!container?.getPart) return;
        const sheet = imageCssSheet();
        const images = document.getElementsByTagNameNS(drawNamespace, 'image');

        for (const [index, image] of Array.from(images).entries()) {
            const href = image.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
            if (!href || image.getAttribute('data-pem-image-css-requested') === 'true') continue;
            const styleId = image.getAttributeNS('urn:webodf:names:helper', 'styleid') ||
                image.getAttribute('styleid') ||
                \`pem-image-\${index}\`;
            image.setAttributeNS('urn:webodf:names:helper', 'styleid', styleId);
            image.setAttribute('data-pem-image-css-requested', 'true');
            const part = container.getPart(href);
            part.onchange = loadedPart => {
                if (!loadedPart.url || !sheet) return;
                const selector = \`draw|image[webodfhelper|styleid="\${cssString(styleId)}"], \` +
                    \`draw|image[styleid="\${cssString(styleId)}"]\`;
                sheet.insertRule(
                    \`\${selector} { background-image: url("\${cssUrl(loadedPart.url)}"); }\`,
                    sheet.cssRules.length
                );
            };
            part.load();
        }
    };
    // WebODF says that it is done before the text has a size and the images are loaded.
    const reportWhenPaintable = (element, canvas) => {
        let requestedImageCss = false;
        const finish = attemptsRemaining => {
            const text = visibleText(element);
            const images = document.getElementsByTagNameNS(drawNamespace, 'image');
            const imageRules = imageBackgroundRuleCount();
            const rect = element.getBoundingClientRect();
            fitOdtPreview(element);
            if (text && rect.width > 0 && rect.height > 0 && (images.length === 0 || imageRules > 0)) {
                const pages = paginateOdtPreview(element);
                const pageCount = applyOdtPageVisibility(pages);
                fitOdtPreview(pages);
                report({ type: 'ready', text, imageCount: images.length, pageCount });
                return;
            }
            if (images.length > 0 && imageRules === 0 && !requestedImageCss) {
                requestedImageCss = true;
                ensureImageCss(canvas);
            }
            if (attemptsRemaining <= 0) {
                fail(new Error('WebODF rendered an empty ODT preview.'));
                return;
            }
            window.setTimeout(() => finish(attemptsRemaining - 1), 250);
        };
        window.setTimeout(() => finish(120), 0);
    };

    try {
        window.addEventListener('error', event => {
            fail(event.error || event.message);
        });
        window.addEventListener('unhandledrejection', event => {
            fail(event.reason || 'Unhandled WebODF promise rejection.');
        });
        window.addEventListener('message', event => {
            const message = event.data || {};
            if (message.token !== token || message.type !== 'set-page') return;
            currentPageIndex = Number.isFinite(message.pageIndex) ? message.pageIndex : currentPageIndex;
            const pages = document.getElementById('odf-pages');
            if (pages) fitOdtPreview(pages);
        });
        // An indirect eval defines the globals of WebODF.
        (0, eval)(webOdfSource);
        if (!window.odf?.OdfCanvas || !window.runtime?.readFile) {
            throw new Error('WebODF add-on did not expose OdfCanvas.');
        }
        const data = bytesFromBase64(odtBase64);
        installDocument(data);
        const element = document.getElementById('odf-canvas');
        const canvas = new window.odf.OdfCanvas(element);
        window.addEventListener('resize', () => scheduleOdtFit(element));
        canvas.addListener('statereadychange', container => {
            if (container.state === window.odf.OdfContainer.DONE) {
                reportWhenPaintable(element, canvas);
            }
            if (container.state === window.odf.OdfContainer.INVALID) {
                fail(new Error('WebODF could not load the generated ODT preview.'));
            }
        });
        canvas.load(documentUrl);
        window.setTimeout(() => reportWhenPaintable(element, canvas), 0);
    } catch (error) {
        fail(error);
    }
})();`;
}

function px(value: number): string {
    return `${value.toFixed(2)}px`;
}

function scriptLiteral(value: string): string {
    return JSON.stringify(value).replace(/<\/script/gi, '<\\/script');
}

function pathToFileUrl(filePath: string): string {
    const normalized = filePath.replace(/\\/g, '/');
    const prefix = normalized.startsWith('/') ? 'file://' : 'file:///';
    return `${prefix}${encodeURI(normalized)}`;
}
