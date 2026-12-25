import { createListAutocompletionKeymap } from '../../../src/editor-extensions/listAutocompletion';
import { normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { createCommandView } from '../../helpers/codemirror';

describe('Syntax feature toggles', () => {
    it('does not continue disabled list syntax from Enter handling', () => {
        const settings = normalizeSettings({
            enableFancyLists: false
        });
        const keybindings = createListAutocompletionKeymap(settings);
        const enterHandler = keybindings.find(binding => binding.key === 'Enter');
        const view = createCommandView('A. Fancy item', 'A. Fancy item'.length);

        const handled = enterHandler?.run(view);

        expect(handled).toBe(false);
        expect(view.dispatch).not.toHaveBeenCalled();
    });
});
