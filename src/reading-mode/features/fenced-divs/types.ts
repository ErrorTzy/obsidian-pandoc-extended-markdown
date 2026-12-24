import { FencedDivReference } from '../../../shared/types/fencedDivTypes';
import { BlockContent } from '../../../shared/utils/blockContent';

export interface ActiveFencedDiv {
    contentElement: HTMLElement;
    content: BlockContent;
    reference: FencedDivReference;
    /** Whether the reference has the content of this div. */
    isReferenced: boolean;
}

export interface PreparedFencedDiv {
    block: HTMLElement;
    contentElement: HTMLElement;
    reference: FencedDivReference;
}

export interface CandidateLine {
    text: string;
    nodes: Node[];
}

export interface MultilineCandidateResult {
    processed: boolean;
    canOpenAtNextLine: boolean;
    lastProcessedFenceWasClosing: boolean;
}

export interface SourceOpeningState {
    openings: SourceOpeningEligibility[];
    index: number;
    currentOpeningDepth?: number;
    sourceLines: string[];
    lineIndex: number;
    inObsidianComment: boolean;
    capturedListClosingSignatures?: CapturedListClosingSignatures;
}

/** Closing source index → list-prefix start source index → rendered word sequence. */
export type CapturedListClosingSignatures = Map<number, Map<number, string>>;

export interface SourceOpeningEligibility {
    text: string;
    allowed: boolean;
    depth: number;
    lineIndex: number;
}
