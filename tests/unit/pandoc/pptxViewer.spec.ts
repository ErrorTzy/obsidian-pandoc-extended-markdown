import { expect, it, jest } from '@jest/globals';

import { loadPptxViewer } from '../../../src/pandoc/gui/obsidian/renderers/pptxRenderer';

jest.mock('pptxviewjs', () => {
    window.FileReader = class {} as never;
    return { PPTXViewer: class {} };
});

it('leaves the FileReader of Obsidian and other plugins alone', async () => {
    const original = window.FileReader;

    expect(await loadPptxViewer()).toHaveProperty('PPTXViewer');
    expect(window.FileReader).toBe(original);
});
