import { StateField } from '@codemirror/state';

interface TooltipOptions {
  delay?: number;
}

interface WorkspaceMock {
  on: jest.Mock;
  getActiveViewOfType: jest.Mock;
  getActiveFile: jest.Mock<TFile | null, []>;
  getLeavesOfType: jest.Mock<WorkspaceLeaf[], [string]>;
  getRightLeaf: jest.Mock<WorkspaceLeaf | null, [boolean]>;
  revealLeaf: jest.Mock<void, [WorkspaceLeaf]>;
  detachLeavesOfType: jest.Mock<void, [string]>;
  trigger: jest.Mock;
  setActiveLeaf: jest.Mock<void, [WorkspaceLeaf, { focus: boolean }]>;
  updateOptions: jest.Mock;
}

interface CreateElOptions {
  value?: string;
  text?: string;
  cls?: string;
  type?: string;
  value?: string;
  href?: string;
  attr?: Record<string, string>;
}

type ExtendedElement = HTMLElement & {
  empty: () => void;
  createEl: (tag: string, opts?: CreateElOptions) => ExtendedElement;
  createDiv: (opts?: CreateElOptions) => ExtendedElement;
  createSpan: (opts?: CreateElOptions) => ExtendedElement;
  appendText: (text: string) => void;
  addClass: (cls: string) => void;
  removeClass: (cls: string) => void;
  setText: (text: string) => void;
};

type ToggleChangeHandler = (value: boolean) => void | Promise<void>;
type TextChangeHandler = (value: string) => void | Promise<void>;

function ensureCssHelpers(): void {
  const toKebabCase = (property: string) =>
    property.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);

  if (typeof HTMLElement !== 'undefined') {
    const elementProto = HTMLElement.prototype as HTMLElement & {
      setCssProps?: (props: Record<string, string>) => void;
    };
    if (typeof elementProto.setCssProps !== 'function') {
      elementProto.setCssProps = function setCssProps(props: Record<string, string>) {
        Object.entries(props).forEach(([property, value]) => {
          this.style.setProperty(toKebabCase(property), value);
        });
      };
    }
  }

  if (typeof Element !== 'undefined') {
    const elementProto = Element.prototype as unknown as {
      instanceOf?: (constructor: typeof Element) => boolean;
    };
    if (typeof elementProto.instanceOf !== 'function') {
      elementProto.instanceOf = function instanceOf(constructor: typeof Element) {
        return this instanceof constructor;
      };
    }
  }

  if (typeof SVGElement !== 'undefined') {
    const svgProto = SVGElement.prototype as SVGElement & {
      setCssProps?: (props: Record<string, string>) => void;
    };
    if (typeof svgProto.setCssProps !== 'function') {
      svgProto.setCssProps = function setCssProps(props: Record<string, string>) {
        Object.entries(props).forEach(([property, value]) => {
          this.style.setProperty(toKebabCase(property), value);
        });
      };
    }
  }
}

ensureCssHelpers();

function enhanceElement(element: HTMLElement): ExtendedElement {
  const extended = element as ExtendedElement;
  extended.empty = function empty() {
    this.innerHTML = '';
  };
  extended.createEl = function createEl(tag: string, opts?: CreateElOptions) {
    const newEl = enhanceElement(document.createElement(tag));
    if (opts?.text) newEl.textContent = opts.text;
    if (opts?.cls) newEl.className = opts.cls;
    if (opts?.type) newEl.setAttribute('type', opts.type);
    if (opts?.value !== undefined) newEl.setAttribute('value', opts.value);
    if (opts?.href) newEl.setAttribute('href', opts.href);
    if (opts?.attr) {
      Object.entries(opts.attr).forEach(([key, value]) => {
        newEl.setAttribute(key, value);
      });
    }
    this.appendChild(newEl);
    return newEl;
  };
  extended.createDiv = function createDiv(opts?: CreateElOptions) {
    return this.createEl('div', opts);
  };
  extended.appendText = function appendText(text: string) {
    this.append(text);
  };
  extended.createSpan = function createSpan(opts?: CreateElOptions) {
    return this.createEl('span', opts);
  };
  extended.addClass = function addClass(cls: string) {
    this.classList.add(cls);
  };
  extended.removeClass = function removeClass(cls: string) {
    this.classList.remove(cls);
  };
  extended.setText = function setText(text: string) {
    this.textContent = text;
  };
  return extended;
}

