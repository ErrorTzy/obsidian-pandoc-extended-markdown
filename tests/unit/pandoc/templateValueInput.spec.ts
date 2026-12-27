import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Modal } from 'obsidian';

import { buildTemplateVariableContext } from '../../../src/pandoc/core';
import {
    createTemplateValueInput,
    refreshTemplateDisplays
} from '../../../src/pandoc/gui/obsidian/modals/PandocTemplateValueInput';
import { addFieldTools } from '../../../src/pandoc/gui/obsidian/modals/fieldTools';
import { type } from './exportDialogFixture';
import { createDesktop } from './guiFixture';
import { moveToPopout } from './popoutFixture';

describe('a field for a value with variables', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        document.body.innerHTML = '';
    });

    it('removes its suggestions after the focus has left, but not if it is back', () => {
        const container = new Modal({} as never).contentEl;
        document.body.appendChild(container);
        const input = createTemplateValueInput(container, {
            placeholder: '',
            getValue: () => '',
            onInput: () => undefined,
            getTemplateContext: () => buildTemplateVariableContext({ currentDir: '/vault' } as never, {})
        });
        const names = () => Array.from(
            container.querySelectorAll('.pem-pandoc-variable-suggestion-name'), ({ textContent }) => textContent
        );
        input.focus();
        input.blur();
        input.focus();
        type(input, '$');
        jest.advanceTimersByTime(500);
        expect(names()).toEqual(['${currentDir}']);

        input.blur();
        jest.advanceTimersByTime(500);
        expect(names()).toEqual([]);
    });

    it('shows a path with its variables filled in until it is edited, and can fade the vault', () => {
        const container = new Modal({} as never).contentEl;
        const input = createTemplateValueInput(container, {
            placeholder: '',
            getValue: () => '${currentDir}/a.md',
            onInput: () => undefined,
            getTemplateContext: () => buildTemplateVariableContext({ currentDir: '/vault/x', vaultDir: '/vault' } as never, {}),
            fadeVaultDir: true
        });
        const parts = Array.from(container.querySelectorAll('.pem-pandoc-string-display-content > span'), span =>
            [span.textContent, span.classList.contains('pem-pandoc-string-display-muted')]);
        expect(parts).toEqual([['/vault/', true], ['x/a.md', false]]);
        expect(input.value).toBe('/vault/x/a.md');
        input.dispatchEvent(new FocusEvent('focus'));
        expect(input.value).toBe('${currentDir}/a.md');
    });

    it('suggests variables of the system after its own, which win', () => {
        const container = new Modal({} as never).contentEl;
        document.body.appendChild(container);
        const input = createTemplateValueInput(container, {
            placeholder: '',
            getValue: () => '',
            onInput: () => undefined,
            getTemplateContext: () => buildTemplateVariableContext(
                { currentDir: '/vault', luaFilterDir: '/f' } as never, { PEM_DIR: '/env', currentDir: '/other' }
            )
        });
        input.focus();
        type(input, '$');
        expect(Array.from(container.querySelectorAll('.pem-pandoc-variable-suggestion'), row => row.textContent))
            .toEqual(['${currentDir}/vault', '${luaFilterDir}/f', '${PEM_DIR}/env']);
    });

    it('starts the choice of a file where the value points to, also while the field shows its variables', async () => {
        const container = new Modal({} as never).contentEl;
        document.body.appendChild(container);
        const chooseFile = jest.fn(async (_start?: string) => undefined);
        const input = createTemplateValueInput(container, {
            placeholder: '',
            getValue: () => '${currentDir}/img',
            onInput: () => undefined,
            getTemplateContext: () => buildTemplateVariableContext({ currentDir: '/vault/x' } as never, {})
        });
        addFieldTools(input, { browse: 'file', browser: createDesktop({ chooseFile }), onChoose: () => undefined });
        const choose = () => container.querySelector<HTMLElement>('[aria-label="Choose a file"]')!.click();

        choose();
        input.focus();
        expect(input.value).toBe('${currentDir}/img');
        choose();
        expect(chooseFile.mock.calls).toEqual([['/vault/x/img'], ['/vault/x/img']]);
    });

    it('only draws a field anew if what it shows has changed', () => {
        const container = new Modal({} as never).contentEl;
        document.body.appendChild(container);
        let folder = '/a';
        const input = createTemplateValueInput(container, {
            placeholder: '',
            getValue: () => '${currentDir}/img',
            onInput: () => undefined,
            getTemplateContext: () => buildTemplateVariableContext({ currentDir: folder } as never, {})
        });
        const shown = () => container.querySelector('.pem-pandoc-string-display-content');
        const first = shown();

        refreshTemplateDisplays(container);
        expect(shown()).toBe(first);

        folder = '/b';
        refreshTemplateDisplays(container);
        expect([shown() === first, input.value]).toEqual([false, '/b/img']);

        // What was typed and left again is shown as a value again.
        input.focus();
        input.blur();
        expect(input.value).toBe('/b/img');
    });

    it('suggests variables where the cursor is, with a button or keys', () => {
        const container = new Modal({} as never).contentEl;
        document.body.appendChild(container);
        let value = 'ab';
        const input = createTemplateValueInput(container, {
            placeholder: '',
            getValue: () => value,
            onInput: text => { value = text; },
            getTemplateContext: () => buildTemplateVariableContext({ currentDir: '/a', vaultDir: '/b' } as never, {})
        });
        addFieldTools(input, { browser: createDesktop(), onChoose: () => undefined });
        const click = () => container.querySelector<HTMLElement>('[aria-label="Insert a variable"]')!.click();
        const count = () => container.querySelectorAll('.pem-pandoc-variable-suggestion').length;
        const press = (key: string) => {
            const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
            input.dispatchEvent(event);
            return event.defaultPrevented;
        };

        click();
        expect([document.activeElement, count(), value]).toEqual([input, 2, 'ab']);
        click();
        expect(count()).toBe(0);
        input.setSelectionRange(1, 1);
        click();
        press('ArrowDown');
        press('Enter');
        expect(value).toBe('a${vaultDir}b');
        expect([count(), press('Enter')]).toEqual([0, false]);

        type(input, '$');
        expect([count(), press('Escape'), count(), press('Escape')]).toEqual([2, true, 0, false]);
    });

    it('works in a popout window, where the main window does not know what has the focus', () => {
        const container = new Modal({} as never).contentEl;
        moveToPopout(container);
        let value = '${currentDir}/out';
        const input = createTemplateValueInput(container, {
            placeholder: '',
            getValue: () => value,
            // The dialogs update all fields after each change.
            onInput: text => {
                value = text;
                refreshTemplateDisplays(container);
            },
            getTemplateContext: () => buildTemplateVariableContext({ currentDir: '/vault' } as never, { TOKEN: 'secret' })
        });
        addFieldTools(input, { browser: createDesktop(), onChoose: () => undefined });
        const names = () => Array.from(
            container.querySelectorAll('.pem-pandoc-variable-suggestion-name'), ({ textContent }) => textContent
        );
        input.focus();

        type(input, `${input.value}a`);
        type(input, `${input.value}b`);
        expect(value).toBe('${currentDir}/outab');

        input.setSelectionRange(0, 0);
        container.querySelector<HTMLElement>('[aria-label="Insert a variable"]')!.click();
        expect(input.selectionStart).toBe(0);
        input.blur();
        input.focus();
        type(input, `${input.value}$`);
        jest.advanceTimersByTime(500);
        expect(names()).toEqual(['${currentDir}', '${TOKEN}']);
    });
});
