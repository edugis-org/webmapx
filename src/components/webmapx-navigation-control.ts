import { css, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { WebmapxBaseTool } from './webmapx-base-tool';
import type { IMapState } from '../store/IMapState';
import type { ViewChangeEndEvent, ViewChangeEvent } from '../store/map-events';
import type { IMap, NavigationCapabilities } from '../map/IMapInterfaces';

type Orientation = 'vertical' | 'horizontal';

@customElement('webmapx-navigation-control')
export class WebmapxNavigationControl extends WebmapxBaseTool {
  @property({ type: String, reflect: true })
  orientation: Orientation = 'vertical';

  @property({ type: Boolean, attribute: 'show-compass', reflect: true })
  showCompass = true;

  @property({ type: Boolean, attribute: 'show-zoom', reflect: true })
  showZoom = true;

  @property({ type: Boolean, attribute: 'visualize-pitch', reflect: true })
  visualizePitch = true;

  @state()
  private currentZoom: number | null = null;

  @state()
  private bearing = 0;

  @state()
  private pitch = 0;

  @state()
  private compassSupported = false;

  private unsubscribeEvents: Array<() => void> = [];
  private zoomMin: number | null = null;
  private zoomMax: number | null = null;
  private compassRect: DOMRect | null = null;
  private compassPointerId: number | null = null;
  private compassPointerTarget: HTMLElement | null = null;
  private startBearing = 0;
  private startPitch = 0;
  private startPointer: { x: number; y: number } | null = null;
  private compassDragMoved = false;
  private suppressNextCompassClick = false;
  private readonly compassClickTolerance = 4;
  private compassDragMode: 'rotate' | 'pitch' | null = null;

  static styles = css`
    :host {
      display: inline-flex;
      pointer-events: auto;
      font-size: var(--webmapx-navigation-font-size, var(--font-size-small, 12px));
      /* Only icons in here (+, −, compass), so the palette's icon colour. */
      color: var(--webmapx-navigation-color, var(--webmapx-icon-color, var(--color-text-primary, #16202a)));
    }

    .nav-shell {
      display: inline-flex;
      background: var(--webmapx-navigation-bg, rgb(var(--color-surface-rgb, 255 255 255) / var(--webmapx-surface-alpha, 1)));
      -webkit-backdrop-filter: var(--webmapx-surface-blur, none);
      backdrop-filter: var(--webmapx-surface-blur, none);
      border: var(--webmapx-navigation-border, var(--webmapx-surface-border, 1px solid var(--color-border-light, #e2e7ec)));
      box-shadow: var(--webmapx-navigation-shadow, var(--webmapx-surface-shadow, 0 1px 2px rgba(16, 24, 40, 0.07)));
      overflow: hidden;
      border-radius: var(--webmapx-navigation-radius, var(--webmapx-surface-radius, 6px));
      touch-action: none;
    }

    :host([orientation='vertical']) .nav-shell {
      flex-direction: column;
    }

    :host([orientation='horizontal']) .nav-shell {
      flex-direction: row;
    }

    .nav-btn:focus-visible {
      outline: var(--webmapx-focus-ring, 2px solid var(--color-primary, #2b6c8f));
      outline-offset: calc(-1 * var(--webmapx-focus-offset, 2px));
    }

    .nav-btn {
      appearance: none;
      border: none;
      background: transparent;
      box-sizing: border-box;
      width: var(--webmapx-navigation-button-size, var(--webmapx-hit-size, 36px));
      height: var(--webmapx-navigation-button-size, var(--webmapx-hit-size, 36px));
      padding: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: inherit;
      transition: background var(--webmapx-motion-fast, 120ms) ease, transform var(--webmapx-motion-fast, 120ms) ease;
      touch-action: none;
    }

    .nav-btn + .nav-btn {
      border-top: 1px solid var(--webmapx-navigation-separator-color, var(--color-border-light, #e2e7ec));
    }

    :host([orientation='horizontal']) .nav-btn + .nav-btn {
      border-top: none;
      border-left: 1px solid var(--webmapx-navigation-separator-color, var(--color-border-light, #e2e7ec));
    }

    /* The shared control look, as the toolbar's tool buttons have it. The
       outline is an inset ring: a border would shift the stacked separators. */
    .nav-btn:hover:not(:disabled) {
      background: var(--webmapx-navigation-hover-bg, var(--webmapx-control-hover-bg, var(--color-primary-soft, #e6f0f5)));
      color: var(--webmapx-navigation-hover-color, var(--webmapx-control-hover-fg, var(--color-primary, #2b6c8f)));
      box-shadow: inset 0 0 0 1px var(--webmapx-control-hover-border, transparent);
    }

    .nav-btn:active:not(:disabled) {
      transform: scale(0.98);
    }

    .nav-btn:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    /* Icon size follows --webmapx-control-icon-size (shared with the toolbar's
       tool icons; default 16px). The +/- are text glyphs, which draw smaller
       than their font size, hence the 1.25. */
    .icon {
      font-weight: 400;
      font-size: calc(var(--webmapx-control-icon-size, 16px) * 1.25);
      line-height: 1;
      user-select: none;
    }

    .compass-body {
      position: relative;
      width: var(--webmapx-control-icon-size, 16px);
      height: var(--webmapx-control-icon-size, 16px);
      border-radius: 50%;
      border: 1.5px solid var(--webmapx-navigation-separator-color, var(--color-border-light, #e2e7ec));
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--webmapx-navigation-bg, var(--color-surface, #fff));
      transform-style: preserve-3d;
      transition: transform var(--webmapx-motion-fast, 120ms) ease;
    }

    .compass-arrow {
      width: 0;
      height: 0;
      border-left: calc(var(--webmapx-control-icon-size, 16px) * .25) solid transparent;
      border-right: calc(var(--webmapx-control-icon-size, 16px) * .25) solid transparent;
      border-bottom: calc(var(--webmapx-control-icon-size, 16px) * .44) solid var(--color-primary, #2b6c8f);
      transform-origin: center 70%;
      filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.2));
    }
  `;

  protected onMapAttached(adapter: IMap): void {
    this.cleanup();
    this.compassSupported = this.resolveCompassSupport(adapter);
    this.zoomMin = this.mapConfig?.minZoom ?? null;
    this.zoomMax = this.mapConfig?.maxZoom ?? null;

    const view = adapter.getViewportState();
    this.currentZoom = view.zoom;
    this.bearing = view.bearing ?? 0;
    this.pitch = view.pitch ?? 0;

    const viewHandler = (evt: ViewChangeEvent | ViewChangeEndEvent) => {
      this.currentZoom = evt.zoom;
      this.bearing = evt.bearing ?? 0;
      this.pitch = evt.pitch ?? 0;
    };

    this.unsubscribeEvents.push(adapter.events.on('view-change', viewHandler));
    this.unsubscribeEvents.push(adapter.events.on('view-change-end', viewHandler));
  }

  protected onMapDetached(): void {
    this.cleanup();
    this.currentZoom = null;
    this.bearing = 0;
    this.pitch = 0;
    this.compassSupported = false;
    this.zoomMin = null;
    this.zoomMax = null;
  }

  protected onStateChanged(state: IMapState): void {
    if (state.zoomLevel != null && state.zoomLevel !== this.currentZoom) {
      this.currentZoom = state.zoomLevel;
    }
  }

  private cleanup(): void {
    this.unsubscribeEvents.forEach((fn) => fn());
    this.unsubscribeEvents = [];
    this.releaseCompassPointer();
  }

  private resolveCompassSupport(adapter: IMap | null): boolean {
    const caps: NavigationCapabilities | null = adapter?.getNavigationCapabilities?.() ?? null;
    if (!caps) return false;
    return Boolean(caps.bearing || (this.visualizePitch && caps.pitch));
  }

  private clampZoom(next: number): number {
    let value = next;
    if (this.zoomMin !== null) value = Math.max(value, this.zoomMin);
    if (this.zoomMax !== null) value = Math.min(value, this.zoomMax);
    return value;
  }

  private clampPitch(next: number): number {
    return Math.max(0, Math.min(89, next));
  }

  private normalizeBearing(bearing: number): number {
    let value = bearing % 360;
    if (value > 180) value -= 360;
    if (value <= -180) value += 360;
    return value;
  }

  private handleZoomIn = () => {
    if (!this.adapter) return;
    const baseZoom = this.adapter.getViewportState().zoom ?? this.currentZoom ?? this.adapter.getZoom();
    const next = this.clampZoom(baseZoom + 1);
    this.adapter.setZoom(next);
  };

  private handleZoomOut = () => {
    if (!this.adapter) return;
    const baseZoom = this.adapter.getViewportState().zoom ?? this.currentZoom ?? this.adapter.getZoom();
    const next = this.clampZoom(baseZoom - 1);
    this.adapter.setZoom(next);
  };

  private handleCompassClick = () => {
    if (this.suppressNextCompassClick) {
      this.suppressNextCompassClick = false;
      return;
    }
    if (!this.adapter) return;
    const caps = this.adapter.getNavigationCapabilities?.();
    if (caps?.pitch && this.visualizePitch) {
      this.adapter.resetNorthPitch();
    } else {
      this.adapter.resetNorth();
    }
  };

  private handleCompassPointerDown = (event: PointerEvent) => {
    if (!this.adapter || !this.compassSupported) return;
    const target = event.currentTarget as HTMLElement | null;
    if (!target) return;
    event.preventDefault();
    this.compassPointerId = event.pointerId;
    this.compassPointerTarget = target;
    this.compassRect = target.getBoundingClientRect();
    this.startBearing = this.bearing;
    this.startPitch = this.pitch;
    this.startPointer = { x: event.clientX, y: event.clientY };
    this.compassDragMoved = false;
    this.suppressNextCompassClick = false;
    this.compassDragMode = this.resolveCompassDragMode(event);
    if (!this.compassDragMode) {
      return;
    }
    try {
      target.setPointerCapture(event.pointerId);
    } catch {
      // ignore if not supported
    }
    window.addEventListener('pointermove', this.handleCompassPointerMove);
    window.addEventListener('pointerup', this.handleCompassPointerUp);
  };

  private handleCompassPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== this.compassPointerId || !this.adapter || !this.compassRect || !this.compassDragMode) return;
    const cx = this.compassRect.left + this.compassRect.width / 2;
    const cy = this.compassRect.top + this.compassRect.height / 2;
    const dist = Math.hypot(event.clientX - (this.startPointer?.x ?? event.clientX), event.clientY - (this.startPointer?.y ?? event.clientY));
    if (dist > this.compassClickTolerance) {
      this.compassDragMoved = true;
    }

    if (this.compassDragMode === 'rotate') {
      const angle = Math.atan2(event.clientY - cy, event.clientX - cx);
      const startAngle = Math.atan2((this.startPointer?.y ?? cy) - cy, (this.startPointer?.x ?? cx) - cx);
      const deltaDeg = (angle - startAngle) * (180 / Math.PI);
      const targetBearing = this.normalizeBearing(this.startBearing - deltaDeg);
      this.adapter.setBearing(targetBearing);
      this.bearing = targetBearing;
    } else if (this.compassDragMode === 'pitch' && this.startPointer) {
      const deltaY = event.clientY - this.startPointer.y;
      const targetPitch = this.clampPitch(this.startPitch - deltaY * 0.35);
      this.adapter.setPitch(targetPitch);
      this.pitch = targetPitch;
    }
  };

  private handleCompassPointerUp = (event: PointerEvent) => {
    if (event.pointerId !== this.compassPointerId) return;
    if (this.compassDragMoved) {
      this.suppressNextCompassClick = true;
    }
    this.releaseCompassPointer();
  };

  private releaseCompassPointer(): void {
    const pointerId = this.compassPointerId;
    this.compassPointerId = null;
    this.compassRect = null;
    this.startPointer = null;
    this.compassDragMoved = false;
    this.compassDragMode = null;
    // Release pointer capture if held
    if (pointerId !== null && this.compassPointerTarget?.releasePointerCapture) {
      try {
        this.compassPointerTarget.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
    }
    this.compassPointerTarget = null;
    window.removeEventListener('pointermove', this.handleCompassPointerMove);
    window.removeEventListener('pointerup', this.handleCompassPointerUp);
  }

  private resolveCompassDragMode(event: PointerEvent): 'rotate' | 'pitch' | null {
    if (!this.compassRect || !this.adapter) return null;
    const caps = this.adapter.getNavigationCapabilities?.() ?? { bearing: false, pitch: false };
    const cx = this.compassRect.left + this.compassRect.width / 2;
    const cy = this.compassRect.top + this.compassRect.height / 2;
    const dx = event.clientX - cx;
    const dy = event.clientY - cy;

    const prefersPitch = Math.abs(dy) > Math.abs(dx);
    if (prefersPitch && this.visualizePitch && caps.pitch) {
      return 'pitch';
    }
    if (!prefersPitch && caps.bearing) {
      return 'rotate';
    }

    // Fallbacks if preferred mode unsupported
    if (caps.bearing) return 'rotate';
    if (this.visualizePitch && caps.pitch) return 'pitch';
    return null;
  }

  private renderCompass() {
    const transformPieces: string[] = [];
    transformPieces.push(`rotate(${this.normalizeBearing(-this.bearing)}deg)`);
    if (this.visualizePitch) {
      transformPieces.unshift(`rotateX(${this.pitch}deg)`);
    }
    const transform = transformPieces.join(' ');

    return html`
      <button
        class="nav-btn"
        @click=${this.handleCompassClick}
        @pointerdown=${this.handleCompassPointerDown}
        title="Reset north"
        aria-label="Compass reset"
      >
        <span class="compass-body" style=${`transform: ${transform};`}>
          <span class="compass-arrow"></span>
        </span>
      </button>
    `;
  }

  protected render() {
    const showCompass = this.showCompass && this.compassSupported;
    const zoomMin = this.zoomMin ?? Number.NEGATIVE_INFINITY;
    const zoomMax = this.zoomMax ?? Number.POSITIVE_INFINITY;
    const zoomValue = this.currentZoom ?? 0;

    return html`
      <div class="nav-shell">
        ${this.showZoom
          ? html`<button class="nav-btn" @click=${this.handleZoomIn} ?disabled=${zoomValue >= zoomMax} title="Zoom in">
              <span class="icon">+</span>
            </button>`
          : null}
        ${this.showZoom
          ? html`<button class="nav-btn" @click=${this.handleZoomOut} ?disabled=${zoomValue <= zoomMin} title="Zoom out">
              <span class="icon">-</span>
            </button>`
          : null}
        ${showCompass ? this.renderCompass() : null}
      </div>
    `;
  }
}
