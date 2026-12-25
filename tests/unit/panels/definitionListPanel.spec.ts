import { DefinitionListPanelModule } from '../../../src/views/panels/modules/DefinitionListPanelModule';
import { openPanel } from './panelHarness';

jest.mock('obsidian');

describe('DefinitionListPanelModule', () => {
    afterEach(() => jest.restoreAllMocks());

    it('shows the terms which the note shows', () => {
        const note = '| a |\n|---|\n| b |\n\n: Caption\n\n> Term\n> :   First\n>\n>     - Second\n\n```\nx\n: y\n```';
        const { click, setCursor, takeRendered } = openPanel(DefinitionListPanelModule, note);
        expect(takeRendered().sort()).toEqual(['First\n\n- Second', 'Term']);

        click('.pem-definition-list-view-definitions');
        expect(setCursor).toHaveBeenLastCalledWith({ line: 6, ch: 2 });
    });
});
