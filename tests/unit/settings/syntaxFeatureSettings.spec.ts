import type { TableSettings } from '../../../src/shared/utils/tableOptions';

import { createProcessorConfig } from '../../../src/shared/types/processorConfig';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../../src/shared/types/settingsTypes';
import { createTableOptions } from '../../../src/shared/utils/tableOptions';

describe('Syntax feature settings', () => {
    it('enables custom labels and list renumbering by default', () => {
        const settings = normalizeSettings({});

        expect(settings.enableListsWithoutPrecedingBlankline).toBe(true);
        expect(settings.enableReadableFencedDivSyntax).toBe(true);
        expect(settings.enableCustomLabelLists).toBe(true);
        expect(settings.enableFencedDivExtras).toBe(true);
        expect(settings.enableSmartDashes).toBe(true);
        expect(settings.enableUnderline).toBe(true);
        expect(settings.enableSmallCaps).toBe(true);
        expect(settings.autoRenumberLists).toBe(true);
    });

    it.each(['enableUnderline', 'enableSmallCaps'] as const)('keeps %s disabled', setting => {
        expect(normalizeSettings({ [setting]: false })[setting]).toBe(false);
    });

    it.each([
        ['enablePipeTables', 'pipeTables'],
        ['enableSimpleTables', 'simpleTables'],
        ['enableMultilineTables', 'multilineTables'],
        ['enableGridTables', 'gridTables'],
        ['enableTableCaptions', 'tableCaptions'],
        ['enableTableAttributes', 'tableAttributes']
    ] as const)('enables %s by default and passes it to the table parser', (setting, option) => {
        expect(normalizeSettings({})[setting]).toBe(true);
        expect(createTableOptions(normalizeSettings({}))[option]).toBe(true);
        expect(createTableOptions(normalizeSettings({ [setting]: false }))[option]).toBe(false);
    });

    it.each(
        Object.entries(DEFAULT_SETTINGS).filter(([, value]) => value === true).map(([key]) => key)
    )('has the same effect on blocks in all views if %s is off', key => {
        const settings = normalizeSettings({ [key]: false });
        const getSwitches = (source: TableSettings): unknown[] =>
            Object.entries(createTableOptions(source)).filter(([, value]) => typeof value === 'boolean');

        expect(getSwitches(createProcessorConfig({}, settings))).toEqual(getSwitches(settings));
    });

    it('ignores the legacy strict Pandoc mode setting', () => {
        const settings = normalizeSettings({
            strictPandocMode: true
        } as Partial<ReturnType<typeof normalizeSettings>> & { strictPandocMode: boolean });

        expect(settings.enableListsWithoutPrecedingBlankline).toBe(true);
        expect(settings.enableReadableFencedDivSyntax).toBe(true);
        expect(settings).not.toHaveProperty('strictPandocMode');
    });

    it('migrates the removed inverted list-spacing setting', () => {
        const strictSettings = normalizeSettings({
            enforcePandocListSpacing: true
        });
        const lenientSettings = normalizeSettings({
            enforcePandocListSpacing: false
        });
        const currentSettingWins = normalizeSettings({
            enableListsWithoutPrecedingBlankline: true,
            enforcePandocListSpacing: true
        });

        expect(strictSettings.enableListsWithoutPrecedingBlankline).toBe(false);
        expect(lenientSettings.enableListsWithoutPrecedingBlankline).toBe(true);
        expect(currentSettingWins.enableListsWithoutPrecedingBlankline).toBe(true);
        expect(strictSettings).not.toHaveProperty('enforcePandocListSpacing');
    });

    it('keeps custom labels disabled when only the granular toggle is false', () => {
        const settings = normalizeSettings({
            enableCustomLabelLists: false
        });

        expect(settings.enableCustomLabelLists).toBe(false);
    });

    it('ignores unknown saved settings', () => {
        const settings = normalizeSettings({
            enableCustomLabelLists: false,
            unusedSavedFlag: true
        } as Partial<ReturnType<typeof normalizeSettings>>);

        expect(settings.enableCustomLabelLists).toBe(false);
        expect(settings).not.toHaveProperty('unusedSavedFlag');
    });

    it('fills pandoc export defaults without affecting rendering defaults', () => {
        const settings = normalizeSettings({
            enableCustomLabelLists: false,
            pandocExport: {
                enabled: true,
                profiles: []
            }
        } as Partial<ReturnType<typeof normalizeSettings>>);

        expect(settings.enableCustomLabelLists).toBe(false);
        expect(settings.enableFencedDivs).toBe(true);
        expect(settings.pandocExport?.enabled).toBe(true);
        expect(settings.pandocExport?.pandocPath).toBe('');
        expect(settings.pandocExport?.suggestRuntimeEnvVariables).toBe(false);
        expect(settings.pandocExport?.profiles.some(profile => profile.id === 'html')).toBe(true);
    });

    it('preserves the opt-in runtime env suggestion setting', () => {
        const settings = normalizeSettings({
            pandocExport: {
                suggestRuntimeEnvVariables: true
            }
        } as Partial<ReturnType<typeof normalizeSettings>>);

        expect(settings.pandocExport?.suggestRuntimeEnvVariables).toBe(true);
    });

    it('keeps custom labels enabled when lists_without_preceding_blankline is disabled', () => {
        const config = createProcessorConfig(
            { strictLineBreaks: false },
            {
                enableListsWithoutPrecedingBlankline: false,
                enableCustomLabelLists: true
            }
        );

        expect(config.enableCustomLabelLists).toBe(true);
        expect(config.enableListsWithoutPrecedingBlankline).toBe(false);
    });

    it('defaults fenced div extras on and disables them when either fenced div toggle is off', () => {
        const enabled = createProcessorConfig({ strictLineBreaks: false }, {});
        const extrasDisabled = createProcessorConfig(
            { strictLineBreaks: false },
            { enableFencedDivExtras: false }
        );
        const fencedDivsDisabled = createProcessorConfig(
            { strictLineBreaks: false },
            { enableFencedDivs: false, enableFencedDivExtras: true }
        );

        expect(enabled.enableFencedDivExtras).toBe(true);
        expect(extrasDisabled.enableFencedDivExtras).toBe(false);
        expect(fencedDivsDisabled.enableFencedDivExtras).toBe(false);
    });

    it('preserves split superscript and subscript flags in processor config', () => {
        const config = createProcessorConfig(
            { strictLineBreaks: false },
            {
                enableSuperscript: false,
                enableSubscript: true
            }
        );

        expect(config.enableSuperSubscripts).toBe(true);
        expect(config.enableSuperscript).toBe(false);
        expect(config.enableSubscript).toBe(true);
    });

    it('preserves disabled smart dash rendering setting', () => {
        const settings = normalizeSettings({
            enableSmartDashes: false
        });
        const config = createProcessorConfig({ strictLineBreaks: false }, settings);

        expect(settings.enableSmartDashes).toBe(false);
        expect(config.enableSmartDashes).toBe(false);
    });

    it('enables unordered list enhancements by default', () => {
        const settings = normalizeSettings({});
        const config = createProcessorConfig({ strictLineBreaks: false }, settings);

        expect(settings.enableUnorderedListMarkerCycling).toBe(true);
        expect(settings.enableUnorderedListMarkerStyles).toBe(true);
        expect(settings.unorderedListMarkerOrder).toEqual(['-', '+', '*']);
        expect(config.enableUnorderedListMarkerStyles).toBe(true);
    });

    it('preserves disabled unordered list enhancement settings', () => {
        const settings = normalizeSettings({
            enableUnorderedListMarkerCycling: false,
            enableUnorderedListMarkerStyles: false
        });
        const config = createProcessorConfig({ strictLineBreaks: false }, settings);

        expect(settings.enableUnorderedListMarkerCycling).toBe(false);
        expect(settings.enableUnorderedListMarkerStyles).toBe(false);
        expect(config.enableUnorderedListMarkerStyles).toBe(false);
    });

    it('enables ordered list marker cycling by default', () => {
        const settings = normalizeSettings({});

        expect(settings.enableOrderedListMarkerCycling).toBe(true);
        expect(settings.unorderedListMarkerOrder).toEqual(['-', '+', '*']);
        expect(settings.orderedListMarkerOrder).toEqual([
            'decimal-period',
            'lower-alpha-period',
            'lower-roman-period',
            'upper-alpha-period',
            'upper-roman-period',
            'decimal-one-paren',
            'lower-alpha-one-paren',
            'lower-roman-one-paren',
            'upper-alpha-one-paren',
            'upper-roman-one-paren'
        ]);
    });
});
