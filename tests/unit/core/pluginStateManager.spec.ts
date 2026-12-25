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
        const element = document.createElement('p');
        manager.markElementProcessed(element, 'key', true);
        expect(manager.incrementHashCounter(PATH)).toBe(1);
        expect(manager.incrementHashCounter(PATH)).toBe(2);
        expect(manager.isElementProcessed(element, 'key', PATH)).toBe(true);

        change(fixture);
        scan();
        expect(manager.isElementProcessed(element, 'key', PATH)).toBe(false);
        expect(manager.incrementHashCounter(PATH)).toBe(1);
    });

    it('forgets everything about notes when the plugin is unloaded', () => {
        const { manager, scan } = setUp();
        scan();
        const element = document.createElement('p');
        manager.markElementProcessed(element, 'key', true);
        manager.incrementHashCounter(PATH);
        manager.resetDocumentCounters(PATH);
        manager.clearAllStates();
        expect(manager.isElementProcessed(element, 'key', PATH)).toBe(true);
        expect(manager.incrementHashCounter(PATH)).toBe(1);
        expect(scan()).toBe(true);
    });
});
