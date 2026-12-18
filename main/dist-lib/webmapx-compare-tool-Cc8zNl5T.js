import { c as e, h as t, i as n, o as r, p as i } from "./decorators-d8E4nZJy.js";
import { s as a, t as o } from "./decorate-DVG0L3GG.js";
import { t as s } from "./webmapx-modal-tool-Dthcw6Mp.js";
import "./button-BmvunzcI.js";
import "./icon-Qf3FyAAL.js";
import { t as c } from "./accent-control-styles-0YoGl5gm.js";
import { i as l, n as u, t as d } from "./compare-replay-VBWtPjsG.js";
import { t as f } from "./help-text-styles-BFw9dhCq.js";
//#region src/components/webmapx-compare-tool.ts
var p, m = 50, h = 2, g = 44, _ = 16, v = class extends s {
	static {
		p = this;
	}
	constructor(...e) {
		super(...e), this.toolId = "compare", this.split = m, this.busy = !1, this.failed = !1, this.frozen = null, this.restoredFromLink = !1, this.handleEl = null, this.viewChangeUnsubscribe = null, this.dragPointerId = null, this.onPointerDown = (e) => {
			this.dragPointerId = e.pointerId, e.currentTarget.setPointerCapture(e.pointerId), e.preventDefault(), e.stopPropagation();
		}, this.onPointerMove = (e) => {
			this.dragPointerId === e.pointerId && this.setSplit(this.splitFromClientX(e.clientX));
		}, this.onPointerUp = (e) => {
			this.dragPointerId === e.pointerId && (e.currentTarget.releasePointerCapture(e.pointerId), this.dragPointerId = null);
		}, this.onHandleKeyDown = (e) => {
			let t = {
				ArrowLeft: this.split - h,
				ArrowRight: this.split + h,
				Home: 0,
				End: 100
			}[e.key];
			t !== void 0 && (e.preventDefault(), this.setSplit(t));
		};
	}
	static {
		this.styles = [
			c,
			f,
			t`
        :host { display: block; padding: var(--webmapx-tool-padding, 0); font-size: var(--webmapx-font-size-md, 0.875rem); }
        p { margin: 0 0 var(--webmapx-space-sm, 0.5rem); line-height: 1.5; }
        .muted { color: var(--color-text-secondary, #5a6773); }
        .sides { display: flex; gap: var(--webmapx-space-sm, 0.5rem); }
        * + .sides { margin-top: var(--webmapx-space-sm, 0.5rem); }
        .side { flex: 1; border: 1px solid var(--color-border, #d5dce3); border-radius: var(--webmapx-radius-sm, 4px); padding: var(--webmapx-space-sm, 0.5rem); }
        .side b { display: block; }
        .action { display: block; width: 100%; margin-top: var(--webmapx-space-md, 0.75rem); }
        .action::part(base) { width: 100%; }
    `
		];
	}
	onStateChanged(e) {}
	onActivate() {}
	onDeactivate() {}
	disconnectedCallback() {
		super.disconnectedCallback(), this.thaw();
	}
	get labels() {
		let e = this.toolsConfig?.compare;
		return {
			reference: e?.labels?.reference ?? "before",
			live: e?.labels?.live ?? "now"
		};
	}
	onMapAttached(e) {
		super.onMapAttached(e);
		let t = a();
		t === null || this.frozen || this.restoredFromLink || (this.restoredFromLink = !0, this.freeze({
			split: t,
			fromPermalink: !0
		}));
	}
	async freeze(e) {
		let t = this.mapHost, n = this.adapter;
		if (!t || !n || this.frozen) return;
		if (document.querySelectorAll("webmapx-map:not([data-webmapx-role])").length > 1) {
			console.warn("[compare] The compare tool is only available on a page with a single map."), this.failed = !0;
			return;
		}
		let r = this.toolsConfig?.compare;
		if (this.split = y(e?.split ?? r?.initialSplit ?? m), this.busy = !0, this.failed = !1, this.frozen = await u(t, n, t, { replayLiveMap: !e?.fromPermalink }), this.busy = !1, !this.frozen) {
			this.failed = !0;
			return;
		}
		this.applyClip(), this.addHandle(t), this.linkCamera(n), this.requestUpdate();
	}
	thaw() {
		this.viewChangeUnsubscribe?.(), this.viewChangeUnsubscribe = null, this.handleEl?.remove(), this.handleEl = null, this.frozen?.element.remove(), this.frozen = null;
	}
	linkCamera(e) {
		let t = () => {
			this.frozen && l(e, this.frozen.adapter);
		};
		e.events.on("view-change", t), e.events.on("view-change-end", t);
		let n = e.getProjection()?.name, r = e.store.subscribe((e) => {
			let t = e.mapProjection?.name;
			!t || t === n || (n = t, this.frozen?.adapter.setProjection(t));
		});
		this.viewChangeUnsubscribe = () => {
			e.events.off("view-change", t), e.events.off("view-change-end", t), r();
		};
	}
	applyClip() {
		let e = this.frozen?.element;
		e && (e.style.clipPath = `inset(0 ${100 - this.split}% 0 0)`, e.setAttribute(d, String(Math.round(this.split))));
	}
	addHandle(e) {
		let t = document.createElement("div");
		t.className = "webmapx-compare-handle", t.setAttribute("role", "separator"), t.setAttribute("tabindex", "0"), t.setAttribute("aria-orientation", "vertical"), t.setAttribute("aria-label", "Compare split position"), t.setAttribute("aria-valuemin", "0"), t.setAttribute("aria-valuemax", "100");
		let n = window.matchMedia?.("(any-pointer: coarse)").matches ?? !1 ? g : _;
		t.style.cssText = [
			"position:absolute",
			"top:0",
			"bottom:0",
			`width:${n}px`,
			"transform:translateX(-50%)",
			"background:transparent",
			"cursor:ew-resize",
			"touch-action:none"
		].join(";"), t.appendChild(this.seamLine()), t.appendChild(this.handleGrip());
		let { reference: r, live: i } = this.labels;
		t.appendChild(this.handleLabel(r, "right:calc(50% + 20px)")), t.appendChild(this.handleLabel(i, "left:calc(50% + 20px)")), t.addEventListener("pointerdown", this.onPointerDown), t.addEventListener("pointermove", this.onPointerMove), t.addEventListener("pointerup", this.onPointerUp), t.addEventListener("pointercancel", this.onPointerUp), t.addEventListener("keydown", this.onHandleKeyDown), e.insertBefore(t, e.querySelector(":scope > webmapx-layout")), this.handleEl = t, this.positionHandle();
	}
	seamLine() {
		let e = document.createElement("div");
		return e.style.cssText = [
			"position:absolute",
			"top:0",
			"bottom:0",
			"left:50%",
			"width:2px",
			"transform:translateX(-50%)",
			"pointer-events:none",
			"background:var(--webmapx-data-seam, #d64545)"
		].join(";"), e;
	}
	static {
		this.CHIP_STYLE = [
			"position:absolute",
			"top:8px",
			"white-space:nowrap",
			"padding:2px 6px",
			"border-radius:var(--webmapx-radius-sm, 4px)",
			"background:var(--color-surface, #fff)",
			"font-size:var(--webmapx-font-size-sm, 0.8rem)",
			"line-height:1.25"
		];
	}
	handleGrip() {
		let e = document.createElement("div");
		return e.style.cssText = [
			...p.CHIP_STYLE,
			"left:50%",
			"transform:translateX(-50%)",
			"display:flex",
			"align-items:center",
			"justify-content:center",
			"padding:2px",
			"min-width:15px",
			"color:var(--webmapx-data-seam, #d64545)",
			"pointer-events:none"
		].join(";"), e.textContent = "↔", e;
	}
	handleLabel(e, t) {
		let n = document.createElement("span");
		return n.textContent = e, n.style.cssText = [
			...p.CHIP_STYLE,
			t,
			"color:var(--color-text-primary, #1c2530)",
			"pointer-events:none"
		].join(";"), n;
	}
	positionHandle() {
		this.handleEl && (this.handleEl.style.left = `${this.split}%`, this.handleEl.setAttribute("aria-valuenow", String(Math.round(this.split))));
	}
	setSplit(e) {
		this.split = y(e), this.applyClip(), this.positionHandle();
	}
	splitFromClientX(e) {
		let t = this.mapHost;
		if (!t) return this.split;
		let n = t.getBoundingClientRect();
		return n.width === 0 ? this.split : (e - n.left) / n.width * 100;
	}
	stop() {
		this.thaw(), this.requestUpdate();
	}
	get toolTip() {
		return this.frozen ? "Drag the handle across the map. Closing this panel keeps the comparison running, so you can open the catalog and add a layer to the right half." : "Start comparing to freeze the map as it is now. Then drag the handle: the left side keeps that moment, the right side shows every change you make.";
	}
	render() {
		let { reference: t, live: n } = this.labels;
		return i`
            ${this.busy ? i`<p class="help-text">Freezing the current map…</p>` : e}
            ${this.failed ? i`<p class="help-text">The comparison could not be started on this page.</p>` : e}
            <div class="sides">
                <div class="side"><b>${t}</b><span class="muted">frozen</span></div>
                <div class="side"><b>${n}</b><span class="muted">live — tools act here</span></div>
            </div>
            <sl-button class="action" size="small" variant="primary" ?disabled=${this.busy}
                    @click=${() => this.frozen ? this.stop() : void this.freeze()}>
                <sl-icon slot="prefix" name=${this.frozen ? "x-lg" : "layout-split"}></sl-icon>
                ${this.frozen ? "Stop comparing" : "Start comparing"}
            </sl-button>
        `;
	}
};
o([n()], v.prototype, "split", void 0), o([n()], v.prototype, "busy", void 0), o([n()], v.prototype, "failed", void 0), v = p = o([r("webmapx-compare-tool")], v);
function y(e) {
	return Number.isFinite(e) ? Math.min(100, Math.max(0, e)) : m;
}
//#endregion
export { v as WebmapxCompareTool };
