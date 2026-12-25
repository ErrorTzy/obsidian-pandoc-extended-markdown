import type { TextStyle } from '../../shared/textStyles/textStyles';

import { CSS_CLASSES } from '../../core/constants';
import { appendStyledText } from '../../shared/textStyles/textStyleMarkup';
import { BaseWidget } from './BaseWidget';
import { createElement } from './elements';

/** Plain text, such as the dash which is shown for `--`. */
export class TextWidget extends BaseWidget {
    constructor(private readonly text: string, private readonly className: string) {
        super();
    }

    protected render(): HTMLElement {
        return createElement('span', this.className, this.text);
    }

    eq(other: TextWidget): boolean {
        return other.text === this.text && other.className === this.className;
    }
}

export class ScriptWidget extends BaseWidget {
    constructor(
        private readonly tag: 'sup' | 'sub',
        /** The source between the delimiters. */
        private readonly content: string,
        private readonly styles: readonly TextStyle[]
    ) {
        super();
    }

    protected render(): HTMLElement {
        const element = createElement(
            this.tag, this.tag === 'sup' ? CSS_CLASSES.SUPERSCRIPT : CSS_CLASSES.SUBSCRIPT);
        appendStyledText(element, this.content, this.styles);
        return element;
    }

    eq(other: ScriptWidget): boolean {
        return other.tag === this.tag && other.content === this.content &&
            other.styles.join() === this.styles.join();
    }
}
