import { Notice } from 'obsidian';

import { describeErrors } from '../../../core';
import type { ValidationIssue } from '../../../core';

/** Tells the user if there are errors, and returns whether there are none. */
export function noticeErrors(issues: ValidationIssue[]): boolean {
    const error = describeErrors('Before the preset can be saved:', issues);
    if (error) new Notice(error);
    return !error;
}
