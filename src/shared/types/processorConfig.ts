import {
    PandocExtendedMarkdownSettings,
    isFencedDivExtrasEnabled,
    isCustomLabelListsEnabled,
    isSyntaxFeatureEnabled
} from './settingsTypes';

/**
 * Processor Configuration
 * 
 * Configuration object passed to processors instead of the entire App object.
 * This improves testability and reduces coupling.
 */

export interface ProcessorConfig {
    // Obsidian settings
    strictLineBreaks: boolean;
    
    // Plugin settings
    enableListsWithoutPrecedingBlankline: boolean;
    enableReadableFencedDivSyntax: boolean;
    
    // Optional features
    enableHashAutoNumber?: boolean;
    enableFancyLists?: boolean;
    enableExampleLists?: boolean;
    enableDefinitionLists?: boolean;
    enableFencedDivs?: boolean;
    enableFencedDivExtras?: boolean;
    enableSuperSubscripts?: boolean;
    enableSuperscript?: boolean;
    enableSubscript?: boolean;
    enableUnderline?: boolean;
    enableSmallCaps?: boolean;
    enableSmartDashes?: boolean;
    enablePipeTables?: boolean;
    enableSimpleTables?: boolean;
    enableMultilineTables?: boolean;
    enableGridTables?: boolean;
    enableTableCaptions?: boolean;
    enableTableAttributes?: boolean;
    enableCustomLabelLists?: boolean;
    enableUnorderedListMarkerStyles?: boolean;
}

/**
 * Create a ProcessorConfig from Obsidian App and plugin settings
 */
export function createProcessorConfig(
    vaultConfig: { strictLineBreaks?: boolean },
    pluginSettings: Partial<PandocExtendedMarkdownSettings>
): ProcessorConfig {
    return {
        strictLineBreaks: vaultConfig.strictLineBreaks ?? false,
        enableListsWithoutPrecedingBlankline:
            pluginSettings.enableListsWithoutPrecedingBlankline ?? true,
        enableReadableFencedDivSyntax: pluginSettings.enableReadableFencedDivSyntax ?? true,
        enableHashAutoNumber: isSyntaxFeatureEnabled(pluginSettings, 'enableHashAutoNumber'),
        enableFancyLists: isSyntaxFeatureEnabled(pluginSettings, 'enableFancyLists'),
        enableExampleLists: isSyntaxFeatureEnabled(pluginSettings, 'enableExampleLists'),
        enableDefinitionLists: isSyntaxFeatureEnabled(pluginSettings, 'enableDefinitionLists'),
        enableFencedDivs: isSyntaxFeatureEnabled(pluginSettings, 'enableFencedDivs'),
        enableFencedDivExtras: isFencedDivExtrasEnabled(pluginSettings),
        enableSuperSubscripts: isSyntaxFeatureEnabled(pluginSettings, 'enableSuperscript')
            || isSyntaxFeatureEnabled(pluginSettings, 'enableSubscript'),
        enableSuperscript: isSyntaxFeatureEnabled(pluginSettings, 'enableSuperscript'),
        enableSubscript: isSyntaxFeatureEnabled(pluginSettings, 'enableSubscript'),
        enableUnderline: isSyntaxFeatureEnabled(pluginSettings, 'enableUnderline'),
        enableSmallCaps: isSyntaxFeatureEnabled(pluginSettings, 'enableSmallCaps'),
        enableSmartDashes: isSyntaxFeatureEnabled(pluginSettings, 'enableSmartDashes'),
        enablePipeTables: isSyntaxFeatureEnabled(pluginSettings, 'enablePipeTables'),
        enableSimpleTables: isSyntaxFeatureEnabled(pluginSettings, 'enableSimpleTables'),
        enableMultilineTables: isSyntaxFeatureEnabled(pluginSettings, 'enableMultilineTables'),
        enableGridTables: isSyntaxFeatureEnabled(pluginSettings, 'enableGridTables'),
        enableTableCaptions: isSyntaxFeatureEnabled(pluginSettings, 'enableTableCaptions'),
        enableTableAttributes: isSyntaxFeatureEnabled(pluginSettings, 'enableTableAttributes'),
        enableCustomLabelLists: isCustomLabelListsEnabled(pluginSettings),
        enableUnorderedListMarkerStyles: isSyntaxFeatureEnabled(pluginSettings, 'enableUnorderedListMarkerStyles')
    };
}
