/**
 * Reading Mode Renderer
 * 
 * Responsible for creating DOM elements from parsed markdown.
 * This module only creates DOM - it does not parse or manage state.
 */

import { CSS_CLASSES } from '../../../core/constants';
import { joinOrderedMarker, splitOrderedMarker } from '../../../shared/utils/orderedListMarkers';
import { renderDefinitionListAt } from '../definition-lists/parsedLineAdapter';
import { appendMathContent } from './mathContentRenderer';

import { ParsedLine, HashListData, FancyListData, ExampleListData, DefinitionData } from './lineParser';

export interface RenderContext {
    strictLineBreaks: boolean;
    getExampleNumber?: (label: string) => number | undefined;
    getExampleContent?: (label: string) => string | undefined;
}

export class ReadingModeRenderer {
    /**
     * Render a parsed line to DOM elements
     */
    renderLine(
        parsedLine: ParsedLine,
        lineNumber?: number
    ): (HTMLElement | Text)[] {
        switch (parsedLine.type) {
            case 'hash':
                return this.renderHashList(parsedLine.metadata as HashListData, lineNumber);
            
            case 'fancy':
                return this.renderFancyList(parsedLine.metadata as FancyListData);
            
            case 'example':
                return this.renderExampleList(parsedLine.metadata as ExampleListData, lineNumber);
            
            case 'definition-term':
                return this.renderDefinitionTerm(parsedLine.metadata as DefinitionData);
            
            case 'definition-item':
                return this.renderDefinitionItem(parsedLine.metadata as DefinitionData);
            
            default:
                return [document.createTextNode(parsedLine.content)];
        }
    }

    /**
     * Render multiple parsed lines with line breaks
     */
    renderLines(
        parsedLines: ParsedLine[], 
        context: RenderContext,
        numberProvider?: (type: string, index: number) => number
    ): (HTMLElement | Text)[] {
        const elements: (HTMLElement | Text)[] = [];

        for (let index = 0; index < parsedLines.length;) {
            const definitionList = renderDefinitionListAt(
                parsedLines,
                index,
                context,
                (element, content) => this.appendContent(element, content)
            );

            if (index > 0) {
                if (context.strictLineBreaks) {
                    elements.push(document.createElement('br'));
                }
                elements.push(document.createTextNode('\n'));
            }

            if (definitionList) {
                elements.push(definitionList.element);
                index = definitionList.nextIndex;
                continue;
            }

            const parsedLine = parsedLines[index];
            let lineNumber: number | undefined;
            if (numberProvider) {
                if (parsedLine.type === 'hash') {
                    lineNumber = numberProvider('hash', index);
                } else if (parsedLine.type === 'example') {
                    lineNumber = numberProvider('example', index);
                }
            }

            const lineElements = this.renderLine(parsedLine, lineNumber);
            elements.push(...lineElements);
            index++;
        }

        return elements;
    }

    /**
     * Render hash auto-numbering list
     */
    private renderHashList(data: HashListData, number?: number): (HTMLElement | Text)[] {
        const elements: (HTMLElement | Text)[] = [];
        
        const span = document.createElement('span');
        span.className = `${CSS_CLASSES.FANCY_LIST}-hash`;
        const { delimiter } = splitOrderedMarker(data.marker);
        span.textContent = `${joinOrderedMarker(String(number || '#'), delimiter)} `;
        elements.push(span);
        
        if (data.content) {
            elements.push(document.createTextNode(data.content));
        }
        
        return elements;
    }

    /**
     * Render fancy list marker
     */
    private renderFancyList(data: FancyListData): (HTMLElement | Text)[] {
        const elements: (HTMLElement | Text)[] = [];
        
        const span = document.createElement('span');
        span.className = `${CSS_CLASSES.FANCY_LIST}-${data.type}`;
        span.textContent = data.marker + ' ';
        elements.push(span);
        
        if (data.content) {
            elements.push(document.createTextNode(data.content));
        }
        
        return elements;
    }

    /**
     * Render example list
     */
    private renderExampleList(data: ExampleListData, number?: number): (HTMLElement | Text)[] {
        const elements: (HTMLElement | Text)[] = [];
        
        const span = document.createElement('span');
        span.className = CSS_CLASSES.EXAMPLE_LIST;
        span.textContent = `(${number || '@'}) `;
        if (number) {
            span.dataset.exampleNumber = String(number);
        }
        elements.push(span);
        
        if (data.content) {
            elements.push(document.createTextNode(data.content));
        }
        
        return elements;
    }

    /**
     * Render definition term
     */
    private renderDefinitionTerm(data: DefinitionData): (HTMLElement | Text)[] {
        const strong = document.createElement('strong');
        const u = document.createElement('u');
        u.textContent = data.content;
        strong.appendChild(u);
        return [strong];
    }

    /**
     * Render definition item
     */
    private renderDefinitionItem(data: DefinitionData): (HTMLElement | Text)[] {
        const elements: (HTMLElement | Text)[] = [];
        
        const span = document.createElement('span');
        span.textContent = '• ';
        elements.push(span);
        
        elements.push(document.createTextNode(data.content));
        
        return elements;
    }

    /** Append text, whose references and other inline syntax are rendered later on. */
    appendContent(element: HTMLElement, content: string): void {
        if (!appendMathContent(element, content, text => element.append(text))) {
            element.append(content);
        }
    }

    /**
     * Create a line break element
     */
    createLineBreak(): HTMLElement {
        return document.createElement('br');
    }

    /**
     * Create a newline text node
     */
    createNewline(): Text {
        return document.createTextNode('\n');
    }
}
