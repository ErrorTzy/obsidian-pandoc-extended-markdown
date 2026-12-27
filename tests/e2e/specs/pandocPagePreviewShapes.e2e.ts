import { browser, expect } from '@wdio/globals';
import { execFileSync } from 'child_process';
import { mkdir, readFile, rm } from 'fs/promises';
import { join, resolve } from 'path';

import {
    createOrReplaceFile,
    deleteFileIfExists,
    openFileInActiveLeaf
} from '../helpers/pandocSyntaxParity';

const outputDir = resolve('tests/e2e/.tmp/pandoc-page-preview-shapes');
const vaultNotePath = 'pandoc-page-preview-shapes.md';
const vaultImagePath = 'pandoc-page-preview-shapes.png';
const vaultPdfPath = 'pandoc-page-preview-shapes.pdf';
const archiveFrameSelector = '.pem-pandoc-flow-preview-viewport iframe.pem-pandoc-flow-preview-frame';
const profileBaseId = 'e2e-page-preview-shapes';
const embeddedPngBase64 = [
    'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAZElEQVR4nO3RwQkAIBDAQHX9',
    'd24I0kPBBQKZfXnWnPMDQE7OTgAAgDAAAEDf+q1zAgAAAACA3QMAAAAAAAAgAQAA',
    'AAAAAEACAAAAAAAABAAAAAAAAIAEAAAAAAAAgAQAAAAAAACABAAAAAAAAPgDFAAB',
    '0xbUiQAAAABJRU5ErkJggg=='
].join('');

type PreviewKind = 'chunkedhtml' | 'docx' | 'docx-unsafe' | 'epub' | 'markdown' | 'odt' | 'pdf' | 'pptx' | 'revealjs';

/** What the frame of an EPUB or chunked HTML preview shows. */
interface ArchiveFrameState {
    headings: string[];
    headingMargin: string;
    imageWidth: number;
    cells: string[];
    hasMath: boolean;
    text: string;
    scrollTop: number;
}

interface PageShapeState {
    status: string;
    pageCount: number;
    visiblePageCount: number;
    page: {
        width: number;
        height: number;
        ratio: number;
        background: string;
        shadow: string;
    };
    content?: {
        leftInset: number;
        topInset: number;
        secondLeftInset?: number;
        secondTopInset?: number;
        background: string;
        paintedBackground?: string;
        paintedElement?: string;
        paintedLocalName?: string;
        paintedNamespace?: string;
        paintedNodeName?: string;
        paintedStyle?: string;
    };
    canvas?: {
        cssWidth: number;
        cssHeight: number;
        widthAttribute: number;
        heightAttribute: number;
        transform: string;
    };
    html: string;
}

/** The page of a DOCX preview which is shown, and the one document in the frame behind it. */
interface DocxPageState {
    pageCount: number;
    pageNumber: number;
    frameCount: number;
    sandbox: string;
    sectionCount: number;
    /** Sections, styles and links of the file which are in the document of the app. */
    leakedElementCount: number;
    notice: string;
    noticeHeight: number;
    visibleText: string;
    clippedLines: Array<{ text: string; top: number; bottom: number; pageTop: number; pageBottom: number }>;
}

/** What is left of a link with a script and of markup in a symbol, in a DOCX preview. */
interface DocxSafetyState {
    sandbox: string;
    links: Array<{ text: string; href: string | null }>;
    markerElementCount: number;
    markerInFrameMarkup: boolean;
    symbolText: string;
    /** Set by the handlers of the note, and by one which the test puts into the frame itself. */
    ranHandlers: string[];
    pointerEvents: string;
}

interface SideNavState {
    pageCount: number;
    hostClass: string;
    hostRect: RectState;
    viewportRect: RectState;
    viewportScrollLeft: number;
    previous: SideNavButtonState;
    next: SideNavButtonState;
}

interface SideNavButtonState {
    disabled: boolean;
    opacity: string;
    pointerEvents: string;
    rect: RectState;
    svgCount: number;
    text: string;
}

interface PreviewFitState {
    zoomValue: string;
    appliedZoom: string;
    overflowsX: boolean;
    overflowsY: boolean;
    viewport: {
        clientWidth: number;
        clientHeight: number;
        scrollWidth: number;
        scrollHeight: number;
    };
    html: string;
}

interface NonPagedTextPreviewState {
    flowPreviewCount: number;
    pagedPreviewCount: number;
    pageControlCount: number;
    sideNavButtonCount: number;
    zoomInputCount: number;
    overflowsX: boolean;
    canScrollY: boolean;
    flowCanScrollY: boolean;
    bodyCanScrollY: boolean;
    text: string;
    html: string;
}

interface FlowNoticeLayoutState {
    status: string;
    noticeText: string;
    noticeHeight: number;
    headerHeight: number;
    bodyHeight: number;
    paneHeight: number;
    flowPreviewHeight: number;
    viewportHeight: number;
    viewportGap: number;
    frameTopGap: number;
    flowPreviewCount: number;
    pagedPreviewCount: number;
    frameCount: number;
    legacyPaneNoticeCount: number;
    html: string;
}

interface PreviewFrameworkState {
    bodyHeight: number;
    paneHeight: number;
    flowPreviewCount: number;
    pagedPreviewCount: number;
    fallbackNoticeCount: number;
    html: string;
}

interface RectState {
    left: number;
    right: number;
    width: number;
}

