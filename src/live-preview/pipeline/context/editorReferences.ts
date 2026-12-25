import type { EditorView } from '@codemirror/view';
import type { ReferenceContext } from '../../../shared/rendering/references';
import type { DocumentScan } from './documentScan';

/**
 * What the references in the previews of an editor show. There is one object for each editor, so
 * that widgets with the same content stay equal, and existing ones also show the current numbers.
 */
export class EditorReferences implements ReferenceContext {
    private static readonly byView = new WeakMap<EditorView, EditorReferences>();

    private constructor(private scan: DocumentScan) {}

    static of(view: EditorView, scan: DocumentScan): EditorReferences {
        const references = EditorReferences.byView.get(view) ?? new EditorReferences(scan);
        references.scan = scan;
        EditorReferences.byView.set(view, references);
        return references;
    }

    readonly getExampleNumber = (label: string): number | undefined =>
        this.scan.examples.getLabeled(label)?.number;

    readonly getCustomLabel = (rawLabel: string): string | null => this.scan.labels.getLabel(rawLabel);

    readonly getDivReference = (id: string): string | undefined =>
        this.scan.fencedDivs.labels.get(id)?.referenceText;
}
