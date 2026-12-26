import { Modal } from 'obsidian';

import { askQuestion } from './choiceModal';
import { closeWithUnusedEscape } from './escapeKey';
import type { PandocPresetManager } from '../../../core';

/** A dialog which edits presets, and asks before it drops changes which are not saved. */
export abstract class PresetModal extends Modal {
    private isAsking = false;
    private releaseEscape?: () => void;

    /** Nothing while the dialog has no presets yet. */
    protected abstract editedPresets(): PandocPresetManager | undefined;

    /** Returns whether the changes could be saved. Otherwise it has told the user why. */
    protected abstract saveChanges(): Promise<boolean>;

    open(): void {
        super.open();
        this.releaseEscape = closeWithUnusedEscape(this, () => this.close());
    }

    /** This is also called for Escape, the X, and a click outside. */
    close(): void {
        const names = this.editedPresets()?.unsavedNames() ?? [];
        if (names.length === 0) this.closeNow();
        else void this.askThenClose(names);
    }

    protected closeWithoutAsking(): void {
        // An open question already decides about the changes.
        if (!this.isAsking) this.closeNow();
    }

    private closeNow(): void {
        this.releaseEscape?.();
        super.close();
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

        if (answer === 'discard' || (answer === 'save' && await this.saveChanges())) this.closeWithoutAsking();
    }
}
