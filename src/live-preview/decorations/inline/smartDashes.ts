import type { InlineMatcher } from '../types';

import { CSS_CLASSES } from '../../../core/constants';
import { isSyntaxFeatureEnabled } from '../../../shared/types/settingsTypes';
import { findSmartDashMatches } from '../../../shared/inline/smartDash';
import { TextWidget } from '../../widgets/textWidgets';
import { replaceText } from './replaceText';

/** Finds dashes, as in `a -- b`. */
export const findSmartDashes: InlineMatcher = (text, offset, { settings }) =>
    isSyntaxFeatureEnabled(settings, 'enableSmartDashes')
        ? findSmartDashMatches(text).map(({ start, end, renderedText }) => ({
            from: offset + start,
            to: offset + end,
            decoration: replaceText(new TextWidget(renderedText, CSS_CLASSES.SMART_DASH))
        }))
        : [];
