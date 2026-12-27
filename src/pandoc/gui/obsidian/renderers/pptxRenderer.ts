import { DEFAULT_PPTX_PAGE_SIZE, extractPptxPageSize } from './pageSizes';
import { applyPageSize } from './shared/pageStyle';
import { PreviewPager } from './shared/previewPager';
import type { PreviewRenderRequest } from './types';

/**
 * pptxviewjs keeps its classes in about 70 globals, such as `Logger` and `JSZip`, and reads them from the
 * window when it works. It sets these when it loads. `LibraryGlobals` finds them by itself.
 * It sets the following ones later, when it opens a file and draws. They hold the file.
 */
const WORKING_GLOBALS = [
    'currentProcessor', 'currentSlideData', 'currentZipData', 'extractedTheme',
    'debugChartData', 'lastProcessedChartData', 'performanceMonitor'
];
/**
 * Never on the window. `Chart` is the stub which the bundle has in place of chart.js, and which other
 * plugins must not take for it. Without it, the library draws a box with the title in place of a chart.
 */
const HIDDEN_GLOBALS = ['Chart'];

/**
 * Keeps the globals of the library off the window, where Obsidian and other plugins would find them,
 * except while the library works. Then it needs them, also the ones of earlier calls.
 */
class LibraryGlobals {
    /** What the library has put on the window so far. */
    private readonly own = new Map<string, PropertyDescriptor>();
    /** Names of the library which the window had from other code when the library began to work. */
    private foreign = new Set<string>();
    /** How many calls of the library run. */
    private users = 0;
    /** How many previews show a file. */
    private openFiles = 0;

    /** Imports the library, and takes off the window what this has put there. */
    async load<T>(importLibrary: () => Promise<T>): Promise<T> {
        const before = new Map(Object.getOwnPropertyNames(window).map(name => [name, describe(name)]));
        try {
            return await importLibrary();
        } finally {
            // The library runs in the same chain of microtasks, so whatever is new or different is its work.
            Object.getOwnPropertyNames(window).forEach(name => {
                const previous = before.get(name);
                if (!previous) this.takeOff(name);
                else if (!isSame(previous, describe(name))) Object.defineProperty(window, name, previous);
            });
            HIDDEN_GLOBALS.forEach(name => this.own.delete(name));
        }
    }

    /** Runs a call of the library with its globals. */
    async use<T>(call: () => T | Promise<T>): Promise<T> {
        if (this.users++ === 0) this.putOn();
        try {
            return await call();
        } finally {
            if (--this.users === 0) {
                [...this.own.keys(), ...WORKING_GLOBALS].forEach(name => this.takeOff(name));
                this.forgetClosedFile();
            }
        }
    }

    openFile(): void {
        this.openFiles++;
    }

    closeFile(): void {
        this.openFiles--;
        this.forgetClosedFile();
    }

    /** The working globals hold the last file. A call which still runs gives them back afterwards. */
    private forgetClosedFile(): void {
        if (this.openFiles === 0) WORKING_GLOBALS.forEach(name => this.own.delete(name));
    }

    private putOn(): void {
        this.foreign = new Set([...this.own.keys(), ...WORKING_GLOBALS].filter(name => describe(name)));
        this.own.forEach((descriptor, name) => {
            if (!this.foreign.has(name)) Object.defineProperty(window, name, descriptor);
        });
    }

    private takeOff(name: string): void {
        const descriptor = describe(name);
        if (!descriptor || this.foreign.has(name)) return;
        this.own.set(name, descriptor);
        Reflect.deleteProperty(window, name);
    }
}

const libraryGlobals = new LibraryGlobals();

export async function renderPptxPreview(request: PreviewRenderRequest): Promise<void> {
    const { PPTXViewer } = await loadPptxViewer();
    const data = await request.readBinary(request.artifact.filePath);
    const pageSize = extractPptxPageSize(data) ?? DEFAULT_PPTX_PAGE_SIZE;
    const viewer = new PPTXViewer({
        slideSizeMode: 'fit',
        autoRenderFirstSlide: false,
        // Otherwise it draws the first slide once more after 200 ms, for charts, and without its globals.
        autoChartRerenderDelayMs: 0
    });
    libraryGlobals.openFile();
    request.onDispose(() => {
        viewer.destroy();
        libraryGlobals.closeFile();
    });
    await libraryGlobals.use(() => viewer.loadFile(data));

    const pager = new PreviewPager(request, {
        pageLabel: 'Slide',
        onPageChange: slideIndex => {
            void renderSlide(slideIndex);
        }
    });
    const renderSlide = async (slideIndex: number) => {
        pager.stage.empty();
        const shell = pager.stage.createDiv({ cls: 'pem-pandoc-pptx-page-shell' });
        applyPageSize(shell, pageSize);
        const canvas = shell.createEl('canvas', { cls: 'pem-pandoc-pptx-canvas' });
        applyPageSize(canvas, pageSize);
        await libraryGlobals.use(() => viewer.render(canvas, { quality: 'high', slideIndex }));
    };
    pager.setPageCount(viewer.getSlideCount());
    pager.setPageSize(pageSize);

    await renderSlide(0);
}

/**
 * Loads the library without its globals. One of them is a class of its own in place of `FileReader`,
 * which Obsidian and other plugins need, and which the library itself needs to be the real one.
 */
export function loadPptxViewer(): Promise<typeof import('pptxviewjs')> {
    return libraryGlobals.load(() => import('pptxviewjs'));
}

function describe(name: string): PropertyDescriptor | undefined {
    return Object.getOwnPropertyDescriptor(window, name);
}

function isSame(one: PropertyDescriptor, other: PropertyDescriptor | undefined): boolean {
    return one.value === other?.value && one.get === other?.get && one.set === other?.set;
}