describe('Pandoc page-based preview shapes', () => {
    before(async () => {
        await browser.reloadObsidian({
            vault: './tests/e2e/vaults/test-vault'
        });
    });

    afterEach(async () => {
        await closePandocExportModal();
    });

    after(async () => {
        await deleteFileIfExists(vaultNotePath);
        await deleteFileIfExists(vaultImagePath);
        await deleteFileIfExists(vaultPdfPath);
        await rm(outputDir, { recursive: true, force: true });
    });

    it('renders DOCX preview inside a page-shaped shell', async function () {
        await openPreviewFor('docx', this);
        const state = await waitForPageShape('docx');

        expect(state.pageCount).toBeGreaterThan(1);
        expect(state.page.ratio).toBeCloseTo(8.5 / 11, 1);
        expect(state.page.background).toBe('rgb(255, 255, 255)');
        expect(state.page.shadow).not.toBe('none');
        expect(state.visiblePageCount).toBe(1);
        expect(state.content?.leftInset).toBeGreaterThan(state.page.width * 0.07);
        expect(state.content?.topInset).toBeGreaterThan(state.page.height * 0.05);
    });

    it('fits the initial DOCX preview page to the viewport at 100%', async function () {
        await openPreviewFor('docx', this);
        await waitForPageShape('docx');
        const state = await waitForPreviewFit();

        expect(state.zoomValue).toBe('100%');
        if (state.overflowsX || state.overflowsY) {
            throw new Error(`Expected initial 100% preview to fit without scroll overflow.\n${JSON.stringify(state, null, 2)}`);
        }
    });

    it('renders Markdown text preview as non-paged scrollable content', async function () {
        await openPreviewFor('markdown', this);
        const state = await waitForNonPagedTextPreview();

        expect(state.flowPreviewCount).toBe(1);
        expect(state.pagedPreviewCount).toBe(0);
        expect(state.pageControlCount).toBe(0);
        expect(state.sideNavButtonCount).toBe(0);
        expect(state.zoomInputCount).toBe(0);
        expect(state.overflowsX).toBe(false);
        expect(state.canScrollY).toBe(true);
        expect(state.text).toContain('Markdown text preview');
    });

    it('keeps the notice of a preview without pages compact above it', async function () {
        await openPreviewFor('revealjs', this);
        const state = await waitForFlowNoticeLayout();

        expect(state.flowPreviewCount).toBe(1);
        expect(state.pagedPreviewCount).toBe(0);
        expect(state.frameCount).toBe(1);
        expect(state.noticeText).toContain('All slides, one below the other.');
        expect(state.noticeHeight).toBeGreaterThan(0);
        expect(state.noticeHeight).toBeLessThan(56);
        expect(state.bodyHeight).toBeGreaterThan(state.paneHeight * 0.65);
        expect(state.viewportHeight).toBeGreaterThan(state.flowPreviewHeight - state.noticeHeight - 40);
        expect(state.viewportGap).toBeLessThanOrEqual(12);
        expect(state.frameTopGap).toBeLessThanOrEqual(2);
        expect(state.legacyPaneNoticeCount).toBe(0);
    });

    it('keeps PDF preview on the paginated framework without fallback notice', async function () {
        await openPreviewFor('pdf', this);
        const state = await waitForPageShape('pdf');
        const framework = await getPreviewFrameworkState();

        expect(state.pageCount).toBeGreaterThan(0);
        expect(state.visiblePageCount).toBe(1);
        expect(state.page.ratio).toBeGreaterThan(0.6);
        expect(framework.pagedPreviewCount).toBe(1);
        expect(framework.flowPreviewCount).toBe(0);
        expect(framework.fallbackNoticeCount).toBe(0);
        expect(framework.bodyHeight).toBeGreaterThan(framework.paneHeight * 0.65);
    });

    it('keeps one copy of a DOCX file in a frame which cannot run scripts', async function () {
        await openPreviewFor('docx', this);
        const state = await getDocxPageState();

        expect(state.pageCount).toBeGreaterThan(1);
        expect(state.frameCount).toBe(1);
        expect(state.sandbox).toBe('allow-same-origin');
        expect(state.sectionCount).toBe(1);
        expect(state.leakedElementCount).toBe(0);
        expect(state.notice).toBe('');
    });

    it('shows nothing active of a link with a script and of markup in a DOCX file', async function () {
        await openPreviewFor('docx-unsafe', this);
        const state = await getDocxSafetyState();

        expect(state.sandbox).toBe('allow-same-origin');
        expect(state.links).toEqual([
            { text: 'Script link', href: null },
            { text: 'Web link', href: 'https://example.com/' }
        ]);
        expect(state.markerElementCount).toBe(0);
        expect(state.markerInFrameMarkup).toBe(false);
        expect(state.symbolText).toBe('\uFFFD');
        expect(state.ranHandlers).toEqual([]);
        expect(state.pointerEvents).toBe('none');
    });

    it('renders ODT preview as pages, with a note about LibreOffice', async function () {
        await openPreviewFor('odt', this);
        const shape = await waitForPageShape('odt');
        const state = await getDocxPageState();

        expect(shape.pageCount).toBeGreaterThan(1);
        expect(shape.visiblePageCount).toBe(1);
        expect(shape.page.ratio).toBeCloseTo(8.5 / 11, 1);
        expect(shape.page.background).toBe('rgb(255, 255, 255)');
        expect(shape.page.shadow).not.toBe('none');
        expect(shape.content?.leftInset).toBeGreaterThan(shape.page.width * 0.07);
        expect(shape.content?.topInset).toBeGreaterThan(shape.page.height * 0.05);
        expect(state.notice).toBe('LibreOffice can break lines and pages at other places.');
        expect(state.noticeHeight).toBeGreaterThan(0);
        expect(state.noticeHeight).toBeLessThan(56);
        expect(state.frameCount).toBe(1);
        expect(state.sandbox).toBe('allow-same-origin');
        expect(state.visibleText).toContain('Case 1.1');
    });

    it('switches visible ODT content when the preview page changes', async function () {
        await openPreviewFor('odt', this);
        const firstPage = await getDocxPageState();

        expect(firstPage.pageCount).toBeGreaterThan(1);
        expect(firstPage.pageNumber).toBe(1);

        await setPreviewPage(2);
        await browser.waitUntil(async () => {
            const state = await getDocxPageState();
            return state.pageNumber === 2 && state.visibleText !== firstPage.visibleText;
        }, {
            timeout: 5000,
            timeoutMsg: 'Expected ODT preview page 2 to show different visible content'
        });
        const secondPage = await getDocxPageState();
        expect(secondPage.visibleText).not.toBe('');
        expect(secondPage.frameCount).toBe(1);
        expect(secondPage.sectionCount).toBe(firstPage.sectionCount);
    });

    it('shows shared side navigation over the frame of an ODT preview', async function () {
        await openPreviewFor('odt', this);
        const firstPage = await getDocxPageState();

        expect(firstPage.pageCount).toBeGreaterThan(1);
        expect(firstPage.pageNumber).toBe(1);

        await hoverPreviewSide('right');
        await waitForSideNavButton('next', 'Expected ODT next page button to become visible on right hover');

        const nextButton = await browser.$('.pem-pandoc-paged-preview-side-nav.is-right');
        await nextButton.click();
        await browser.waitUntil(async () => {
            const state = await getDocxPageState();
            return state.pageNumber === 2 && state.visibleText !== firstPage.visibleText;
        }, {
            timeout: 5000,
            timeoutMsg: 'Expected ODT next page button to show page 2'
        });
    });

    it('does not clip the text lines of an ODT preview across page boundaries', async function () {
        await openPreviewFor('odt', this);
        const { pageCount } = await getDocxPageState();

        expect(pageCount).toBeGreaterThan(2);
        for (const pageNumber of [1, 2, pageCount]) {
            await setPreviewPage(pageNumber);
            await browser.waitUntil(async () => (await getDocxPageState()).pageNumber === pageNumber, {
                timeout: 5000,
                timeoutMsg: `Expected ODT preview to switch to page ${pageNumber} before clip inspection`
            });
            const state = await getDocxPageState();
            if (state.visibleText === '' || state.clippedLines.length > 0) {
                throw new Error(`Expected ODT page ${pageNumber} to show whole text lines.\n${JSON.stringify(state, null, 2)}`);
            }
        }
    });

    it('keeps side page navigation pinned to the frame and uses SVG buttons', async function () {
        await openPreviewFor('docx', this);
        await waitForPageShape('docx');

        await hoverPreviewSide('left');
        let state = await getSideNavState();
        expect(state.pageCount).toBeGreaterThan(1);
        expect(state.previous.disabled).toBe(true);
        expect(state.previous.opacity).toBe('0');
        expect(state.next.svgCount).toBe(1);
        expect(state.next.text).toBe('');
        expect(state.previous.svgCount).toBe(1);
        expect(state.previous.text).toBe('');

        await hoverPreviewSide('right');
        await waitForSideNavButton('next', 'Expected next page button to become visible on right hover');
        state = await getSideNavState();
        expect(state.next.disabled).toBe(false);
        expect(state.next.pointerEvents).toBe('auto');

        await setPreviewPage(state.pageCount);
        await hoverPreviewSide('right');
        await browser.waitUntil(async () => {
            const nextState = await getSideNavState();
            return nextState.next.disabled && nextState.next.opacity === '0';
        }, {
            timeout: 1000,
            timeoutMsg: 'Expected next page button to hide on the last page'
        });
        state = await getSideNavState();
        expect(state.next.disabled).toBe(true);
        expect(state.next.opacity).toBe('0');

        await hoverPreviewSide('left');
        await waitForSideNavButton('previous', 'Expected previous page button to become visible on left hover');
        state = await getSideNavState();
        expect(state.previous.disabled).toBe(false);
        expect(state.previous.pointerEvents).toBe('auto');

        const pinned = await scrollPreviewViewportHorizontally();
        expect(pinned.viewportScrollLeft).toBeGreaterThanOrEqual(0);
        expect(Math.abs(pinned.previous.rect.left - (pinned.viewportRect.left + 8))).toBeLessThan(3);
        expect(Math.abs(pinned.next.rect.right - (pinned.viewportRect.right - 8))).toBeLessThan(3);
    });

    it('lets Obsidian show a PDF file of the vault after a PDF preview', async function () {
        await openPreviewFor('pdf', this);
        await waitForPageShape('pdf');
        // The PDF viewer of Obsidian fails once a second pdf.js has set this.
        expect(await browser.execute(() => 'pdfjsWorker' in window)).toBe(false);
        await closePandocExportModal();

        const pdfPath = join(outputDir, 'vault.pdf');
        execFileSync(getPandocPath() ?? 'pandoc', ['-f', 'markdown', '-o', pdfPath, '--pdf-engine=pdflatex'], {
            input: '# A PDF file of the vault\n\nShown by Obsidian itself.\n'
        });
        await createOrReplaceBinaryFile(vaultPdfPath, (await readFile(pdfPath)).toString('base64'));
        await browser.waitUntil(() => browser.execute((path: string) => {
            // @ts-ignore
            return Boolean(app.vault.getAbstractFileByPath(path));
        }, vaultPdfPath), { timeout: 10000, timeoutMsg: 'Expected the vault to know the PDF file' });
        await openFileInActiveLeaf(vaultPdfPath);

        await browser.waitUntil(async () => /Shown\s*by\s*Obsidian\s*itself/.test(await getObsidianPdfText()), {
            timeout: 30000,
            interval: 500,
            timeoutMsg: 'Expected the PDF viewer of Obsidian to show the text of the file'
        });
        await openFileInActiveLeaf(vaultNotePath);
    });

    it('shows an EPUB file in a frame without scripts, with its styles, image, table, formula and footnote', async function () {
        await openPreviewFor('epub', this);
        const book = await readArchiveFrame();

        expect(await browser.$(archiveFrameSelector).getAttribute('sandbox')).toBe('');
        expect(book.headings).toEqual(expect.arrayContaining(['First chapter', 'Second chapter']));
        // The style sheet of Pandoc for EPUB: three lines above a heading, where a browser has two thirds of one.
        expect(book.headingMargin).toBe('96px');
        expect(book.imageWidth).toBeGreaterThan(0);
        expect(book.cells).toEqual(['a', '1']);
        expect(book.hasMath).toBe(true);
        expect(book.text).toContain('The text of the footnote.');
        expect(book.scrollTop).toBe(0);
    });

    it('follows the links of an EPUB preview within the book only', async function () {
        await openPreviewFor('epub', this);
        const windows = (await browser.getWindowHandles()).length;

        await clickInArchiveFrame('a[href^="https://example.com"]');
        await browser.pause(500);
        expect((await browser.getWindowHandles()).length).toBe(windows);
        expect((await readArchiveFrame()).headings).toContain('First chapter');

        await clickInArchiveFrame('a[href="#second-chapter"]');
        await browser.waitUntil(async () => (await readArchiveFrame()).scrollTop > 0, {
            timeout: 5000,
            timeoutMsg: 'Expected the link to the second chapter to scroll the book'
        });
    });

    it('shows all pages of chunked HTML one below the other', async function () {
        await openPreviewFor('chunkedhtml', this);
        const site = await readArchiveFrame();

        expect(site.headings).toEqual(expect.arrayContaining(['First chapter', 'Second chapter']));
        expect(site.imageWidth).toBeGreaterThan(0);
        expect(site.cells).toEqual(['a', '1']);
        expect(site.text).toContain('The text of the footnote.');
        expect(await browser.$('.pem-pandoc-flow-preview-notice').getText()).toContain('All pages, one below the other.');
    });

    it('renders PPTX preview using the slide aspect ratio without shrinking the render canvas first', async function () {
        const globals = await getWindowGlobals();
        await openPreviewFor('pptx', this);
        const state = await waitForPageShape('pptx');

        // The library of the preview sets about 70 globals while it works, and takes them away again.
        expect(await getNewWindowGlobals(globals)).toEqual([]);
        await browser.pause(500);
        expect(await getNewWindowGlobals(globals)).toEqual([]);
        expect(await browser.execute(() => String(window.FileReader))).toContain('[native code]');

        expect(state.pageCount).toBeGreaterThan(0);
        expect(state.page.ratio).toBeCloseTo(16 / 9, 1);
        expect(state.page.background).toBe('rgb(255, 255, 255)');
        expect(state.page.shadow).not.toBe('none');
        expect(state.canvas?.cssWidth).toBeGreaterThan(900);
        expect(state.canvas?.cssHeight).toBeGreaterThan(500);
        expect(state.canvas?.widthAttribute).toBeGreaterThanOrEqual(state.canvas?.cssWidth ?? 0);
    });
});

