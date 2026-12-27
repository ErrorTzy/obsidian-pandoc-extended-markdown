import { Modal } from 'obsidian';

import { askQuestion } from './choiceModal';
import { closeWithUnusedEscape } from './escapeKey';
import { showFailure } from '../notices';
import type { PandocPresetManager } from '../../../core';

export const SAVE_FAILURE = 'The presets could not be saved';

/** A dialog which edits presets, and asks before it drops changes which are not saved. */
export abstract class PresetModal extends Modal {
    /** Takes away the offer of a closed dialog to save its changes. */
    private static withdrawOffer?: () => void;

    private isAsking = false;
    private isInUse = false;
    private releaseEscape?: () => void;
    private next?: () => void;

    /** Nothing while the dialog has no presets yet. */
    protected abstract editedPresets(): PandocPresetManager | undefined;

    /** Returns whether the changes could be saved. Otherwise it has told the user why. */
    protected abstract saveChanges(): Promise<boolean>;

    open(): void {
        // This dialog does not know of those changes, and would write its own presets over them.
        PresetModal.withdrawOffer?.();
        PresetModal.withdrawOffer = undefined;
        super.open();
        this.isInUse = true;
        this.releaseEscape = closeWithUnusedEscape(this, () => this.close());
    }

    /** This is also called for Escape, the X, and a click outside. */
    close(): void {
        const names = this.editedPresets()?.unsavedNames() ?? [];
        if (names.length === 0) this.closeNow();
        else showFailure(this.askThenClose(names), SAVE_FAILURE);
    }

    /** Goes on with `next` if the dialog closes, which the user may not want because of unsaved changes. */
    protected closeThen(next: () => void): void {
        this.next = next;
        this.close();
    }

    /** For an offer to save changes which outlives the dialog. `withdraw` is called when a dialog opens. */
    protected offerUntilNextDialog(withdraw: () => void): void {
        PresetModal.withdrawOffer = withdraw;
    }

    protected closeWithoutAsking(): void {
        // An open question already decides about the changes.
        if (!this.isAsking) this.closeNow();
    }

    /**
     * Is called once the dialog has closed. Another dialog opens here and not in `onClose`, after which
     * Obsidian gives the focus back to where it was before this dialog, behind the new one.
     */
    protected afterClose(): void {}

    private closeNow(): void {
        if (!this.isInUse) return;
        this.isInUse = false;
        const { next } = this;
        this.next = undefined;
        this.releaseEscape?.();
        super.close();
        this.afterClose();
        next?.();
    }

    private async askThenClose(names: string[]): Promise<void> {
        if (this.isAsking) return;
        this.isAsking = true;
        const answer = await askQuestion(this.app, {
            title: 'Save your changes?',
            text: `${names.length > 1 ? 'These presets have' : 'This preset has'} changes which are not saved: ` +
                `${names.map(name => `“${name}”`).join(', ')}.`,
            choices: [
                { value: 'save', text: 'Save', kind: 'mod-cta' },
                { value: 'discard', text: 'Discard', kind: 'mod-warning' },
                { value: 'keep', text: 'Keep editing' }
            ]
        });
        this.isAsking = false;

        // If the presets cannot be written, the dialog stays open with them.
        if (answer === 'discard' || (answer === 'save' && await this.saveChanges())) this.closeWithoutAsking();
        else this.next = undefined;
    }
}