export class Plugin {
  app: App;
  manifest: unknown;
  constructor(app: App, manifest: unknown) {
    this.app = app;
    this.manifest = manifest;
  }
  loadData(): Promise<Record<string, unknown>> { return Promise.resolve({}); }
  saveData(): Promise<void> { return Promise.resolve(); }
  registerEditorExtension(): void {}
  registerMarkdownPostProcessor(): void {}
  registerView(): void {}
  addRibbonIcon(): void {}
  registerEditorSuggest(): void {}
  addSettingTab(): void {}
  addCommand = jest.fn();
  registerEvent(): void {}
  registerHoverLinkSource(): void {}
}

export function setTooltip(element: HTMLElement, text: string, _options?: TooltipOptions) {
  // Mock implementation - just set a data attribute for testing
  element.setAttribute('data-tooltip', text);
}

export function renderMath(source: string, display: boolean): HTMLElement {
  const element = document.createElement('span');
  element.className = display ? 'math math-block' : 'math math-inline';
  element.textContent = source;
  return element;
}

export function loadMathJax(): Promise<void> {
  return Promise.resolve();
}

export function finishRenderMath(): Promise<void> {
  return Promise.resolve();
}

export class MarkdownPostProcessorContext {
  getSectionInfo() {
    return {
      text: '',
      lineStart: 0,
      lineEnd: 0
    };
  }
}

export class Component {
  private isLoaded = false;
  private readonly children = new Set<Component>();

  load(): void {
    if (!this.isLoaded) {
      this.isLoaded = true;
      this.onload();
      this.children.forEach(child => child.load());
    }
  }
  onload(): void {}
  unload(): void {
    if (this.isLoaded) {
      this.isLoaded = false;
      this.children.forEach(child => child.unload());
      this.onunload();
    }
  }
  onunload(): void {}
  addChild<T extends Component>(child: T): T {
    this.children.add(child);
    if (this.isLoaded) child.load();
    return child;
  }
  removeChild<T extends Component>(child: T): T {
    this.children.delete(child);
    child.unload();
    return child;
  }
}

export class MarkdownRenderChild extends Component {
  containerEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    super();
    this.containerEl = containerEl;
  }
}

export const MarkdownRenderer = {
  render: jest.fn(async (
    _app: App,
    markdown: string,
    element: HTMLElement
  ): Promise<void> => {
    markdown.split(/\n{2,}/).forEach(block => appendMockMarkdownBlock(element, block));
  })
};

