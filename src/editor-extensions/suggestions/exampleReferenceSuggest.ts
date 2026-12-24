import { Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo, TFile } from 'obsidian';
import PandocExtendedMarkdownPlugin from '../../core/main';
import { CSS_CLASSES, TEXT_PROCESSING } from '../../core/constants';
import { ListPatterns } from '../../shared/patterns';
import { isSyntaxFeatureEnabled } from '../../shared/types/settingsTypes';
import { DocumentExamples } from '../../shared/utils/exampleNumbers';
import { createTableOptions } from '../../shared/utils/tableOptions';

interface ExampleSuggestion {
    label: string;
    number: number;
    previewText: string;
}

export class ExampleReferenceSuggest extends EditorSuggest<ExampleSuggestion> {
    plugin: PandocExtendedMarkdownPlugin;

    constructor(plugin: PandocExtendedMarkdownPlugin) {
        super(plugin.app);
        this.plugin = plugin;
    }

    onTrigger(cursor: EditorPosition, editor: Editor, file: TFile | null): EditorSuggestTriggerInfo | null {
        if (!isSyntaxFeatureEnabled(this.plugin.settings, 'enableExampleLists')) {
            return null;
        }

        // Get the line up to the cursor
        const line = editor.getLine(cursor.line).substring(0, cursor.ch);
        
        // Check if line contains (@
        if (!line.contains('(@')) return null;
        
        // Find the last (@ occurrence
        const matches = ListPatterns.findExampleRefStarts(line);
        if (matches.length === 0) return null;
        
        const lastMatch = matches[matches.length - 1];
        const startIndex = lastMatch.index!;
        
        // Get everything after (@
        const afterAt = line.substring(startIndex + 2);
        
        // If there's a closing paren, we're not in a suggestion context
        if (afterAt.contains(')')) return null;
        
        // The query is everything after (@
        const query = afterAt;
        
        return {
            start: {
                ch: startIndex,
                line: cursor.line,
            },
            end: cursor,
            query: query,
        };
    }

    getSuggestions(context: EditorSuggestContext): ExampleSuggestion[] {
        const { query } = context;
        
        const examples = DocumentExamples.read(
            context.editor.getValue(), createTableOptions(this.plugin.settings));

        // Filter by query
        const suggestions: ExampleSuggestion[] = [];
        for (const { label, number, content, isDuplicate } of examples.all) {
            // Filter: label must start with query (case-insensitive)
            if (label && !isDuplicate && (!query || label.toLowerCase().startsWith(query.toLowerCase()))) {
                // Truncate preview text
                let previewText = content;
                if (previewText.length > TEXT_PROCESSING.PREVIEW_TRUNCATE_LENGTH) {
                    previewText = previewText.substring(0, TEXT_PROCESSING.PREVIEW_TRUNCATE_LENGTH) + TEXT_PROCESSING.PREVIEW_ELLIPSIS;
                }
                suggestions.push({ 
                    label, 
                    number,
                    previewText: previewText || '(no description)'
                });
            }
        }
        
        // Sort alphabetically
        suggestions.sort((a, b) => a.label.localeCompare(b.label));
        
        return suggestions;
    }

    renderSuggestion(suggestion: ExampleSuggestion, el: HTMLElement): void {
        const container = el.createDiv({ cls: CSS_CLASSES.SUGGESTION_CONTENT });
        const title = container.createDiv({ cls: CSS_CLASSES.SUGGESTION_TITLE });
        title.setText(`@${suggestion.label}`);
        
        const preview = container.createDiv({ cls: CSS_CLASSES.SUGGESTION_PREVIEW });
        preview.setText(suggestion.previewText);
    }

    selectSuggestion(suggestion: ExampleSuggestion, evt: MouseEvent | KeyboardEvent): void {
        if (!this.context) return;
        
        const { editor, start, end } = this.context;
        
        // Get the line to check what's after the cursor
        const line = editor.getLine(end.line);
        const afterCursor = line.substring(end.ch);
        
        // Check if there's already a closing paren right after cursor
        const hasClosingParen = afterCursor.startsWith(')');
        
        // Build the replacement text
        let replacement: string;
        if (hasClosingParen) {
            // Just replace with (@label, the ) is already there
            replacement = `(@${suggestion.label}`;
        } else {
            // Add the full (@label)
            replacement = `(@${suggestion.label})`;
        }
        
        // Replace from start to end
        editor.replaceRange(replacement, start, end);
        
        // Move cursor after the closing paren
        let newCh = start.ch + replacement.length;
        if (hasClosingParen) {
            newCh += 1; // Move past the existing )
        }
        
        editor.setCursor({
            line: start.line,
            ch: newCh
        });
    }
}
