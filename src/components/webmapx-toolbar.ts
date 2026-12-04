import { LitElement, html, css } from 'lit';
import { customElement, queryAssignedElements, property } from 'lit/decorators.js';
import type { ToolManager } from '../tools/tool-manager';
import type { WebmapxMapElement } from './webmapx-map';
import {
  resolveToolbarSelectionState,
  toolbarOwnsTool,
  type ToolSelectEventDetail
} from './internal/tool-selection-scope';

@customElement('webmapx-toolbar')
export class WebmapxToolbar extends LitElement {
  @property({ type: String, reflect: true }) orientation = 'vertical';
  /** Each button shows its tool's name beside the icon (the expanded rail). */
  @property({ type: Boolean, reflect: true }) labels = false;

  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      flex-wrap: wrap; /* Allow wrapping to new column */
      flex: 0 0 auto;
      background: var(--webmapx-toolbar-bg, rgb(var(--color-surface-rgb, 255 255 255) / var(--webmapx-surface-alpha, 1)));
      -webkit-backdrop-filter: var(--webmapx-surface-blur, none);
      backdrop-filter: var(--webmapx-surface-blur, none);
      border: var(--webmapx-surface-border, 1px solid var(--color-border-light, #e2e7ec));
      border-radius: var(--webmapx-toolbar-radius, var(--webmapx-surface-radius, 6px));
      height: fit-content;
      /* Set by the control group: a ::slotted rule there loses to this :host. */
      align-self: var(--webmapx-toolbar-align-self, stretch);
      width: fit-content;
      padding: var(--webmapx-toolbar-padding, 0);
      gap: var(--webmapx-toolbar-gap, 0);
      pointer-events: none;
      box-shadow: var(--webmapx-surface-shadow, 0 1px 2px rgba(16, 24, 40, 0.07));
    }

    ::slotted(*) {
      pointer-events: auto;
    }

    ::slotted(sl-button) {
      margin: 0;
      width: var(--webmapx-toolbar-button-size, var(--webmapx-hit-size, 36px));
      height: var(--webmapx-toolbar-button-size, var(--webmapx-hit-size, 36px));
      --sl-input-border-color: transparent;
      --sl-input-border-radius-small: var(--webmapx-radius-sm, 4px);
      --sl-input-border-radius-medium: var(--webmapx-radius-sm, 4px);
      --sl-input-border-radius-large: var(--webmapx-radius-sm, 4px);
    }

    slot[name="before"]::slotted(*),
    slot[name="after"]::slotted(*) {
      pointer-events: auto;
    }

    :host([orientation="vertical"]) {
      flex-direction: column;
      max-height: var(--webmapx-toolbar-max-height, 100%);
    }

    :host([orientation="vertical"]) ::slotted(sl-button) {
      box-shadow: inset 0 -1px 0 var(--webmapx-toolbar-separator-color, transparent);
    }

    :host([orientation="vertical"]) ::slotted(sl-button[data-toolbar-last="true"]) {
      box-shadow: none;
    }

    /* The same dividers between buttons in a row: on the trailing edge. */
    :host([orientation="horizontal"]) ::slotted(sl-button) {
      box-shadow: inset -1px 0 0 var(--webmapx-toolbar-separator-color, transparent);
    }

    :host([orientation="horizontal"]) ::slotted(sl-button[data-toolbar-last="true"]) {
      box-shadow: none;
    }

    :host([orientation="horizontal"]) {
      flex-direction: row;
      max-width: var(--webmapx-toolbar-max-width, 100%);
    }

    /* Labelled rail: rows as wide as the longest name. It scrolls instead of
       wrapping: a column-wrapped flex box does not grow wider, so a second
       column of labelled rows lands outside the card. Clipping is harmless
       here, since a labelled rail shows no tooltips. */
    :host([labels][orientation="vertical"]) {
      flex-wrap: nowrap;
      overflow-y: auto;
    }

    :host([labels]) ::slotted(sl-button) {
      flex: none;
      width: auto;
      min-width: var(--webmapx-toolbar-labelled-min-width, 9rem);
    }

    /* Horizontal and labelled: the name goes under the icon, so a button is
       as tall as both and only as wide as its name. */
    :host([labels][orientation="horizontal"]) ::slotted(sl-button) {
      height: auto;
      min-width: var(--webmapx-toolbar-labelled-min-width-horizontal, 4.5rem);
    }
  `;

  @queryAssignedElements()
  buttons!: HTMLElement[];

  private toolManager: ToolManager | null = null;
  private toolPanel: HTMLElement | null = null;
  private boundHandleToolActivated = (e: Event) => this.handleToolActivated(e as CustomEvent);
  private boundHandleToolDeactivated = (e: Event) => this.handleToolDeactivated(e as CustomEvent);
  private boundHandleToolSelect = (e: Event) => this.handleToolSelect(e as CustomEvent);
  private boundHandlePanelClose = (e: Event) => this.handlePanelClose(e as CustomEvent);

  connectedCallback(): void {
    super.connectedCallback();

    this.setAttribute('role', 'toolbar');
    this.setAttribute('aria-orientation', this.orientation);

    // Try to get ToolManager from parent map element
    const mapHost = this.closest('webmapx-map') as WebmapxMapElement | null;
    if (mapHost?.toolManager) {
      this.toolManager = mapHost.toolManager;
    }

    // Listen for tool activation/deactivation events to sync button states
    mapHost?.addEventListener('webmapx-tool-activated', this.boundHandleToolActivated);
    mapHost?.addEventListener('webmapx-tool-deactivated', this.boundHandleToolDeactivated);
    mapHost?.addEventListener('webmapx-tool-select', this.boundHandleToolSelect);

    this.toolPanel = this.resolveToolPanel();
    this.toolPanel?.addEventListener('webmapx-panel-close', this.boundHandlePanelClose);

    this.addEventListener('keydown', this.handleArrowKeys);

    // Apply separators after first render/slot distribution.
    queueMicrotask(() => this.applyToolbarSeparators());
  }

  disconnectedCallback(): void {
    const mapHost = this.closest('webmapx-map');
    mapHost?.removeEventListener('webmapx-tool-activated', this.boundHandleToolActivated);
    mapHost?.removeEventListener('webmapx-tool-deactivated', this.boundHandleToolDeactivated);
    mapHost?.removeEventListener('webmapx-tool-select', this.boundHandleToolSelect);
    this.toolPanel?.removeEventListener('webmapx-panel-close', this.boundHandlePanelClose);
    this.removeEventListener('keydown', this.handleArrowKeys);
    this.toolPanel = null;
    this.toolManager = null;
    super.disconnectedCallback();
  }

  handleSlotChange() {
    // Re-bind click listeners when slot content changes
    const slottedButtons = this.buttons.filter((btn) => btn.tagName.toLowerCase() === 'sl-button');
    slottedButtons.forEach((btn) => {
      btn.removeAttribute('data-toolbar-first');
      btn.removeAttribute('data-toolbar-last');
    });
    // The rail no longer clips its children (that would cut off the CSS
    // tooltips), so the end buttons round their own outer corners instead.
    slottedButtons[0]?.setAttribute('data-toolbar-first', 'true');
    slottedButtons[slottedButtons.length - 1]?.setAttribute('data-toolbar-last', 'true');

    this.buttons.forEach(btn => {
      // Remove old listener to avoid duplicates if slot changes multiple times
      btn.removeEventListener('click', this.boundHandleClick);
      btn.addEventListener('click', this.boundHandleClick);
    });

    this.applyRovingTabindex();
    this.applyToolbarSeparators();
  }

  /** Roving tabindex: first focusable button gets tabindex=0, rest get -1. */
  private applyRovingTabindex(activeBtn?: HTMLElement): void {
    const btns = this.focusableButtons();
    btns.forEach(btn => btn.setAttribute('tabindex', '-1'));
    const target = activeBtn ?? btns.find(b => b.getAttribute('variant') === 'primary') ?? btns[0];
    target?.setAttribute('tabindex', '0');
  }

  /** Returns all sl-button children that are not spacers. */
  private focusableButtons(): HTMLElement[] {
    return this.buttons.filter(b => b.tagName.toLowerCase() === 'sl-button');
  }

  private handleArrowKeys = (e: KeyboardEvent): void => {
    const btns = this.focusableButtons();
    if (btns.length === 0) return;

    const current = btns.findIndex(b => b === document.activeElement || b.shadowRoot?.activeElement != null);

    // Enter/Space: activate the focused button
    if (e.key === 'Enter' || e.key === ' ') {
      if (current !== -1) {
        e.preventDefault();
        btns[current].click();
      }
      return;
    }

    const vertical = this.orientation !== 'horizontal';
    const prev = vertical ? 'ArrowUp' : 'ArrowLeft';
    const next = vertical ? 'ArrowDown' : 'ArrowRight';
    if (e.key !== prev && e.key !== next) return;
    if (current === -1) return;

    e.preventDefault();
    const dir = e.key === next ? 1 : -1;
    const target = btns[(current + dir + btns.length) % btns.length];
    this.applyRovingTabindex(target);
    target.focus();
  };

  protected updated(changedProps: Map<string, unknown>): void {
    if (changedProps.has('orientation')) {
      this.setAttribute('aria-orientation', this.orientation);
      this.applyToolbarSeparators();
    }
  }

  // Per-button rules a toolbar needs inside sl-button's shadow root. The
  // separator is the bottom edge of each button, coloured only while the
  // button is at rest. It used to be an inline `border-bottom`, and an inline
  // style outranks Shoelace's :hover border — so a hovered button's outline
  // had three sides and the grey separator for a fourth.
  private static separatorSheet: CSSStyleSheet | null = null;

  private static getSeparatorSheet(): CSSStyleSheet {
    if (!WebmapxToolbar.separatorSheet) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`
        /* The toolbar sizes the sl-button host (--webmapx-toolbar-button-size),
           but Shoelace gives the inner base a min-height of --sl-input-height-medium (40px).
           Under 40px (studio, console) the base hung out of the host and
           covered the toolbar's bottom border. */
        :host [part="base"] { height: 100%; min-height: 0; }
        /* The shared control look (--webmapx-control-*), as the map controls
           have it — instead of Shoelace's own fill and grey icon. The active
           tool (variant="primary") keeps Shoelace's accent fill. A style that
           restyles tool buttons through ::part (classroom) still wins: rules
           from outside a shadow root beat these. */
        :host [part="base"]:not(.button--primary) {
          background: var(--webmapx-control-bg, transparent);
          color: var(--webmapx-control-fg, var(--color-text-primary, #16202a));
        }
        :host [part="base"]:not(.button--primary):hover {
          background: var(--webmapx-control-hover-bg, var(--color-primary-soft, #e6f0f5));
          color: var(--webmapx-control-hover-fg, var(--color-primary, #2b6c8f));
          border-color: var(--webmapx-control-hover-border, transparent);
        }
        :host([data-toolbar-separator]) [part="base"]:not(:hover):not(:focus-visible):not(.button--primary) {
          border-bottom-color: var(--webmapx-toolbar-separator-color, var(--color-border-light, #e2e7ec));
        }`);
      WebmapxToolbar.separatorSheet = sheet;
    }
    return WebmapxToolbar.separatorSheet;
  }

  private applyToolbarSeparators(): void {
    const slottedButtons = this.buttons.filter((btn) => btn.tagName.toLowerCase() === 'sl-button');
    const sheet = WebmapxToolbar.getSeparatorSheet();
    slottedButtons.forEach((btn, idx) => {
      const isLast = idx === slottedButtons.length - 1;
      const root = (btn as HTMLElement).shadowRoot;
      if (!root) return;
      if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      root.querySelector<HTMLElement>('[part="base"]')?.style.removeProperty('border-bottom');
      btn.toggleAttribute('data-toolbar-separator', this.orientation === 'vertical' && !isLast);
    });
  }

  private boundHandleClick = (e: Event) => this.handleButtonClick(e);

  handleButtonClick(e: Event) {
    const clickedBtn = e.currentTarget as HTMLElement;
    // Look for a 'name' or 'data-tool' attribute to identify the tool
    const toolId = clickedBtn.getAttribute('name') || clickedBtn.getAttribute('data-tool');

    if (!toolId) return;

    // Check if this tool is registered with ToolManager
    const isRegisteredTool = this.toolManager?.getTool(toolId) !== undefined;

    // Use ToolManager for registered modal tools
    if (this.toolManager && isRegisteredTool) {
      this.toolManager.toggle(toolId);
      // Button state will be updated by tool events
      return;
    }

    // Fallback for non-modal tools: manual button state management and event dispatch
    const isActive = clickedBtn.hasAttribute('active') || clickedBtn.getAttribute('variant') === 'primary';

    // Deactivate all buttons (visual only — non-modal tools don't affect ToolManager state)
    this.clearActiveButtons();

    // Deactivate active ToolManager tool only when a different modal tool is being activated
    if (this.toolManager?.activeToolId && this.toolManager.getTool(toolId)) {
      this.toolManager.deactivate(this.toolManager.activeToolId);
    }

    if (!isActive) {
      // Activate the clicked button
      this.setActiveButton(toolId);

      this.dispatchEvent(new CustomEvent('webmapx-tool-select', {
        detail: { toolId, previousToolId: null, sourceToolbar: this },
        bubbles: true,
        composed: true
      }));
    } else {
      // If it was active, we just deactivated it (toggle off)
      this.dispatchEvent(new CustomEvent('webmapx-tool-select', {
        detail: { toolId: null, previousToolId: toolId, sourceToolbar: this },
        bubbles: true,
        composed: true
      }));
    }
  }

  /** Handle tool activation events from ToolManager */
  private handleToolActivated(e: CustomEvent): void {
    const { toolId } = e.detail;
    if (!this.hasButtonForTool(toolId)) {
      return;
    }
    this.clearActiveButtons();
    this.setActiveButton(toolId);
  }

  /** Handle tool deactivation events from ToolManager */
  private handleToolDeactivated(e: CustomEvent): void {
    const { toolId } = e.detail;
    if (!this.hasButtonForTool(toolId)) {
      return;
    }
    this.clearActiveButtons();
  }

  private handleToolSelect(e: CustomEvent): void {
    const detail = (e.detail ?? {}) as ToolSelectEventDetail;
    const nextActiveToolId = resolveToolbarSelectionState({
      toolIds: this.getToolIds(),
      currentActiveToolId: this.getActiveButtonToolId(),
      detail,
      ownToolbar: this
    });

    if (nextActiveToolId === undefined) {
      return;
    }

    this.clearActiveButtons();
    if (nextActiveToolId) {
      this.setActiveButton(nextActiveToolId);
    }
  }

  private handlePanelClose(e: CustomEvent): void {
    const closingToolId = e.detail?.toolId as string | null | undefined;
    if (closingToolId && this.toolManager?.getTool(closingToolId)) {
      this.toolManager.deactivate(closingToolId);
    }
    this.clearActiveButtons();
  }

  private resolveToolPanel(): HTMLElement | null {
    const controlGroup = this.closest('webmapx-control-group');
    if (controlGroup) {
      const panel = controlGroup.querySelector('webmapx-tool-panel');
      if (panel) return panel as HTMLElement;
    }
    const mapHost = this.closest('webmapx-map');
    return mapHost?.querySelector('webmapx-tool-panel') ?? null;
  }

  /** Set a specific button as active by toolId */
  private setActiveButton(toolId: string): void {
    const btn = this.buttons.find(b =>
      b.getAttribute('name') === toolId || b.getAttribute('data-tool') === toolId
    );
    if (btn) {
      btn.setAttribute('active', '');
      if (btn.tagName.toLowerCase() === 'sl-button') {
        btn.setAttribute('variant', 'primary');
      }
      this.applyRovingTabindex(btn);
    }
  }

  /** Clear active state from all buttons */
  private clearActiveButtons(): void {
    this.buttons.forEach(btn => {
      btn.removeAttribute('active');
      if (btn.tagName.toLowerCase() === 'sl-button') {
        btn.setAttribute('variant', 'default');
      }
    });
    this.applyRovingTabindex();
  }

  private hasButtonForTool(toolId: string | null | undefined): boolean {
    return toolbarOwnsTool(this.getToolIds(), toolId);
  }

  private getToolIds(): string[] {
    return this.buttons
      .map((btn) => btn.getAttribute('name') || btn.getAttribute('data-tool'))
      .filter((toolId): toolId is string => Boolean(toolId));
  }

  private getActiveButtonToolId(): string | null {
    const activeButton = this.buttons.find((btn) =>
      btn.hasAttribute('active') || btn.getAttribute('variant') === 'primary'
    );
    return activeButton?.getAttribute('name') || activeButton?.getAttribute('data-tool') || null;
  }

  render() {
    return html`
      <slot name="before"></slot>
      <slot @slotchange=${this.handleSlotChange}></slot>
      <slot name="after"></slot>
    `;
  }
}