async function openPreviewFor(kind: PreviewKind, context: Mocha.Context): Promise<void> {
    const pandocPath = getPandocPath();
    if (!pandocPath) {
        context.skip();
        return;
    }
    if (kind === 'pdf' && !getPdfEnginePath()) {
        context.skip();
        return;
    }

    await rm(outputDir, { recursive: true, force: true });
    await mkdir(outputDir, { recursive: true });
    await createOrReplaceBinaryFile(vaultImagePath, embeddedPngBase64);
    await createOrReplaceFile(vaultNotePath, markdownForPreview(kind));
    await openFileInActiveLeaf(vaultNotePath);
    await waitForActiveFile(vaultNotePath);
    await configurePandocExport(pandocPath, kind);

    await executeCommandBySuffix('pandoc-export');
    await waitForExportModal();
    if (kind === 'markdown') {
        await waitForTextPreviewReady();
        return;
    }
    if (kind === 'revealjs') {
        await waitForFlowNoticeLayout();
        return;
    }
    if (kind === 'epub' || kind === 'chunkedhtml') {
        await waitForArchivePreviewReady();
        return;
    }
    await waitForPreviewReady(kind);
}

function markdownForPreview(kind: PreviewKind): string {
    if (kind === 'markdown') {
        return [
            '# Markdown text preview',
            '',
            ...Array.from({ length: 80 }, (_value, index) => [
                `## Warning ${index + 1}`,
                '',
                `This is Markdown preview line ${index + 1}. It should stay readable at the initial fitted zoom.`,
                ''
            ]).flat()
        ].join('\n');
    }

    if (kind === 'docx-unsafe') {
        // What a note of somebody else can do: a link which is a script, and markup where docx-preview
        // expects the code of a character. Both only set a property of the window.
        return [
            '# Preview safety',
            '',
            '[Script link](javascript:void(top.pemDocxLinkRan=1))',
            '',
            '[Web link](https://example.com/)',
            '',
            '```{=openxml}',
            '<w:p><w:r><w:sym w:font="Wingdings" w:char="41;&lt;img class=&quot;pem-docx-marker&quot; ' +
                'src=&quot;x&quot; onerror=&quot;top.pemDocxMarkerRan=1&quot;&gt;"/></w:r></w:p>',
            '```',
            '',
            'Text after the raw block.'
        ].join('\n');
    }

    if (kind === 'revealjs') {
        return ['# First slide', '', 'Text of the first slide.', '', '# Second slide', '', 'Text.'].join('\n');
    }

    if (kind === 'epub' || kind === 'chunkedhtml') {
        return [
            '# First chapter',
            '',
            'Text with a footnote.[^1] A formula: $e^{i\\pi} + 1 = 0$. See [the second chapter](#second-chapter)',
            'and [a site](https://example.com/).',
            '',
            `![[${vaultImagePath}]]`,
            '',
            '| Left | Right |',
            '|:-----|------:|',
            '| a    |     1 |',
            '',
            ...Array.from({ length: 60 }, (_value, index) => [`Paragraph ${index + 1} of the first chapter.`, '']).flat(),
            '# Second chapter',
            '',
            'More text.',
            '',
            '[^1]: The text of the footnote.'
        ].join('\n');
    }

    if (kind === 'pptx') {
        return [
            '# Preview page shape',
            '',
            'This paragraph should stay inside a slide.',
            '',
            `![[${vaultImagePath}]]`,
            '',
            'Second paragraph for text rendering.'
        ].join('\n');
    }

    if (kind === 'pdf') {
        return [
            '# PDF preview page shape',
            '',
            ...Array.from({ length: 8 }, (_value, index) => [
                `## Section ${index + 1}`,
                '',
                `This is PDF preview paragraph ${index + 1}. It should stay in the paginated preview framework.`,
                ''
            ]).flat()
        ].join('\n');
    }

    if (kind === 'odt') {
        const repeatedLine = 'Natural ODT pagination must keep every rendered text line whole.';
        return [
            '# Case 1.1',
            '',
            ...Array.from({ length: 260 }, (_value, index) => `${index + 1}. ${repeatedLine}`)
        ].join('\n');
    }

    return [
        '# Preview page shape',
        '',
        `![[${vaultImagePath}]]`,
        '',
        ...Array.from({ length: 90 }, (_value, index) => [
            `## Section ${index + 1}`,
            '',
            `This is paragraph ${index + 1}. It should flow across real preview pages rather than stretching one page.`,
            ''
        ]).flat()
    ].join('\n');
}

