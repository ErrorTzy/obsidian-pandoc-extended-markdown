import type { WidgetType } from '@codemirror/view';

import { Decoration } from '@codemirror/view';

/** Show a widget instead of some source, or nothing at all. */
export function replaceText(widget?: WidgetType): Decoration {
    return Decoration.replace({ widget, inclusive: false });
}
