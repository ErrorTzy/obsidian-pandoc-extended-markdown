import { Setting } from 'obsidian';

interface OrderListItem<Id extends string> {
    id: Id;
    displayName: string;
    marker: string;
}

export interface OrderListOptions<Id extends string> {
    /** Is part of the class names, as in `pem-<name>-order-list`. */
    name: string;
    /** Get the shown items in their order. */
    getItems(): readonly OrderListItem<Id>[];
    /** Get the whole order, also of items which are not shown. */
    getOrder(): readonly Id[];
    saveOrder(order: Id[]): Promise<void>;
    defaultOrder: readonly Id[];
}

interface MoveButton {
    text: string;
    getTarget: (index: number, lastIndex: number) => number;
}

const MOVE_BUTTONS: readonly MoveButton[] = [
    { text: 'Move up', getTarget: index => index - 1 },
    { text: 'Move down', getTarget: index => index + 1 },
    { text: 'Move to top', getTarget: () => 0 },
    { text: 'Move to bottom', getTarget: (_index, lastIndex) => lastIndex }
];

/** A list in the settings, whose selected item can be moved with buttons and arrow keys. */
export class OrderList<Id extends string> {
    private readonly listEl: HTMLElement;
    private readonly buttons: HTMLButtonElement[];
    private selectedId: Id | null = null;

    constructor(setting: Setting, private readonly options: OrderListOptions<Id>) {
        const { name } = options;
        setting.infoEl.addClass('pem-panel-order-info');
        const container = setting.controlEl.createDiv({
            cls: `pem-panel-order-container pem-${name}-order-container`
        });
        this.listEl = container.createDiv({
            cls: `pem-panel-order-list pem-${name}-order-list`,
            attr: { role: 'listbox', tabindex: '0' }
        });
        this.listEl.addEventListener('keydown', event => {
            if (this.selectedId !== null && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                event.preventDefault();
                this.moveSelected(index => event.key === 'ArrowUp' ? index - 1 : index + 1);
            }
        });

        const buttonsEl = container.createDiv({ cls: 'pem-panel-order-buttons' });
        const addButton = (text: string, onClick: () => void): HTMLButtonElement => {
            const button = buttonsEl.createEl('button', { text, cls: 'pem-panel-order-button' });
            button.addEventListener('click', onClick);
            return button;
        };
        this.buttons = MOVE_BUTTONS.map(({ text, getTarget }) =>
            addButton(text, () => this.moveSelected(getTarget)));
        addButton('Restore to Default', () => {
            this.selectedId = null;
            this.save([...options.defaultOrder]);
        });
        this.refresh();
    }

    /** Show the items again, which can be other ones than before. */
    refresh(): void {
        const hadFocus = this.listEl.contains(document.activeElement);
        this.listEl.empty();
        this.options.getItems().forEach(item => this.renderItem(item));
        this.showSelection();
        if (hadFocus) {
            this.listEl.querySelector<HTMLElement>('.is-selected')?.focus();
        }
    }

    private renderItem({ id, displayName, marker }: OrderListItem<Id>): void {
        const { name } = this.options;
        const itemEl = this.listEl.createDiv({
            cls: `pem-panel-order-item pem-${name}-order-item`,
            attr: { role: 'option', tabindex: '0', 'data-id': id }
        });
        itemEl.createSpan({ text: marker, cls: `pem-${name}-order-marker` });
        itemEl.createSpan({ text: displayName, cls: `pem-${name}-order-label` });

        const select = (): void => {
            this.selectedId = id;
            this.showSelection();
        };
        itemEl.addEventListener('click', select);
        itemEl.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                select();
            }
        });
    }

    private showSelection(): void {
        const items = this.options.getItems();
        const index = items.findIndex(({ id }) => id === this.selectedId);
        if (index < 0) {
            this.selectedId = null;
        }
        Array.from(this.listEl.children).forEach((itemEl, itemIndex) => {
            itemEl.classList.toggle('is-selected', itemIndex === index);
            itemEl.setAttribute('aria-selected', String(itemIndex === index));
        });
        MOVE_BUTTONS.forEach(({ getTarget }, buttonIndex) => {
            const target = getTarget(index, items.length - 1);
            this.buttons[buttonIndex].disabled = index < 0 || target === index || !items[target];
        });
    }

    /** Move the selected item to the place of another shown one, past any hidden ones. */
    private moveSelected(getTarget: MoveButton['getTarget']): void {
        const items = this.options.getItems();
        const index = items.findIndex(({ id }) => id === this.selectedId);
        const targetIndex = getTarget(index, items.length - 1);
        const target = items[targetIndex];
        if (index < 0 || !target || targetIndex === index) {
            return;
        }
        const { id: selectedId } = items[index];
        const order = this.options.getOrder().filter(id => id !== selectedId);
        order.splice(order.indexOf(target.id) + (targetIndex > index ? 1 : 0), 0, selectedId);
        this.save(order);
    }

    private save(order: Id[]): void {
        void this.options.saveOrder(order);
        this.refresh();
    }
}