function getPandocPath(): string | undefined {
    try {
        const pandocPath = execFileSync('which', ['pandoc'], { encoding: 'utf8' }).trim();
        execFileSync(pandocPath, ['--version'], { stdio: 'ignore' });
        return pandocPath;
    } catch {
        return undefined;
    }
}

function getPdfEnginePath(): string | undefined {
    try {
        const enginePath = execFileSync('which', ['pdflatex'], { encoding: 'utf8' }).trim();
        execFileSync(enginePath, ['--version'], { stdio: 'ignore' });
        return enginePath;
    } catch {
        return undefined;
    }
}

async function configurePandocExport(pandocPath: string, kind: PreviewKind): Promise<void> {
    await browser.execute(async (
        executable: string,
        folder: string,
        profileId: string,
        toFormat: string,
        extension: string
    ) => {
        // @ts-ignore
        const plugin = app.plugins.plugins['pandoc-extended-markdown'];
        if (!plugin?.settings) {
            throw new Error('Pandoc Extended Markdown plugin did not load.');
        }

        const previous = plugin.settings.pandocExport ?? {};
        const extraArgs = toFormat === 'pdf' ? ['--pdf-engine=pdflatex'] : undefined;
        plugin.settings.pandocExport = {
            ...previous,
            enabled: true,
            pandocPath: executable,
            defaultOutputFolderMode: 'custom',
            customOutputFolder: folder,
            lastOutputFolder: folder,
            lastExportProfileId: profileId,
            showOverwriteConfirmation: false,
            afterExport: 'message',
            preview: {
                ...(previous.preview ?? {}),
                enabled: true,
                debounceMs: 250
            },
            profiles: [{
                id: profileId,
                name: `E2E ${toFormat.toUpperCase()} page preview`,
                type: 'pandoc',
                from: 'markdown+wikilinks_title_after_pipe',
                to: toFormat,
                extension,
                standalone: false,
                luaFilters: [
                    '${luaFilterDir}/FencedDivExtendedSyntax.lua',
                    '${luaFilterDir}/CustomLabelList.lua'
                ],
                resourcePaths: [
                    '${currentDir}',
                    '${attachmentFolderPath}',
                    '${vaultDir}'
                ],
                ...(extraArgs ? { extraArgs } : {})
            }]
        };

        await plugin.saveSettings();
    }, pandocPath, outputDir, `${profileBaseId}-${kind}`, toFormatForPreview(kind), extensionForPreview(kind));
}

function toFormatForPreview(kind: PreviewKind): string {
    if (kind === 'docx-unsafe') return 'docx';
    return kind === 'markdown' ? 'commonmark' : kind;
}

function extensionForPreview(kind: PreviewKind): string {
    if (kind === 'revealjs' || kind === 'chunkedhtml') return '.html';
    return kind === 'markdown' ? '.md' : `.${toFormatForPreview(kind)}`;
}

async function waitForArchivePreviewReady(): Promise<void> {
    const readStatus = () => browser.execute(() => document.querySelector('.pem-pandoc-preview-status')?.textContent ?? '');
    try {
        await browser.waitUntil(async () => await readStatus() === 'Preview ready' &&
            await browser.$(archiveFrameSelector).isExisting() &&
            (await readArchiveFrame()).headings.length > 0, {
            timeout: 30000,
            interval: 500
        });
    } catch (error) {
        const pane = await browser.execute(() => document.querySelector('.pem-pandoc-preview-pane')?.textContent?.slice(0, 600) ?? '');
        throw new Error(`Expected the preview to show the documents of the archive in a frame.\n${await readStatus()}\n${pane}`, {
            cause: error
        });
    }
}

