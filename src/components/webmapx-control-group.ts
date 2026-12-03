import { LitElement, html, css } from 'lit';
import { customElement, property, queryAssignedElements } from 'lit/decorators.js';

@customElement('webmapx-control-group')
export class WebmapxControlGroup extends LitElement {
  @property({ type: String, reflect: true }) orientation = 'vertical'; // 'vertical' | 'horizontal'
  @property({ type: String, reflect: true, attribute: 'panel-position' }) panelPosition = 'after'; // 'after' | 'before'
  @property({ type: String, reflect: true }) alignment = 'start'; // 'start' | 'end' | 'center'
  @property({ type: String, reflect: true, attribute: 'slot-anchor-y' }) slotAnchorY = 'top';
  @property({ type: String, reflect: true, attribute: 'slot-anchor-x' }) slotAnchorX = 'left';
  @property({ type: Boolean, reflect: true, attribute: 'panel-active' }) panelActive = false;
  @property({ type: String, reflect: true }) priority = 'normal'; // 'normal' | 'high'

  private panelObserver: MutationObserver | null = null;

  static styles = css`
    :host {
      display: flex;
      pointer-events: none;
      gap: var(--webmapx-space-sm, 0.5rem);
      /* Fill (and cap at 80% of) the slot-zone's main axis, so this group
         has a definite height that slotted tool panels can size against
         via max-height: 100%. */
      flex: 1 1 auto;
      min-height: 0; /* let child flex items manage their own minimums */
      max-height: var(--webmapx-panel-max-height, 90%);
      max-width: 100%;
      align-items: stretch; /* Stretch children to full available cross-size */
      /* The flex direction is reversed (see below), so main-end is where the
         group used to start: pack there to keep the group on the same edge. */
      justify-content: flex-end;
      position: relative;
      z-index: var(--webmapx-control-group-z-index, auto);
    }

    :host([priority="high"]) {
      z-index: var(--webmapx-control-group-z-index-high, 10);
    }

    /* Alignment overrides */
    :host([alignment="end"]) { align-items: flex-end; }
    :host([alignment="center"]) { align-items: center; }

    /* The panel is the FIRST child in the DOM (so the toolbar paints over it,
       which is what lets the toolbar tooltips overlap an open panel), so the
       reversed direction is the one that puts the panel *after* the toolbar. */

    /* Vertical Toolbar -> Group is Row */
    :host([orientation="vertical"]) {
      flex-direction: row-reverse;
    }
    :host([orientation="vertical"][panel-position="before"]) {
      flex-direction: row;
    }

    /* Horizontal Toolbar -> Group is Column */
    :host([orientation="horizontal"]) {
      flex-direction: column-reverse;
    }
    :host([orientation="horizontal"][panel-position="before"]) {
      flex-direction: column;
    }
    
    /* Each slotted child manages its own pointer-events */

    /* Keep the panel attached to the slot edge. A vertical group is a row, so
       its cross axis is the slot's top or bottom. */
    :host([orientation="vertical"][slot-anchor-y="top"])::slotted(webmapx-tool-panel) {
      align-self: flex-start;
    }

    :host([orientation="vertical"][slot-anchor-y="bottom"])::slotted(webmapx-tool-panel) {
      align-self: flex-end;
    }

    :host([orientation="vertical"][slot-anchor-y="middle"])::slotted(webmapx-tool-panel) {
      align-self: center;
    }

    /* When closed, the toolbar follows the same edge as the panel. */
    :host([orientation="vertical"]:not([panel-active])[slot-anchor-y="top"])::slotted(webmapx-toolbar) {
      align-self: flex-start;
    }

    :host([orientation="vertical"]:not([panel-active])[slot-anchor-y="bottom"])::slotted(webmapx-toolbar) {
      align-self: flex-end;
    }

    :host([orientation="vertical"]:not([panel-active])[slot-anchor-y="middle"])::slotted(webmapx-toolbar) {
      align-self: center;
    }

    /* A horizontal group is a column, so its cross axis is the slot's left or
       right, and both the toolbar and the panel keep to that side whether the
       panel is open or not. Handed down as custom properties, because the
       toolbar and the panel each set align-self on their own :host, and that
       outranks a ::slotted rule from here. Before, a right-hand toolbar's
       buttons jumped to the far edge of the panel as soon as it opened. */
    :host([orientation="horizontal"][slot-anchor-x="left"]) {
      --webmapx-toolbar-align-self: flex-start;
      --webmapx-panel-align-self: flex-start;
    }

    :host([orientation="horizontal"][slot-anchor-x="right"]) {
      --webmapx-toolbar-align-self: flex-end;
      --webmapx-panel-align-self: flex-end;
    }

    :host([orientation="horizontal"][slot-anchor-x="center"]) {
      --webmapx-toolbar-align-self: center;
      --webmapx-panel-align-self: center;
    }

  `;

  @queryAssignedElements()
  childrenElements!: HTMLElement[];

  connectedCallback() {
    super.connectedCallback();
    this.updateSlotAnchor();
  }

  disconnectedCallback() {
    this.disconnectPanelObserver();
    super.disconnectedCallback();
  }

  handleSlotChange() {
    this.updateToolbarOrientation();
    this.observePanelState();
  }

  updateToolbarOrientation() {
    const toolbar = this.childrenElements.find(el => el.tagName.toLowerCase() === 'webmapx-toolbar');
    if (toolbar) {
      // We cast to any to avoid strict type checking against the class definition 
      // which might not be fully loaded or cause circular deps if we imported it.
      (toolbar as any).orientation = this.orientation;
    }
  }

  private updateSlotAnchor() {
    const slotName = this.getAttribute('slot') ?? '';
    this.slotAnchorY = slotName.includes('bottom') ? 'bottom' : slotName.includes('middle') ? 'middle' : 'top';
    this.slotAnchorX = slotName.includes('right') ? 'right' : slotName.includes('left') ? 'left' : 'center';
  }

  private observePanelState() {
    this.disconnectPanelObserver();
    const panel = this.childrenElements.find(el => el.tagName.toLowerCase() === 'webmapx-tool-panel');
    if (!panel) {
      this.panelActive = false;
      return;
    }

    this.panelActive = panel.hasAttribute('active');
    this.panelObserver = new MutationObserver(() => {
      this.panelActive = panel.hasAttribute('active');
    });
    this.panelObserver.observe(panel, {
      attributes: true,
      attributeFilter: ['active']
    });
  }

  private disconnectPanelObserver() {
    this.panelObserver?.disconnect();
    this.panelObserver = null;
  }

  updated(changedProperties: Map<string, any>) {
    if (changedProperties.has('orientation')) {
      this.updateToolbarOrientation();
    }
    if (changedProperties.has('slot')) {
      this.updateSlotAnchor();
    }
  }

  render() {
    return html`<slot @slotchange=${this.handleSlotChange}></slot>`;
  }
}
