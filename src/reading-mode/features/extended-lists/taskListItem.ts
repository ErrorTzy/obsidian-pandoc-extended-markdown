import { TaskState } from '../../../shared/lists/taskCheckbox';

export interface RenderedTaskItem {
    taskState: TaskState;
    taskCharacter?: ' ' | 'x' | 'X';
    dataLine?: number;
}

const BLOCKS = 'p, ul, ol, dl, div, blockquote, pre, table';

export function appendExtendedListItemContent(
    item: HTMLLIElement,
    data: RenderedTaskItem,
    content: DocumentFragment
): void {
    if (data.taskState === null) {
        item.appendChild(content);
        return;
    }
    const checkbox = createCheckbox(item, data);
    // Obsidian also has the checkbox in the first paragraph, and nothing else can be in a label.
    const blocks = Array.from(content.children).filter(child => child.matches(BLOCKS));
    if (blocks.length > 0) {
        const isFirst = content.firstChild === blocks[0] && blocks[0].tagName === 'P';
        (isFirst ? blocks[0] : content).prepend(checkbox);
        item.appendChild(content);
        return;
    }
    const label = document.createElement('label');
    label.append(checkbox, content);
    item.appendChild(label);
}

function createCheckbox(item: HTMLLIElement, data: RenderedTaskItem): HTMLInputElement {

    const taskCharacter = data.taskCharacter ?? (
        data.taskState === 'checked' ? 'x' : ' '
    );
    const checkbox = document.createElement('input');

    item.classList.add('task-list-item');
    if (data.taskState === 'checked') {
        item.classList.add('is-checked');
    }
    item.dataset.task = taskCharacter;

    checkbox.className = 'task-list-item-checkbox';
    checkbox.type = 'checkbox';
    checkbox.checked = data.taskState === 'checked';
    checkbox.dataset.task = taskCharacter;

    if (data.dataLine !== undefined) {
        const dataLine = String(data.dataLine);
        item.dataset.line = dataLine;
        checkbox.dataset.line = dataLine;
    }
    return checkbox;
}