/** Reads the frame through WebDriver: the page of the plugin cannot, as the frame has another origin. */
async function readArchiveFrame(): Promise<ArchiveFrameState> {
    await browser.switchFrame(await browser.$(archiveFrameSelector));
    try {
        return await browser.execute(() => {
            const heading = document.querySelector('h1:not(.title)');
            return {
                headings: Array.from(document.querySelectorAll('h1'), ({ textContent }) => textContent?.trim() ?? ''),
                headingMargin: heading ? window.getComputedStyle(heading).marginTop : '',
                imageWidth: document.querySelector('img')?.naturalWidth ?? 0,
                cells: Array.from(document.querySelectorAll('td'), ({ textContent }) => textContent?.trim() ?? ''),
                hasMath: Boolean(document.querySelector('math')),
                text: document.body.textContent ?? '',
                scrollTop: document.scrollingElement?.scrollTop ?? 0
            };
        });
    } finally {
        await browser.switchFrame(null);
    }
}

async function clickInArchiveFrame(selector: string): Promise<void> {
    await browser.switchFrame(await browser.$(archiveFrameSelector));
    try {
        await browser.$(selector).click();
    } finally {
        await browser.switchFrame(null);
    }
}

async function getObsidianPdfText(): Promise<string> {
    return browser.execute(() => Array.from(
        document.querySelectorAll('.workspace-leaf-content[data-type="pdf"] .textLayer'),
        ({ textContent }) => textContent ?? ''
    ).join('\n'));
}

async function getWindowGlobals(): Promise<string[]> {
    return browser.execute(() => Object.getOwnPropertyNames(window));
}

async function getNewWindowGlobals(before: string[]): Promise<string[]> {
    return browser.execute((known: string[]) => Object.getOwnPropertyNames(window).filter(name => !known.includes(name)), before);
}

async function waitForPreviewReady(kind: PreviewKind): Promise<void> {
    try {
        await browser.waitUntil(async () => {
            const state = await getPageShapeState(kind);
            return state.status === 'Preview ready' &&
                state.pageCount > 0 &&
                state.page.width > 100 &&
                state.page.height > 100;
        }, {
            timeout: 30000,
            interval: 500,
            timeoutMsg: `Expected ${kind} preview to render a page shape`
        });
    } catch (error) {
        const state = await getPageShapeState(kind);
        throw new Error(`Expected ${kind} preview to render a page shape.\n${JSON.stringify(state, null, 2)}`, {
            cause: error
        });
    }
}

async function waitForTextPreviewReady(): Promise<void> {
    await browser.waitUntil(async () => {
        const state = await getNonPagedTextPreviewState();
        return state.flowPreviewCount === 1 && state.text.includes('Markdown text preview');
    }, {
        timeout: 30000,
        interval: 500,
        timeoutMsg: 'Expected Markdown text preview to render'
    });
}

async function waitForPageShape(kind: PreviewKind): Promise<PageShapeState> {
    try {
        await waitForPreviewReady(kind);
        return await getPageShapeState(kind);
    } catch (error) {
        const state = await getPageShapeState(kind);
        throw new Error(`Expected ${kind} page preview shape.\n${JSON.stringify(state, null, 2)}`, {
            cause: error
        });
    }
}

async function waitForNonPagedTextPreview(): Promise<NonPagedTextPreviewState> {
    try {
        await browser.waitUntil(async () => {
            const state = await getNonPagedTextPreviewState();
            return (
                state.flowPreviewCount === 1 &&
                state.pagedPreviewCount === 0 &&
                state.pageControlCount === 0 &&
                state.sideNavButtonCount === 0 &&
                state.zoomInputCount === 0 &&
                !state.overflowsX &&
                state.canScrollY
            );
        }, {
            timeout: 5000,
            interval: 250,
            timeoutMsg: 'Expected Markdown text preview to render without page controls'
        });
    } catch (error) {
        const state = await getNonPagedTextPreviewState();
        throw new Error(`Expected Markdown text preview to render without page controls.\n${JSON.stringify(state, null, 2)}`, {
            cause: error
        });
    }

    return getNonPagedTextPreviewState();
}

async function waitForFlowNoticeLayout(): Promise<FlowNoticeLayoutState> {
    try {
        await browser.waitUntil(async () => {
            const state = await getFlowNoticeLayoutState();
            return (
                state.status === 'Preview ready' &&
                state.flowPreviewCount === 1 &&
                state.pagedPreviewCount === 0 &&
                state.frameCount === 1 &&
                state.noticeHeight > 0 &&
                state.noticeHeight < 56 &&
                state.bodyHeight > state.paneHeight * 0.65 &&
                state.viewportHeight > state.flowPreviewHeight - state.noticeHeight - 40 &&
                state.viewportGap <= 12 &&
                state.frameTopGap <= 2 &&
                state.legacyPaneNoticeCount === 0
            );
        }, {
            timeout: 30000,
            interval: 500,
            timeoutMsg: 'Expected the notice to stay compact above the unpaged preview'
        });
    } catch (error) {
        const state = await getFlowNoticeLayoutState();
        throw new Error(`Expected compact notice layout.\n${JSON.stringify(state, null, 2)}`, {
            cause: error
        });
    }

    return getFlowNoticeLayoutState();
}

async function getNonPagedTextPreviewState(): Promise<NonPagedTextPreviewState> {
    return browser.execute(() => {
        const flowPreview = document.querySelector<HTMLElement>('.pem-pandoc-flow-preview');
        const flowViewport = document.querySelector<HTMLElement>('.pem-pandoc-flow-preview-viewport');
        const previewBody = document.querySelector<HTMLElement>('.pem-pandoc-preview-body');
        const flowCanScrollY = flowViewport ? flowViewport.scrollHeight > flowViewport.clientHeight + 2 : false;
        const bodyCanScrollY = previewBody ? previewBody.scrollHeight > previewBody.clientHeight + 2 : false;
        return {
            flowPreviewCount: document.querySelectorAll('.pem-pandoc-flow-preview').length,
            pagedPreviewCount: document.querySelectorAll('.pem-pandoc-paged-preview').length,
            pageControlCount: document.querySelectorAll('.pem-pandoc-paged-preview-page-controls').length,
            sideNavButtonCount: document.querySelectorAll('.pem-pandoc-paged-preview-side-nav').length,
            zoomInputCount: document.querySelectorAll('.pem-pandoc-paged-preview-zoom-value').length,
            overflowsX: flowViewport ? flowViewport.scrollWidth > flowViewport.clientWidth + 2 : false,
            canScrollY: flowCanScrollY || bodyCanScrollY,
            flowCanScrollY,
            bodyCanScrollY,
            text: flowPreview?.textContent ?? '',
            html: document.querySelector('.pem-pandoc-preview-body')?.innerHTML.slice(0, 2000) ?? ''
        };
    });
}

