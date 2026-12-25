import type { OdtPageLayout } from './odtPagination';

export interface WebOdfScript {
    source: string;
    path: string;
}

/** Paper is white, whatever the document and the add-on say. A namespace has to come first in its style sheet. */
const PAPER_STYLES = `@namespace office url(urn:oasis:names:tc:opendocument:xmlns:office:1.0);
.odf-page-content office|body,
.odf-page-content office|document-content,
.odf-page-content office|text {
    background: transparent !important;
}`;

/**
 * The page inside the frame of an ODT preview. Its script shows the document with WebODF, and says when it
 * is painted. `paginateOdtPreview` then cuts it into pages.
 */
export function webOdfFrameSource(
    token: string,
    webOdf: WebOdfScript,
    odtBase64: string,
    layout: OdtPageLayout
): string {
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
${frameStyles(layout)}
</style>
<style>
${PAPER_STYLES}
</style>
</head>
<body>
<div id="odf-viewport">
<div id="odf-canvas" aria-label="ODT preview"></div>
</div>
<script>
${frameScript(token, webOdf, odtBase64)}
</script>
</body>
</html>`;
}

function frameStyles({ page, content }: OdtPageLayout): string {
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
    odtBase64: string
): string {
    return `(() => {
    const token = ${scriptLiteral(token)};
    const documentUrl = ${scriptLiteral(`pandoc-preview-odt://${token}`)};
    const odtBase64 = ${scriptLiteral(odtBase64)};
    const webOdfSource = ${scriptLiteral(`${webOdf.source}\n//# sourceURL=${pathToFileUrl(webOdf.path)}`)};
    const drawNamespace = 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0';

    const report = message => {
        window.parent.postMessage({ ...message, token }, '*');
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
    // WebODF says that it is done before the text has a size and the images are loaded. So this looks again
    // and again, until the dialog gives up and removes the frame.
    const reportWhenPaintable = (element, canvas) => {
        const check = () => {
            const text = visibleText(element);
            const images = document.getElementsByTagNameNS(drawNamespace, 'image');
            const imageRules = imageBackgroundRuleCount();
            const rect = element.getBoundingClientRect();
            if (text && rect.width > 0 && rect.height > 0 && (images.length === 0 || imageRules > 0)) {
                window.clearInterval(timer);
                report({ type: 'ready' });
            } else if (images.length > 0 && imageRules === 0) {
                ensureImageCss(canvas);
            }
        };
        const timer = window.setInterval(check, 250);
        check();
    };

    try {
        window.addEventListener('error', event => {
            fail(event.error || event.message);
        });
        window.addEventListener('unhandledrejection', event => {
            fail(event.reason || 'Unhandled WebODF promise rejection.');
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
        canvas.addListener('statereadychange', container => {
            if (container.state === window.odf.OdfContainer.DONE) {
                reportWhenPaintable(element, canvas);
            }
            if (container.state === window.odf.OdfContainer.INVALID) {
                fail(new Error('WebODF could not load the generated ODT preview.'));
            }
        });
        canvas.load(documentUrl);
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