function appendMockMarkdownBlock(element: HTMLElement, markdown: string): void {
  const lines = markdown.split('\n');
  if (/^\s*[-+*]\s*$/.test(lines[0]) && lines.length > 1) {
    const list = document.createElement('ul');
    const item = document.createElement('li');
    const body = lines.slice(1)
      .map(line => line.startsWith(' ') ? line.slice(1) : line)
      .join('\n');
    appendMockMarkdownBlock(item, body);
    list.appendChild(item);
    element.appendChild(list);
    return;
  }
  const quotedLines = lines.map(line => line.match(/^ {0,3}> ?(.*)$/));
  if (quotedLines.every(Boolean)) {
    const blockquote = document.createElement('blockquote');
    appendMockMarkdownBlock(
      blockquote,
      quotedLines.map(match => match?.[1] ?? '').join('\n')
    );
    element.appendChild(blockquote);
    return;
  }

  const listItems = lines.map(line => line.match(/^\s*[-+*]\s+(.+)$/));
  if (listItems.every(Boolean)) {
    const list = document.createElement('ul');
    listItems.forEach(match => {
      const item = document.createElement('li');
      appendMockInlineMarkdown(item, match?.[1] ?? '');
      list.appendChild(item);
    });
    element.appendChild(list);
    return;
  }

  const paragraph = document.createElement('p');
  appendMockInlineMarkdown(paragraph, markdown.replace(/\\([#().+*_-])/g, '$1'));
  element.appendChild(paragraph);
}

function appendMockInlineMarkdown(element: HTMLElement, markdown: string): void {
  const inline = /(\*\*([^*]+)\*\*|__([^_]+)__|\[([^\]]+)\]\(([^)]+)\)|\*([^*]+)\*|(?<![A-Za-z0-9])_([^_]+)_(?![A-Za-z0-9])|`([^`]+)`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = inline.exec(markdown)) !== null) {
    element.appendChild(document.createTextNode(markdown.slice(lastIndex, match.index)));
    const child = document.createElement(
      match[2] || match[3] ? 'strong' : match[4] ? 'a' : match[8] ? 'code' : 'em'
    );
    child.textContent = match[2] ?? match[3] ?? match[4] ?? match[6] ?? match[7] ?? match[8];
    if (child instanceof HTMLAnchorElement) {
      child.setAttribute('href', match[5]);
    }
    element.appendChild(child);
    lastIndex = match.index + match[0].length;
  }

  element.appendChild(document.createTextNode(markdown.slice(lastIndex)));
}

export class ItemView {
  contentEl: ExtendedElement;
  app: App;
  constructor(leaf: WorkspaceLeaf) {
    this.contentEl = enhanceElement(document.createElement('div'));
    this.app = new App();
  }
  onOpen(): Promise<void> { return Promise.resolve(); }
  onClose(): Promise<void> { return Promise.resolve(); }
  getViewType(): string { return ''; }
  getDisplayText(): string { return ''; }
  getIcon(): string { return ''; }
  registerEvent(): void {}
}

export class WorkspaceLeaf {
  app: App;
  view?: MarkdownView;
  constructor(app: App) {
    this.app = app;
  }
  setViewState(): Promise<void> { return Promise.resolve(); }
}

type KeyHandler = (event: KeyboardEvent) => unknown;

export class Scope {
  readonly handlers: Array<{ key: string | null; func: KeyHandler }> = [];
  constructor(readonly parent?: Scope) {}
  register(_modifiers: string[] | null, key: string | null, func: KeyHandler): void {
    this.handlers.push({ key, func });
  }
  handle(event: KeyboardEvent): unknown {
    const own = this.handlers.find(({ key }) => key === event.key);
    return own ? own.func(event) : this.parent?.handle(event);
  }
}

/** As in Obsidian, the scope on top gets the keys before any element does. */
export class Keymap {
  static isModEvent(_event: unknown): boolean {
    return false;
  }
  private readonly scopes: Scope[] = [];
  private readonly onKey = (event: KeyboardEvent) => {
    if (this.scopes[this.scopes.length - 1].handle(event) !== false) return;
    event.preventDefault();
    event.stopPropagation();
  };
  pushScope(scope: Scope): void {
    if (this.scopes.length === 0) window.addEventListener('keydown', this.onKey, true);
    this.scopes.push(scope);
  }
  popScope(scope: Scope): void {
    if (this.scopes.includes(scope)) this.scopes.splice(this.scopes.lastIndexOf(scope), 1);
    if (this.scopes.length === 0) window.removeEventListener('keydown', this.onKey, true);
  }
}

export class Modal {
  scope = new Scope();
  app: App;
  modalEl: ExtendedElement;
  titleEl: ExtendedElement;
  contentEl: ExtendedElement;
  containerEl: ExtendedElement;

  constructor(app: App) {
    this.app = app;
    this.containerEl = enhanceElement(document.createElement('div'));
    this.modalEl = this.containerEl;
    this.titleEl = this.containerEl.createDiv({ cls: 'modal-title' });
    this.contentEl = this.containerEl.createDiv({ cls: 'modal-content' });
    this.scope.register([], 'Escape', () => this.close());
  }

  open(): void {
    (this.app as unknown as { keymap?: Keymap }).keymap?.pushScope(this.scope);
    this.onOpen();
  }
  close(): void {
    (this.app as unknown as { keymap?: Keymap }).keymap?.popScope(this.scope);
    this.onClose();
  }
  onOpen(): void {}
  onClose(): void {}
}
export class Notice {
  message: string;
  timeout?: number;
  constructor(message: string, timeout?: number) {
    this.message = message;
    this.timeout = timeout;
  }
}
export class PluginSettingTab {
  app: App;
  plugin: unknown;
  containerEl: ExtendedElement;

  constructor(app: App, plugin: unknown) {
    this.app = app;
    this.plugin = plugin;
    this.containerEl = enhanceElement(document.createElement('div'));
  }
}

class ToggleComponent {
  private inputEl: HTMLInputElement;

  constructor(containerEl: HTMLElement) {
    this.inputEl = document.createElement('input');
    this.inputEl.type = 'checkbox';
    containerEl.appendChild(this.inputEl);
  }

  setValue(value: boolean): this {
    this.inputEl.checked = value;
    return this;
  }

  onChange(callback: ToggleChangeHandler): this {
    this.inputEl.addEventListener('change', () => {
      void callback(this.inputEl.checked);
    });
    return this;
  }
}

class TextComponent {
  inputEl: HTMLInputElement;

  constructor(containerEl: HTMLElement) {
    this.inputEl = document.createElement('input');
    containerEl.appendChild(this.inputEl);
  }

  setValue(value: string): this {
    this.inputEl.value = value;
    return this;
  }

  setPlaceholder(value: string): this {
    this.inputEl.placeholder = value;
    return this;
  }

  setDisabled(value: boolean): this {
    this.inputEl.disabled = value;
    return this;
  }

  onChange(callback: TextChangeHandler): this {
    this.inputEl.addEventListener('input', () => {
      void callback(this.inputEl.value);
    });
    return this;
  }
}

class TextAreaComponent {
  inputEl: HTMLTextAreaElement;

  constructor(containerEl: HTMLElement) {
    this.inputEl = document.createElement('textarea');
    containerEl.appendChild(this.inputEl);
  }

  setValue(value: string): this {
    this.inputEl.value = value;
    return this;
  }

  onChange(callback: TextChangeHandler): this {
    this.inputEl.addEventListener('input', () => {
      void callback(this.inputEl.value);
    });
    return this;
  }
}

class DropdownComponent {
  selectEl: HTMLSelectElement;

  constructor(containerEl: HTMLElement) {
    this.selectEl = document.createElement('select');
    containerEl.appendChild(this.selectEl);
  }

  addOptions(options: Record<string, string>): this {
    Object.entries(options).forEach(([value, text]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      this.selectEl.appendChild(option);
    });
    return this;
  }

  setValue(value: string): this {
    this.selectEl.value = value;
    return this;
  }

  onChange(callback: TextChangeHandler): this {
    this.selectEl.addEventListener('change', () => {
      void callback(this.selectEl.value);
    });
    return this;
  }
}

class ButtonComponent {
  buttonEl: HTMLButtonElement;

  constructor(containerEl: HTMLElement) {
    this.buttonEl = document.createElement('button');
    containerEl.appendChild(this.buttonEl);
  }

  setButtonText(value: string): this {
    this.buttonEl.textContent = value;
    return this;
  }

  setCta(): this {
    this.buttonEl.classList.add('mod-cta');
    return this;
  }

  setDisabled(value: boolean): this {
    this.buttonEl.disabled = value;
    return this;
  }

  onClick(callback: () => void | Promise<void>): this {
    this.buttonEl.addEventListener('click', () => {
      void callback();
    });
    return this;
  }
}

class ExtraButtonComponent extends ButtonComponent {
  setIcon(value: string): this {
    this.buttonEl.dataset.icon = value;
    return this;
  }

  setTooltip(value: string): this {
    this.buttonEl.title = value;
    return this;
  }
}

export class Setting {
  settingEl: ExtendedElement;
  infoEl: ExtendedElement;
  controlEl: ExtendedElement;
  components: unknown[] = [];

  constructor(containerEl: HTMLElement) {
    this.settingEl = enhanceElement(document.createElement('div'));
    this.settingEl.className = 'setting-item';
    this.infoEl = this.settingEl.createDiv({ cls: 'setting-item-info' });
    this.controlEl = this.settingEl.createDiv({ cls: 'setting-item-control' });
    containerEl.appendChild(this.settingEl);
  }

  setName(name: string): this {
    this.infoEl.createDiv({ text: name, cls: 'setting-item-name' });
    return this;
  }

  setDesc(description: string): this {
    this.infoEl.createDiv({ text: description, cls: 'setting-item-description' });
    return this;
  }

  setHeading(): this {
    this.settingEl.classList.add('setting-item-heading');
    return this;
  }

  addToggle(callback: (toggle: ToggleComponent) => void): this {
    const component = new ToggleComponent(this.controlEl);
    this.components.push(component);
    callback(component);
    return this;
  }

  addText(callback: (text: TextComponent) => void): this {
    const component = new TextComponent(this.controlEl);
    this.components.push(component);
    callback(component);
    return this;
  }

  addTextArea(callback: (text: TextAreaComponent) => void): this {
    const component = new TextAreaComponent(this.controlEl);
    this.components.push(component);
    callback(component);
    return this;
  }

  addDropdown(callback: (dropdown: DropdownComponent) => void): this {
    const component = new DropdownComponent(this.controlEl);
    this.components.push(component);
    callback(component);
    return this;
  }

  addButton(callback: (button: ButtonComponent) => void): this {
    const component = new ButtonComponent(this.controlEl);
    this.components.push(component);
    callback(component);
    return this;
  }

  addExtraButton(callback: (button: ExtraButtonComponent) => void): this {
    const component = new ExtraButtonComponent(this.controlEl);
    this.components.push(component);
    callback(component);
    return this;
  }
}
export class App {
  workspace: WorkspaceMock = {
    on: jest.fn(),
    getActiveViewOfType: jest.fn(),
    getActiveFile: jest.fn<TFile | null, []>().mockReturnValue(null),
    getLeavesOfType: jest.fn<WorkspaceLeaf[], [string]>().mockReturnValue([]),
    getRightLeaf: jest.fn<WorkspaceLeaf | null, [boolean]>().mockReturnValue(null),
    revealLeaf: jest.fn(),
    detachLeavesOfType: jest.fn(),
    trigger: jest.fn(),
    setActiveLeaf: jest.fn(),
    updateOptions: jest.fn()
  };
  vault = {
    adapter: {
      getBasePath: jest.fn(() => '/vault'),
      getFullPath: jest.fn((path: string) => `/vault/${path}`),
      exists: jest.fn(() => Promise.resolve(false)),
      mkdir: jest.fn(() => Promise.resolve()),
      write: jest.fn(() => Promise.resolve())
    },
    config: {}
  };
  metadataCache = {
    getCache: jest.fn(() => null),
    getFirstLinkpathDest: jest.fn(() => null)
  };
}
export class MarkdownView {
  file: TFile | null = null;
  editor: Editor = new Editor();
}
export class Editor {
  cm?: {
    dom?: HTMLElement;
    contentDOM?: HTMLElement;
  };

  getValue(): string { return ''; }
  setCursor(_pos: EditorPosition): void {}
  scrollIntoView(_range: { from: EditorPosition; to: EditorPosition }, _center?: boolean): void {}
  getLine(): string { return ''; }
  cursorCoords(_force: boolean, _mode?: 'local' | 'page'): { top: number } | null {
    return { top: 0 };
  }
}
export class EditorSuggest {
  constructor(_plugin: unknown) {}
}
export interface HoverLinkSource {
  display: string;
  defaultMod: boolean;
}
export interface EditorPosition {
  line: number;
  ch: number;
}
export class TAbstractFile {
  path: string;
  name: string;
  constructor(path = '') {
    this.path = path;
    this.name = path.split('/').pop() ?? path;
  }
}
export class TFile extends TAbstractFile {
  basename: string;
  extension: string;
  constructor(path = '') {
    super(path);
    this.extension = this.name.split('.').slice(1).pop() ?? '';
    this.basename = this.name.replace(/\.[^.]+$/, '');
  }
}
export class Menu {
  /** The menu which was shown last. */
  static shown?: Menu;
  readonly items: MenuItem[] = [];

  addItem(callback: (item: MenuItem) => void): this {
    const item = new MenuItem();
    callback(item);
    this.items.push(item);
    return this;
  }
  addSeparator(): this { return this; }
  showAtPosition(): this {
    Menu.shown = this;
    return this;
  }
}
class MenuItem {
  title = '';
  isChecked = false;
  isDisabled = false;
  isLabel = false;
  click: () => void = () => undefined;

  setTitle(title: string): this { this.title = title; return this; }
  setIcon(): this { return this; }
  setChecked(isChecked: boolean): this { this.isChecked = isChecked; return this; }
  setDisabled(isDisabled: boolean): this { this.isDisabled = isDisabled; return this; }
  setIsLabel(isLabel: boolean): this { this.isLabel = isLabel; return this; }
  onClick(callback: () => void): this { this.click = callback; return this; }
}
export const Platform = {
  isDesktop: true
};

export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/');
}

// The fields which Obsidian adds to its editors. Editors in tests only have those they are created with.
const defineField = <T>(value: T): StateField<T> =>
  StateField.define<T>({ create: () => value, update: current => current });

export const editorInfoField = defineField<unknown>(null);
export const editorEditorField = defineField<unknown>(null);
export const editorLivePreviewField = defineField(true);

export function setIcon(element: HTMLElement, icon: string): void {
  element.dataset.icon = icon;
}

export function getLinkpath(linktext: string): string {
  return linktext.split(/[#|]/)[0];
}

export function parseLinktext(linktext: string): { path: string; subpath: string } {
  const path = getLinkpath(linktext);
  return { path, subpath: linktext.slice(path.length) };
}

export const resolveSubpath = jest.fn((_cache: unknown, _subpath: string): unknown => null);