async function getFlowNoticeLayoutState(): Promise<FlowNoticeLayoutState> {
    return browser.execute(() => {
        const pane = document.querySelector<HTMLElement>('.pem-pandoc-preview-pane');
        const header = document.querySelector<HTMLElement>('.pem-pandoc-preview-header');
        const flowPreview = document.querySelector<HTMLElement>('.pem-pandoc-flow-preview');
        const notice = document.querySelector<HTMLElement>('.pem-pandoc-flow-preview-notice');
        const viewport = document.querySelector<HTMLElement>('.pem-pandoc-flow-preview-viewport');
        const body = document.querySelector<HTMLElement>('.pem-pandoc-preview-body');
        const frame = document.querySelector<HTMLElement>('.pem-pandoc-flow-preview-frame');
        const paneRect = pane?.getBoundingClientRect();
        const headerRect = header?.getBoundingClientRect();
        const flowPreviewRect = flowPreview?.getBoundingClientRect();
        const noticeRect = notice?.getBoundingClientRect();
        const viewportRect = viewport?.getBoundingClientRect();
        const bodyRect = body?.getBoundingClientRect();
        const frameRect = frame?.getBoundingClientRect();

        return {
            status: document.querySelector('.pem-pandoc-preview-status')?.textContent ?? '',
            noticeText: notice?.textContent ?? '',
            noticeHeight: noticeRect?.height ?? 0,
            headerHeight: headerRect?.height ?? 0,
            bodyHeight: bodyRect?.height ?? 0,
            paneHeight: paneRect?.height ?? 0,
            flowPreviewHeight: flowPreviewRect?.height ?? 0,
            viewportHeight: viewportRect?.height ?? 0,
            viewportGap: noticeRect && viewportRect ? Math.round((viewportRect.top - noticeRect.bottom) * 100) / 100 : 0,
            frameTopGap: viewportRect && frameRect ? Math.round((frameRect.top - viewportRect.top) * 100) / 100 : 0,
            flowPreviewCount: document.querySelectorAll('.pem-pandoc-flow-preview').length,
            pagedPreviewCount: document.querySelectorAll('.pem-pandoc-paged-preview').length,
            frameCount: document.querySelectorAll('.pem-pandoc-flow-preview-frame').length,
            legacyPaneNoticeCount: document.querySelectorAll('.pem-pandoc-preview-fallback-notice').length,
            html: pane?.outerHTML.slice(0, 3000) ?? ''
        };
    });
}

async function getPreviewFrameworkState(): Promise<PreviewFrameworkState> {
    return browser.execute(() => {
        const pane = document.querySelector<HTMLElement>('.pem-pandoc-preview-pane');
        const body = document.querySelector<HTMLElement>('.pem-pandoc-preview-body');
        const paneRect = pane?.getBoundingClientRect();
        const bodyRect = body?.getBoundingClientRect();

        return {
            bodyHeight: bodyRect?.height ?? 0,
            paneHeight: paneRect?.height ?? 0,
            flowPreviewCount: document.querySelectorAll('.pem-pandoc-flow-preview').length,
            pagedPreviewCount: document.querySelectorAll('.pem-pandoc-paged-preview').length,
            fallbackNoticeCount: document.querySelectorAll('.pem-pandoc-flow-preview-notice').length +
                document.querySelectorAll('.pem-pandoc-preview-fallback-notice').length,
            html: pane?.outerHTML.slice(0, 2000) ?? ''
        };
    });
}

async function getPageShapeState(kind: PreviewKind): Promise<PageShapeState> {
    return browser.execute((previewKind: PreviewKind) => {
        const status = document.querySelector('.pem-pandoc-preview-status')?.textContent ?? '';

        if (previewKind === 'docx' || previewKind === 'docx-unsafe' || previewKind === 'odt') {
            // One page element shows all pages, one after the other.
            const pages = Array.from(document.querySelectorAll<HTMLElement>('.pem-pandoc-docx-page-shell'));
            const total = document.querySelector('.pem-pandoc-paged-preview-page-total')?.textContent ?? '';
            return {
                ...shapeState(status, pages, '', docxContentState(pages)),
                pageCount: pages.length === 1 ? Number.parseInt(total.replace(/\D+/g, '') || '0', 10) : 0
            };
        }

        if (previewKind === 'pdf') {
            const pages = Array.from(document.querySelectorAll<HTMLElement>('.pem-pandoc-pdf-page'));
            return shapeState(status, pages);
        }

        const pages = Array.from(document.querySelectorAll<HTMLElement>('.pem-pandoc-pptx-page-shell'));
        const canvas = document.querySelector<HTMLCanvasElement>('.pem-pandoc-pptx-canvas');
        const canvasStyle = canvas ? window.getComputedStyle(canvas) : undefined;
        return {
            ...shapeState(status, pages),
            canvas: canvas && canvasStyle ? {
                cssWidth: Number.parseFloat(canvasStyle.width),
                cssHeight: Number.parseFloat(canvasStyle.height),
                widthAttribute: canvas.width,
                heightAttribute: canvas.height,
                transform: canvasStyle.transform
            } : undefined
        };

        function shapeState(
            currentStatus: string,
            elements: HTMLElement[],
            html = '',
            content?: PageShapeState['content']
        ): PageShapeState {
            const visibleElements = elements.filter(isVisiblePage);
            const element = visibleElements[0] ?? elements[0];
            const rect = element?.getBoundingClientRect();
            const elementWindow = element?.ownerDocument.defaultView ?? window;
            const style = element ? elementWindow.getComputedStyle(element) : undefined;
            return {
                status: currentStatus,
                pageCount: elements.length,
                visiblePageCount: visibleElements.length,
                page: {
                    width: rect?.width ?? 0,
                    height: rect?.height ?? 0,
                    ratio: rect && rect.height > 0 ? rect.width / rect.height : 0,
                    background: style?.backgroundColor ?? '',
                    shadow: style?.boxShadow ?? ''
                },
                content,
                html: html || document.querySelector('.pem-pandoc-preview-body')?.innerHTML.slice(0, 2000) || ''
            };
        }

        function isVisiblePage(element: HTMLElement): boolean {
            const rect = element.getBoundingClientRect();
            const style = (element.ownerDocument.defaultView ?? window).getComputedStyle(element);
            return !element.hidden && style.display !== 'none' && rect.width > 0 && rect.height > 0;
        }

        function docxContentState(pages: HTMLElement[]): PageShapeState['content'] {
            const page = pages.find(isVisiblePage) ?? pages[0];
            const viewport = page?.querySelector<HTMLElement>('.pem-pandoc-docx-page-viewport');
            if (!page || !viewport) return undefined;

            const pageRect = page.getBoundingClientRect();
            const viewportRect = viewport.getBoundingClientRect();
            return {
                leftInset: viewportRect.left - pageRect.left,
                topInset: viewportRect.top - pageRect.top,
                background: window.getComputedStyle(viewport).backgroundColor
            };
        }
    }, kind);
}

