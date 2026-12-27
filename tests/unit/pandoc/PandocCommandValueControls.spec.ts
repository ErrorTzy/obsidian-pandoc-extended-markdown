import { describe, expect, it, jest } from '@jest/globals';
import { App } from 'obsidian';

import { findOptionSpec } from '../../../src/pandoc/core/catalog/optionSpecs';
import { buildTemplateVariableContext } from '../../../src/pandoc/core/templates/templateVariables';
import { renderValueControl } from '../../../src/pandoc/gui/obsidian/modals/PandocCommandValueControls';
import { PandocFormatEditorModal } from '../../../src/pandoc/gui/obsidian/modals/PandocFormatEditorModal';
import type { PandocValueHost } from '../../../src/pandoc/gui/obsidian/modals/PandocCommandValueControls';
import { BUNDLED_CATALOG, FORMAT_EXTENSION_CATALOG } from './catalogFixture';
import { createDraft, VARIABLES } from './draftFixture';
import { type } from './exportDialogFixture';
import { createContainer, createDesktop } from './guiFixture';

describe('Pandoc values', () => {
    it.each([
        ['--eol', 'lf', ['', 'crlf', 'lf', 'native']],
        ['--toc', '', ['', 'true', 'false']],
        ['--columns', '80', []]
    ])('offers the known values of %s', (key, value, expected) => {
        const { container } = render(key, value);
        expect(Array.from(container.querySelector('select')?.options ?? [], option => option.value)).toEqual(expected);
    });

    it('has one list for known values and files, and edits any other value as text', () => {
        const { container } = render('--syntax-highlighting', 'idiomatic');
        const select = container.querySelector('select')!;
        expect(select.value).toBe('idiomatic');
        expect(Array.from(select.options, ({ text }) => text)).toEqual(expect.arrayContaining(['none', 'Choose a file…']));

        const own = render('--syntax-highlighting', '/own.theme');
        expect(own.container.querySelector('select')).toBeNull();
        expect(own.inputs()[0].value).toBe('/own.theme');
        expect(own.container.querySelector('[aria-label="Choose a file"]')).not.toBeNull();
    });

    it('reports one change for each edit of a number', () => {
        const { inputs, onChange, row } = render('--columns', '80');
        type(inputs()[0], '72');
        inputs()[0].dispatchEvent(new Event('change', { bubbles: true }));

        expect(row.value).toBe('72');
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('edits a list of numbers as text', () => {
        const [input] = render('--number-offset', '1,4').inputs();
        expect([input.type, input.value]).toEqual(['text', '1,4']);
    });

    it('edits the file of the output as a folder and a name', () => {
        const { inputs, onChange, row } = render('-o', '${outputDir}/${currentFileName}${outputExtension}');
        const [folder, name] = inputs();
        folder.dispatchEvent(new FocusEvent('focus'));
        expect(folder.value).toBe('${outputDir}');
        type(folder, '/exports');
        name.dispatchEvent(new FocusEvent('focus'));
        expect(name.value).toBe('${currentFileName}${outputExtension}');
        type(name, 'custom.docx');

        expect(row.value).toBe('/exports/custom.docx');
        expect(onChange).toHaveBeenCalledTimes(2);
    });

    it('shows a format as text, with an editor for its extensions', () => {
        const { container, host, inputs, row } = render('-f', '${fromFormat}', { catalog: FORMAT_EXTENSION_CATALOG });
        expect(inputs()[0].value).toBe('markdown');

        const open = jest.spyOn(PandocFormatEditorModal.prototype, 'open');
        container.querySelector<HTMLElement>('[aria-label="Edit the format"]')!.click();
        const editor = open.mock.contexts[0] as PandocFormatEditorModal;
        const formatSelect = editor.contentEl.querySelector('select')!;
        formatSelect.value = 'commonmark_x';
        formatSelect.dispatchEvent(new Event('change'));
        Array.from(editor.contentEl.querySelectorAll('button'))
            .find(button => button.textContent === 'Confirm')!.click();

        expect(row.value).toBe('commonmark_x');
        expect(host.render).toHaveBeenCalledTimes(1);
        open.mockRestore();
    });

    describe('the editor of a format', () => {
        const WITH_WIKILINKS = { ...VARIABLES, fromFormat: 'markdown+wikilinks_title_after_pipe' };
        const PLUGIN_FOLDER = { ...VARIABLES, luaFilterDir: '/vault/.obsidian/plugins/pandoc-extended-markdown/lua_filter' };

        it.each([
            ['markdown+wikilinks_title_after_pipe-smart', VARIABLES],
            ['markdown-footnotes+wikilinks_title_before_pipe+wikilinks_title_after_pipe', VARIABLES],
            ['${fromFormat}', VARIABLES],
            // What was found in this note is not for all notes.
            ['${fromFormat}', WITH_WIKILINKS],
            ['${fromFormat}+wikilinks_title_before_pipe', WITH_WIKILINKS],
            ['${luaFilterDir}/CustomLabelReader.lua-smart', PLUGIN_FOLDER],
            ['/home/me/My Notes - copy/reader.lua', VARIABLES]
        ])('keeps %s if nothing is changed', (value, variables) => {
            expect(editFormat(value, variables).confirm()).toBe(value);
        });

        it('switches off an extension which the variable has, and on again', () => {
            const editor = editFormat('${fromFormat}', WITH_WIKILINKS);
            expect(editor.box('wikilinks_title_after_pipe')).toMatchObject({ checked: true, disabled: false });

            editor.tick('wikilinks_title_after_pipe', false);
            expect(editor.confirm()).toBe('${fromFormat}-wikilinks_title_after_pipe');

            const again = editFormat('${fromFormat}-wikilinks_title_after_pipe', WITH_WIKILINKS);
            expect(again.box('wikilinks_title_after_pipe').checked).toBe(false);
            again.tick('wikilinks_title_after_pipe', true);
            expect(again.confirm()).toBe('${fromFormat}');
        });

        it('adds and removes an extension after the variable', () => {
            const editor = editFormat('${fromFormat}', WITH_WIKILINKS);
            editor.tick('wikilinks_title_before_pipe', true);
            expect(editor.preview()).toBe('${fromFormat}+wikilinks_title_before_pipe');

            editor.tick('wikilinks_title_before_pipe', false);
            expect(editor.confirm()).toBe('${fromFormat}');
        });

        it('shows the format of the variable, and what it includes', () => {
            const editor = editFormat('${fromFormat}', WITH_WIKILINKS);

            expect(editor.modal.contentEl.querySelector('select')!.value).toBe('markdown');
            expect(editor.box('footnotes')).toMatchObject({ checked: true, disabled: true });
            expect(editor.preview()).toBe('${fromFormat}');
        });
    });

    it('opens an extension description panel from help buttons', () => {
        const row = createDraft([]).optionRows.find(item => item.key === '-f')!;
        const modal = new PandocFormatEditorModal(new App(), {
            row,
            field: 'from',
            catalog: FORMAT_EXTENSION_CATALOG,
            variables: VARIABLES,
            onApply: () => undefined
        });

        modal.open();
        expect(modal.contentEl.querySelector('.pem-pandoc-extension-detail')).toBeNull();

        const button = modal.contentEl.querySelector(
            'button[aria-label="Show wikilinks_title_after_pipe extension description"]'
        ) as HTMLButtonElement;
        button.click();

        const detail = modal.contentEl.querySelector('.pem-pandoc-extension-detail');
        expect(detail?.textContent).toContain('wikilinks_title_after_pipe');
        expect(detail?.textContent).toContain('Supports URL-first wikilinks.');
    });
});

function editFormat(value: string, variables = VARIABLES) {
    let applied: string | undefined;
    const modal = new PandocFormatEditorModal(new App(), {
        row: { key: '-f', value },
        field: 'from',
        catalog: FORMAT_EXTENSION_CATALOG,
        variables,
        onApply: next => {
            applied = next;
        }
    });
    modal.open();
    const box = (name: string) => Array.from(modal.contentEl.querySelectorAll('.pem-pandoc-format-extension'))
        .find(row => row.querySelector('.pem-pandoc-format-extension-name')?.textContent === name)!
        .querySelector('input')!;

    return {
        modal,
        box,
        preview: () => modal.contentEl.querySelector('.pem-pandoc-format-preview code')!.textContent,
        tick: (name: string, checked: boolean) => {
            const input = box(name);
            input.checked = checked;
            input.dispatchEvent(new Event('change'));
        },
        confirm: () => {
            Array.from(modal.contentEl.querySelectorAll('button')).find(button => button.textContent === 'Confirm')!.click();
            return applied;
        }
    };
}

function render(key: string, value: string, overrides: Partial<PandocValueHost> = {}) {
    const container = createContainer();
    const row = { key, value };
    const onChange = jest.fn();
    const host = {
        app: new App(),
        catalog: BUNDLED_CATALOG,
        desktop: createDesktop(),
        getTemplateContext: () => buildTemplateVariableContext(VARIABLES),
        unsetText: 'Not set',
        render: jest.fn(),
        onChange,
        ...overrides
    };
    renderValueControl(container, row, findOptionSpec(host.catalog, key), host);
    return { container, host, inputs: () => Array.from(container.querySelectorAll('input')), onChange, row };
}
