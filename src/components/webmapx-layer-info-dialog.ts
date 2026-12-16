import { LitElement, html, css } from 'lit';
import { customElement, state, query } from 'lit/decorators.js';
import { unsafeHTML } from 'lit-html/directives/unsafe-html.js';
import '@shoelace-style/shoelace/dist/components/dialog/dialog.js';
import '@shoelace-style/shoelace/dist/components/button/button.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import type SlDialog from '@shoelace-style/shoelace/dist/components/dialog/dialog.js';
import { sanitizeAbstractHtml } from '../utils/sanitize-html';
import { renderAttributionText } from '../utils/attribution-format';
import { controlSurfaceStyles } from './internal/control-surface-styles';
import { raiseToTopLayer, topLayerDialog, topLayerDialogStyles } from './internal/top-layer-dialog';

const HTTPS_URL_ONLY = /^https:\/\/\S+$/i;

type ContentState =
  | { kind: 'none' }
  | { kind: 'html'; html: string }
  | { kind: 'loading' }
  | { kind: 'error'; message: string };

/**
 * Dialog showing layer information sourced from the layer config's
 * `metadata.abstract`. Bare https:// URLs are fetched and the fetched
 * body is treated as the abstract. All HTML is sanitized via DOMPurify
 * before rendering — scripts and event handlers are stripped.
 */
@customElement('webmapx-layer-info-dialog')
export class WebmapxLayerInfoDialog extends LitElement {

    @state() private dialogTitle = '';
    @state() private attribution = '';
    @state() private featureSummary = '';
    @state() private summaryPending = false;
    @state() private content: ContentState = { kind: 'none' };

    @query('sl-dialog') private dialog!: SlDialog;

    private fetchToken = 0;
    private summaryToken = 0;
    /** Counts what is in view, when that takes long enough to be asked for. */
    @state() private countInView: (() => Promise<string | undefined>) | null = null;
    @state() private inView = '';

    static styles = [controlSurfaceStyles, topLayerDialogStyles, css`
        :host { display: block; }

        sl-dialog::part(panel) {
            min-width: min(420px, 90vw);
            max-width: min(640px, 90vw);
        }

        .abstract {
            font-size: var(--webmapx-font-size-md, 0.9rem);
            line-height: 1.4;
            max-height: 60vh;
            overflow-y: auto;
        }

        .abstract img { max-width: 100%; }

        .placeholder {
            color: var(--color-text-muted, #6b7681);
            font-style: italic;
        }

        .layer-meta {
            margin-top: 0.75rem;
            padding-top: 0.5rem;
            border-top: 1px solid var(--color-border-light, #e2e7ec);
        }

        .feature-summary {
            font-size: var(--webmapx-font-size-md, 0.85rem);
            color: var(--color-text-secondary, #5a6773);
        }

        .feature-summary + .attribution,
        .count-in-view + .attribution,
        .feature-summary + .count-in-view {
            margin-top: 0.5rem;
        }

        .attribution {
            font-size: var(--webmapx-font-size-sm, 0.8rem);
            color: var(--color-text-muted, #6b7681);
        }

        .loading {
            display: flex;
            align-items: center;
            gap: var(--webmapx-space-sm, 0.5rem);
            color: var(--color-text-muted, #6b7681);
        }

        .footer {
            display: flex;
            justify-content: flex-end;
            margin-top: 1rem;
        }
    `];