async function getDocxPageState(): Promise<DocxPageState> {
    return browser.execute(() => {
        const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>('iframe.pem-pandoc-docx-frame'));
        const frame = frames[0];
        const frameDocument = frame?.contentDocument;
        const viewport = frame?.parentElement;
        const notice = document.querySelector<HTMLElement>('.pem-pandoc-paged-preview-notice');
        const total = document.querySelector('.pem-pandoc-paged-preview-page-total')?.textContent ?? '';
        const pageInput = document.querySelector<HTMLInputElement>('.pem-pandoc-paged-preview-page-controls input');
        const lines = frameDocument && viewport ? visibleLines(frame, frameDocument, viewport) : [];

        return {
            pageCount: Number.parseInt(total.replace(/\D+/g, '') || '0', 10),
            pageNumber: Number.parseInt(pageInput?.value ?? '0', 10),
            frameCount: frames.length,
            sandbox: frame?.getAttribute('sandbox') ?? '',
            sectionCount: frameDocument?.querySelectorAll('section.pem-pandoc-docx').length ?? 0,
            leakedElementCount: document.querySelectorAll(
                '.pem-pandoc-preview-pane section, .pem-pandoc-preview-pane style, .pem-pandoc-preview-pane a'
            ).length,
            notice: notice?.textContent ?? '',
            noticeHeight: notice?.getBoundingClientRect().height ?? 0,
            visibleText: lines.map(line => line.text).join(' ').replace(/\s+/g, ' ').slice(0, 500),
            clippedLines: lines.filter(line => line.top < line.pageTop - 0.5 || line.bottom > line.pageBottom + 0.5)
                .slice(0, 10)
        };

        /** The lines of text which are in the part of the document which the page shows. */
        function visibleLines(
            previewFrame: HTMLIFrameElement,
            previewDocument: Document,
            pageViewport: HTMLElement
        ): DocxPageState['clippedLines'] {
            // The frame is moved up and to the left by the place of the page in its document.
            const moved = new DOMMatrixReadOnly(window.getComputedStyle(previewFrame).transform);
            const pageTop = -moved.m42;
            const pageBottom = pageTop + Number.parseFloat(pageViewport.style.height);
            const walker = previewDocument.createTreeWalker(previewDocument.body, NodeFilter.SHOW_TEXT);
            const found: DocxPageState['clippedLines'] = [];
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                const text = node.textContent?.trim() ?? '';
                if (!text || node.parentElement?.closest('style')) continue;
                const range = previewDocument.createRange();
                range.selectNodeContents(node);
                for (const rect of Array.from(range.getClientRects())) {
                    if (rect.width <= 1 || rect.height <= 3) continue;
                    if (rect.bottom <= pageTop + 0.5 || rect.top >= pageBottom - 0.5) continue;
                    found.push({
                        text: text.slice(0, 80),
                        top: Math.round(rect.top * 100) / 100,
                        bottom: Math.round(rect.bottom * 100) / 100,
                        pageTop,
                        pageBottom
                    });
                }
            }
            return found;
        }
    });
}

async function getDocxSafetyState(): Promise<DocxSafetyState> {
    return browser.executeAsync((done: (state: DocxSafetyState) => void) => {
        const frame = document.querySelector<HTMLIFrameElement>('iframe.pem-pandoc-docx-frame');
        const frameDocument = frame?.contentDocument;
        if (!frame || !frameDocument) throw new Error('The frame of the DOCX preview was not found.');

        // What the sandbox has to stop, also if markup of a file should get into the frame.
        const probe = frameDocument.createElement('div');
        probe.innerHTML = '<img src="x" onerror="top.pemDocxProbeRan=1">';
        frameDocument.body.appendChild(probe);

        // Handlers of images which do not load run a moment later.
        window.setTimeout(() => {
            const flags = window as unknown as Record<string, unknown>;
            const symbol = Array.from(frameDocument.querySelectorAll<HTMLElement>('span'))
                .find(span => span.style.fontFamily.includes('Wingdings'));
            done({
                sandbox: frame.getAttribute('sandbox') ?? '',
                links: Array.from(frameDocument.querySelectorAll('a')).map(link => ({
                    text: link.textContent ?? '',
                    href: link.getAttribute('href')
                })),
                markerElementCount: document.querySelectorAll('.pem-docx-marker').length +
                    frameDocument.querySelectorAll('.pem-docx-marker').length,
                markerInFrameMarkup: frameDocument.body.innerHTML.includes('pem-docx-marker'),
                symbolText: symbol?.textContent ?? '',
                ranHandlers: ['pemDocxLinkRan', 'pemDocxMarkerRan', 'pemDocxProbeRan'].filter(name => name in flags),
                pointerEvents: window.getComputedStyle(frame).pointerEvents
            });
        }, 1000);
    });
}

async function setPreviewPage(pageNumber: number): Promise<void> {
    await browser.execute((nextPage: number) => {
        const input = document.querySelector<HTMLInputElement>('.pem-pandoc-paged-preview-page-controls input');
        if (!input) {
            throw new Error('Preview page input was not found.');
        }
        input.value = String(nextPage);
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }, pageNumber);
}

async function hoverPreviewSide(side: 'left' | 'right'): Promise<void> {
    await browser.execute((targetSide: 'left' | 'right') => {
        const host = currentPagedPreview();
        const zoneEl = host?.querySelector<HTMLElement>(
            `.pem-pandoc-paged-preview-side-nav-zone.is-${targetSide}`
        );
        const viewport = host?.querySelector<HTMLElement>('.pem-pandoc-paged-preview-viewport-shell');
        if (!zoneEl || !viewport) return;

        const rect = zoneEl.getBoundingClientRect();
        const eventInit = {
            bubbles: true,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2
        };
        zoneEl.dispatchEvent(new PointerEvent('pointerenter', eventInit));
        zoneEl.dispatchEvent(new MouseEvent('mouseenter', eventInit));
        zoneEl.dispatchEvent(new MouseEvent('mousemove', eventInit));
        viewport.dispatchEvent(new MouseEvent('mousemove', eventInit));
        host?.classList.toggle('is-hovering-left', targetSide === 'left');
        host?.classList.toggle('is-hovering-right', targetSide === 'right');
        const previous = host?.querySelector<HTMLButtonElement>('.pem-pandoc-paged-preview-side-nav.is-left');
        const next = host?.querySelector<HTMLButtonElement>('.pem-pandoc-paged-preview-side-nav.is-right');
        if (previous) previous.style.opacity = targetSide === 'left' && !previous.disabled ? '0.42' : '';
        if (next) next.style.opacity = targetSide === 'right' && !next.disabled ? '0.42' : '';

        function currentPagedPreview(): HTMLElement | undefined {
            const visible = Array.from(document.querySelectorAll<HTMLElement>('.pem-pandoc-paged-preview'))
                .filter(element => {
                    const rect = element.getBoundingClientRect();
                    return rect.width > 0 && rect.height > 0;
                });
            return visible.find(hasMultiplePages) ?? visible.pop();
        }

        function hasMultiplePages(element: HTMLElement): boolean {
            const total = element.closest<HTMLElement>('.pem-pandoc-preview-pane')
                ?.querySelector<HTMLElement>('.pem-pandoc-paged-preview-page-total');
            return Number.parseInt(total?.textContent?.replace(/\D+/g, '') ?? '1', 10) > 1;
        }
    }, side);
}

async function waitForSideNavButton(
    button: 'previous' | 'next',
    message: string
): Promise<void> {
    try {
        await browser.waitUntil(async () => {
            const state = await getSideNavState();
            const target = state[button];
            return !target.disabled && target.pointerEvents === 'auto';
        }, {
            timeout: 1000,
            timeoutMsg: message
        });
    } catch (error) {
        const state = await getSideNavState();
        throw new Error(`${message}.\n${JSON.stringify(state, null, 2)}`, {
            cause: error
        });
    }
}

