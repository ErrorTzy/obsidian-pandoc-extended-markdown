import { WorkspaceLeaf } from 'obsidian';

import { PluginStateManager } from '../../../src/core/state/pluginStateManager';

const PATH = 'a.md';

describe('PluginStateManager', () => {
    function setUp() {
        const manager = new PluginStateManager();
        const state = { mode: 'preview', source: false };
        const view = { file: { path: PATH }, getState: () => state, getViewType: () => 'markdown' };
        const leaves = [{ view } as unknown as WorkspaceLeaf];
        return { manager, state, view, scan: () => manager.scanAllLeaves(leaves) };
    }

    it('tells whether a note or its mode has changed', () => {
        const { scan, state, view } = setUp();
        expect(scan()).toBe(true);
        expect(scan()).toBe(false);
        state.mode = 'source';
        expect(scan()).toBe(true);
        state.source = true;
        expect(scan()).toBe(true);
        view.file.path = 'b.md';
        expect(scan()).toBe(true);
        expect(scan()).toBe(false);
    });

    it.each<[string, (fixture: ReturnType<typeof setUp>) => void]>([
        ['its Reading view changes to the editor', ({ state }) => { state.mode = 'source'; }],
        ['it is opened instead of another note', ({ scan, view }) => {
            view.file.path = 'b.md';
            scan();
            view.file.path = PATH;
        }]
    ])('counts a note from its start again when %s', (_name, change) => {
        const fixture = setUp();
        const { manager, scan } = fixture;
        scan();
        expect(manager.incrementExampleCounter(PATH)).toBe(1);
        expect(manager.incrementExampleCounter(PATH)).toBe(2);

        change(fixture);
        scan();
        expect(manager.incrementExampleCounter(PATH)).toBe(1);
    });

    it('forgets a note which no view shows any more', () => {
        const { manager, scan, view } = setUp();
        const other = { view: { ...view, file: { path: PATH } } } as unknown as WorkspaceLeaf;
        manager.scanAllLeaves([other]);
        scan();
        const known = manager.getDocumentState(PATH);
        manager.scanAllLeaves([other]);
        expect(manager.getDocumentState(PATH)).toBe(known);

        manager.scanAllLeaves([]);
        expect(manager.getDocumentState(PATH)).not.toBe(known);
    });

    it('forgets everything about notes when the plugin is unloaded', () => {
        const { manager, scan } = setUp();
        scan();
        manager.incrementExampleCounter(PATH);
        manager.resetDocumentState(PATH);
        manager.clearAllStates();
        expect(manager.incrementExampleCounter(PATH)).toBe(1);
        expect(scan()).toBe(true);
    });
});