    /**
     * `featureSummary` may be a function where the answer takes work; it is called once the
     * dialog is on screen. `countInView` is offered as a button instead: on a vector-tile layer
     * every feature in view is read and put together again across tile borders, which froze the
     * page for 3 to 10 seconds on a large screen.
     */
    open(
        title: string,
        abstract: string | undefined,
        attribution?: string,
        featureSummary?: string | (() => Promise<string | undefined>),
        countInView?: () => Promise<string | undefined>,
    ): void {
        raiseToTopLayer(this);
        this.fetchToken += 1;
        this.dialogTitle = title;
        this.attribution = attribution?.trim() ?? '';
        this.summaryToken += 1;
        this.featureSummary = typeof featureSummary === 'string' ? featureSummary.trim() : '';
        this.summaryPending = typeof featureSummary === 'function';
        this.countInView = countInView ?? null;
        this.inView = '';
        const shown = this.dialog?.show();
        if (typeof featureSummary === 'function') void this.summarize(featureSummary, shown, this.summaryToken);

        const trimmed = abstract?.trim();
        if (!trimmed) {
            this.content = { kind: 'none' };
            return;
        }

        if (HTTPS_URL_ONLY.test(trimmed)) {
            this.loadFromUrl(trimmed);
            return;
        }

        this.content = { kind: 'html', html: sanitizeAbstractHtml(trimmed) };
    }

    private async summarize(compute: () => Promise<string | undefined>, shown: Promise<void> | undefined, token: number): Promise<void> {
        await shown; // after the opening animation, which the work would otherwise stall
        if (token !== this.summaryToken || !this.dialog?.open) return;
        const summary = await compute().catch(() => undefined);
        if (token !== this.summaryToken) return;
        this.featureSummary = summary?.trim() ?? '';
        this.summaryPending = false;
    }

    private async runCountInView(): Promise<void> {
        const count = this.countInView;
        if (!count) return;
        const token = this.summaryToken;
        this.countInView = null;
        this.inView = 'Counting features in view…';
        await this.updateComplete;
        // Two frames: the text has to be painted before the count occupies the page.
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const result = await count().catch(() => undefined);
        if (token === this.summaryToken) this.inView = result?.trim() || 'No features in view.';
    }

    close(): void {
        this.dialog?.hide();
    }

    private async loadFromUrl(url: string): Promise<void> {
        this.content = { kind: 'loading' };
        const token = ++this.fetchToken;
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const text = await response.text();
            if (token !== this.fetchToken) return;
            this.content = { kind: 'html', html: sanitizeAbstractHtml(text) };
        } catch {
            if (token !== this.fetchToken) return;
            this.content = { kind: 'error', message: 'Could not load layer information.' };
        }
    }

    private renderContent() {
        switch (this.content.kind) {
            case 'none':
                return this.featureSummary || this.summaryPending || this.countInView || this.inView
                    ? null
                    : html`<p class="placeholder">No detailed layer information available.</p>`;
            case 'loading':
                return html`<div class="loading"><sl-spinner></sl-spinner> Loading layer information…</div>`;
            case 'error':
                return html`<p class="placeholder">${this.content.message}</p>`;
            case 'html':
                return html`<div class="abstract">${unsafeHTML(this.content.html)}</div>`;
        }
    }

    render() {
        return topLayerDialog(html`
                <sl-dialog label=${this.dialogTitle}
                           @sl-request-close=${(e: Event) => { if ((e as CustomEvent).detail?.source === 'overlay') this.close(); }}>
                    ${this.renderContent()}
                    ${this.featureSummary || this.summaryPending || this.countInView || this.inView || this.attribution
                        ? html`<div class="layer-meta">
                            ${this.featureSummary || this.summaryPending
                                ? html`<div class="feature-summary">${this.featureSummary || 'Counting features…'}</div>`
                                : null}
                            ${this.countInView
                                ? html`<sl-button class="count-in-view" size="small" @click=${() => { void this.runCountInView(); }}>Count features in view</sl-button>`
                                : null}
                            ${this.inView
                                ? html`<div class="feature-summary in-view" role="status">${this.inView}</div>`
                                : null}
                            ${this.attribution
                                ? html`<div class="attribution"><strong>Attribution:</strong> ${renderAttributionText(this.attribution)}</div>`
                                : null}
                        </div>`
                        : null}
                    <div class="footer">
                        <sl-button autofocus @click=${this.close}>Close</sl-button>
                    </div>
                </sl-dialog>
        `);
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'webmapx-layer-info-dialog': WebmapxLayerInfoDialog;
    }
}
