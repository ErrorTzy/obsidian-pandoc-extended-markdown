import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Modal } from 'obsidian';

import { buildTemplateVariableContext } from '../../../src/pandoc/core';
import { createTemplateValueInput } from '../../../src/pandoc/gui/obsidian/modals/PandocTemplateValueInput';
import { addFieldTools } from '../../../src/pandoc/gui/obsidian/modals/fieldTools';
import { type } from './exportDialogFixture';
import { createDesktop } from './guiFixture';

describe('a field for a value with variables', () => {
    beforeEach(() => jest.useFakeTimers());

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
});