async function getSideNavState(): Promise<SideNavState> {
    return browser.execute(() => {
        const host = currentPagedPreview();
        const viewport = host?.querySelector<HTMLElement>('.pem-pandoc-paged-preview-viewport-shell');
        const scrollViewport = host?.querySelector<HTMLElement>('.pem-pandoc-paged-preview-viewport');
        const previous = host?.querySelector<HTMLButtonElement>('.pem-pandoc-paged-preview-side-nav.is-left');
        const next = host?.querySelector<HTMLButtonElement>('.pem-pandoc-paged-preview-side-nav.is-right');
        const total = host?.closest<HTMLElement>('.pem-pandoc-preview-pane')
            ?.querySelector<HTMLElement>('.pem-pandoc-paged-preview-page-total');

        if (!host || !viewport || !scrollViewport || !previous || !next) {
            throw new Error('Preview side navigation was not found.');
        }

        return {
            pageCount: Number.parseInt(total?.textContent?.replace(/\D+/g, '') ?? '1', 10),
            hostClass: host.className,
            hostRect: rectState(host.getBoundingClientRect()),
            viewportRect: rectState(viewport.getBoundingClientRect()),
            viewportScrollLeft: scrollViewport.scrollLeft,
            previous: buttonState(previous),
            next: buttonState(next)
        };

        function buttonState(button: HTMLButtonElement): SideNavButtonState {
            const style = window.getComputedStyle(button);
            return {
                disabled: button.disabled,
                opacity: style.opacity,
                pointerEvents: style.pointerEvents,
                rect: rectState(button.getBoundingClientRect()),
                svgCount: button.querySelectorAll('svg').length,
                text: button.textContent ?? ''
            };
        }

        function rectState(rect: DOMRect): RectState {
            return {
                left: rect.left,
                right: rect.right,
                width: rect.width
            };
        }

        function currentPagedPreview(): HTMLElement | undefined {
            const visible = Array.from(document.querySelectorAll<HTMLElement>('.pem-pandoc-paged-preview'))
                .filter(element => {
                    const rect = element.getBoundingClientRect();
                    return rect.width > 0 && rect.height > 0;
                });
            return visible.find(hasMultiplePages) ?? visible.pop();
        }

        function hasMultiplePages(element: HTMLElement): boolean {
            const total = element.closest<HTMLElement>('.pem-pandoc-preview-pane')
                ?.querySelector<HTMLElement>('.pem-pandoc-paged-preview-page-total');
            return Number.parseInt(total?.textContent?.replace(/\D+/g, '') ?? '1', 10) > 1;
        }
    });
}

async function scrollPreviewViewportHorizontally(): Promise<SideNavState> {
    await browser.execute(() => {
        const viewport = document.querySelector<HTMLElement>('.pem-pandoc-paged-preview-viewport');
        if (!viewport) {
            throw new Error('Preview scroll viewport was not found.');
        }
        viewport.scrollLeft = viewport.scrollWidth;
    });
    return getSideNavState();
}

async function waitForPreviewFit(): Promise<PreviewFitState> {
    try {
        await browser.waitUntil(async () => {
            const state = await getPreviewFitState();
            return state.zoomValue === '100%' && !state.overflowsX && !state.overflowsY;
        }, {
            timeout: 5000,
            interval: 250,
            timeoutMsg: 'Expected initial 100% preview to fit inside the viewport'
        });
    } catch (error) {
        const state = await getPreviewFitState();
        throw new Error(`Expected initial 100% preview to fit inside the viewport.\n${JSON.stringify(state, null, 2)}`, {
            cause: error
        });
    }

    return getPreviewFitState();
}

async function getPreviewFitState(): Promise<PreviewFitState> {
    return browser.execute(() => {
        const host = document.querySelector<HTMLElement>('.pem-pandoc-paged-preview');
        const viewport = document.querySelector<HTMLElement>('.pem-pandoc-paged-preview-viewport');
        const zoomInput = document.querySelector<HTMLInputElement>('.pem-pandoc-paged-preview-zoom-value');
        if (!host || !viewport || !zoomInput) {
            throw new Error('Preview fit controls were not found.');
        }

        return {
            zoomValue: zoomInput.value,
            appliedZoom: host.style.getPropertyValue('--pem-pandoc-preview-zoom'),
            overflowsX: viewport.scrollWidth > viewport.clientWidth + 2,
            overflowsY: viewport.scrollHeight > viewport.clientHeight + 2,
            viewport: {
                clientWidth: viewport.clientWidth,
                clientHeight: viewport.clientHeight,
                scrollWidth: viewport.scrollWidth,
                scrollHeight: viewport.scrollHeight
            },
            html: document.querySelector('.pem-pandoc-preview-body')?.innerHTML.slice(0, 2000) ?? ''
        };
    });
}

async function executeCommandBySuffix(suffix: string): Promise<void> {
    await browser.execute(async (commandSuffix: string) => {
        // @ts-ignore
        const commands = app.commands.commands ?? {};
        const commandId = Object.keys(commands).find(id =>
            id === commandSuffix || id.endsWith(`:${commandSuffix}`)
        );
        if (!commandId) {
            throw new Error(`Command not registered: ${commandSuffix}`);
        }

        const command = commands[commandId];
        if (typeof command.callback === 'function') {
            await command.callback();
            return;
        }

        // @ts-ignore
        await app.commands.executeCommandById(commandId);
    }, suffix);
}

async function waitForActiveFile(path: string): Promise<void> {
    await browser.waitUntil(async () => {
        return browser.execute((filePath: string) => {
            // @ts-ignore
            return app.workspace.getActiveFile()?.path === filePath;
        }, path);
    }, {
        timeout: 5000,
        timeoutMsg: `Expected active file ${path}`
    });
}

async function waitForExportModal(): Promise<void> {
    await browser.waitUntil(async () => await hasExportModal(), {
        timeout: 5000,
        timeoutMsg: 'Expected Pandoc export modal to open'
    });
}

async function hasExportModal(): Promise<boolean> {
    return browser.execute(() => {
        return Array.from(document.querySelectorAll('.modal-title'))
            .some(title => title.textContent?.startsWith('Export “'));
    });
}

async function closePandocExportModal(): Promise<void> {
    await browser.execute(() => {
        const modalTitle = Array.from(document.querySelectorAll('.modal-title'))
            .find(title => title.textContent?.startsWith('Export “'));
        const modal = modalTitle?.closest('.modal');
        const closeButton = modal?.querySelector('.modal-close-button') as HTMLButtonElement | undefined;
        closeButton?.click();
    });
}

async function createOrReplaceBinaryFile(path: string, base64: string): Promise<void> {
    await browser.execute(async (filePath: string, data: string) => {
        const binary = Uint8Array.from(atob(data), char => char.charCodeAt(0));
        // @ts-ignore
        await app.vault.adapter.writeBinary(filePath, binary.buffer);
    }, path, base64);
}
