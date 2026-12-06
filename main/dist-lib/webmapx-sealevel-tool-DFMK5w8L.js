import { a as e, h as t, i as n, o as r, p as i } from "./decorators-d8E4nZJy.js";
import { t as a } from "./decorate-CdV0C_tn.js";
import { t as o } from "./webmapx-modal-tool-DG2eU4RZ.js";
import "./button-BmvunzcI.js";
import { t as s } from "./control-surface-styles-zbl1JfZH.js";
import { t as c } from "./accent-control-styles-0YoGl5gm.js";
import { t as l } from "./form-label-styles-D-b4atN_.js";
import { t as u } from "./unsafe-html-AhVMIhPF.js";
import { t as d } from "./sanitize-html-CfMF_sc2.js";
import "./radio-button-CaxcttLo.js";
import "./option-BOQESyxL.js";
import { a as f, i as p, n as m, o as h, r as g, t as _ } from "./step-button-Do_gC3Rl.js";
//#region src/utils/sea-level-style.ts
var v = "rgba(0, 0, 0, 0)";
function y(e, t) {
	let n = new Set([e, t]);
	for (let r = Math.ceil(e / 5) * 5; r <= t; r += 5) n.add(r);
	for (let r = Math.max(e, -1); r <= Math.min(t, 10); r += 1) n.add(r);
	return [...n].sort((e, t) => e - t);
}
var b = {
	sea: "Sea",
	dry: "Dry sea floor",
	today: "As today"
};
function x(e, t, n) {
	return e <= t ? "sea" : e <= n ? "dry" : "today";
}
function S(e, t) {
	return e === "sea" ? t.water : e === "dry" ? t.land : v;
}
var C = {
	"fill-opacity": 1,
	"fill-antialias": !1
};
function w(e, t, n) {
	let r = {};
	for (let e of Object.values(n)) for (let t of Object.keys(e ?? {})) t in C && (r[t] = C[t]);
	return {
		...r,
		"fill-color": S(e, t),
		...n[e]
	};
}
function T(e, t, n, r) {
	let i = { ...r };
	for (let [r, a] of n) {
		let n = e.get(r), o = t.get(r);
		if (!(!n || !o)) for (let e of ["fill-color", "fill-opacity"]) {
			let t = n[e] ?? C[e], r = o[e] ?? C[e];
			t !== void 0 && JSON.stringify(t) !== JSON.stringify(r) && (i[a] = {
				...i[a],
				[e]: t
			});
		}
	}
	return i;
}
function E(e, t) {
	return `${e}-${t}`;
}
function D(e, t, n, r, i) {
	let a = ["get", i.attribute];
	return n.map((o, s) => {
		let c = x(o, r, i.today);
		return {
			...t,
			id: E(e, o),
			type: "fill",
			filter: s === 0 ? [
				"<=",
				a,
				o
			] : [
				"all",
				[
					">",
					a,
					n[s - 1]
				],
				[
					"<=",
					a,
					o
				]
			],
			paint: {
				"fill-color": S(c, i),
				"fill-antialias": !1
			},
			metadata: { title: b[c] }
		};
	});
}
//#endregion
//#region src/utils/sea-level-curve.ts
function O(e) {
	if (!e || typeof e != "object") return null;
	let t = e, n = (Array.isArray(t.points) ? t.points : []).filter((e) => Array.isArray(e) && Number.isFinite(e[0]) && Number.isFinite(e[1])).map(([e, t]) => [e, t]).sort((e, t) => t[0] - e[0]);
	return n.length < 2 ? null : {
		name: typeof t.name == "string" ? t.name : "Sea level",
		...typeof t.attribution == "string" ? { attribution: t.attribution } : {},
		...typeof t.note == "string" ? { note: t.note } : {},
		points: n
	};
}
function k(e) {
	return {
		oldest: e.points[0][0],
		youngest: e.points[e.points.length - 1][0]
	};
}
function A(e, t) {
	let n = e.points;
	if (t >= n[0][0]) return n[0][1];
	for (let e = 1; e < n.length; e++) {
		let [r, i] = n[e];
		if (t >= r) {
			let [a, o] = n[e - 1];
			return o + (i - o) * (a - t) / (a - r);
		}
	}
	return n[n.length - 1][1];
}
//#endregion
//#region src/components/webmapx-sealevel-tool.ts
var j = [
	{
		label: "2 m",
		perSecond: 2
	},
	{
		label: "5 m",
		perSecond: 5
	},
	{
		label: "10 m",
		perSecond: 10
	},
	{
		label: "20 m",
		perSecond: 20
	}
], M = [
	{
		label: "250 yr",
		perSecond: .25
	},
	{
		label: "500 yr",
		perSecond: .5
	},
	{
		label: "1,000 yr",
		perSecond: 1
	},
	{
		label: "2,000 yr",
		perSecond: 2
	}
], N = .1, P = .5, F = [
	{
		from: 14.5,
		to: 14,
		label: "Meltwater pulse 1A: about 20 m in 500 years"
	},
	{
		from: 9.6,
		to: 9.4,
		label: "The sea passes the Bosporus sill (−28 m): the Black Sea connects"
	},
	{
		from: 8.4,
		to: 8,
		label: "Storegga tsunami; the last of Doggerland drowns"
	},
	{
		from: 11.7,
		to: 11.3,
		label: "The Holocene begins"
	},
	{
		from: 12.9,
		to: 11.7,
		label: "Younger Dryas cold spell: the rise slows"
	},
	{
		from: 14.7,
		to: 12.9,
		label: "Bølling–Allerød warm period"
	},
	{
		from: 21.5,
		to: 20.5,
		label: "Last glacial maximum: the lowest sea level, about 134 m below today"
	},
	{
		from: 26,
		to: 19,
		label: "Last glacial maximum"
	},
	{
		from: 19,
		to: 11.7,
		label: "Deglaciation"
	},
	{
		from: 6.5,
		to: 0,
		label: "Sea level close to today’s"
	}
], I = "data/sealevel/lambeck2014-approx.json", L = "../data/coastal_zones.pmtiles", R = "../data/coastal_zones_16m.geojson", z = "zones", B = "Coastal zones: <a href=\"https://github.com/edugis-org/coastal_zones\" target=\"_blank\" rel=\"noopener\">EduGIS</a>, from <a href=\"https://doi.org/10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa\" target=\"_blank\" rel=\"noopener\">GEBCO_2026 Grid</a>", V = "#aad3df", H = "#f2efe9", U = [
	{
		level: -134,
		label: "Last glacial maximum, ~21,000 years ago"
	},
	{
		level: -60,
		label: "About 11,000 years ago"
	},
	{
		level: 1,
		label: "Upper end of likely projections for 2100 (IPCC AR6)"
	},
	{
		level: 7,
		label: "Greenland ice sheet melted"
	},
	{
		level: 58,
		label: "Antarctic ice sheet melted"
	},
	{
		level: 65,
		label: "All land ice melted"
	}
], W = class extends o {
	constructor(...e) {
		super(...e), this.toolId = "sealevel", this.layer = "coastal-zones", this.attribute = "flood_level", this.min = -134, this.max = 70, this.step = 1, this.today = -1, this.water = V, this.land = H, this.levels = null, this.data = null, this.tiles = null, this.geojson = null, this.transparency = 0, this.level = null, this.playing = !1, this.speedIndex = 1, this.error = null, this.mode = "level", this.curve = null, this.ageKa = null, this.timeSpeedIndex = 2, this.curveRequested = null, this.appliedRoles = /* @__PURE__ */ new Map(), this.edits = {}, this.seenPaint = /* @__PURE__ */ new Map(), this.frame = null, this.lastFrameAt = 0, this.wanted = !1, this.started = !1, this.stepper = new f(), this.seenLayer = null, this.applying = !1, this.hadLayer = !1;
	}
	get permalinkKey() {
		return "sealevel";
	}
	static {
		this.styles = [
			c,
			l,
			s,
			t`
        :host { display: block; padding: var(--webmapx-tool-padding, 0); font-size: 0.875rem; }
        .level { font-size: 1.5rem; font-weight: 600; line-height: 1.1; font-variant-numeric: tabular-nums; }
        .relative { color: var(--color-text-muted, #666); margin-bottom: 0.25rem; }
        .landmark { color: var(--color-text-secondary, #5a6773); min-height: 1.2em; margin-bottom: 0.5rem; }
        input[type="range"] { width: 100%; }
        .scale { display: flex; justify-content: space-between; color: var(--color-text-muted, #666); font-size: 0.75rem; }
        .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin-top: 0.5rem; }
        .today { margin-left: auto; }
        .legend { display: flex; flex-wrap: wrap; gap: 0.25rem 0.75rem; margin-top: var(--webmapx-space-md, 0.75rem); }
        .legend span { display: inline-flex; align-items: center; gap: 0.35rem; }
        .legend i { width: 0.75rem; height: 0.75rem; border-radius: 2px; display: inline-block; border: 1px solid var(--color-border, #d5dce3); }
        .error { color: var(--color-danger, #b3261e); margin-top: 0.5rem; }
        .modes { display: block; margin-bottom: 0.5rem; }
        .credit { color: var(--color-text-muted, #666); font-size: 0.75rem; margin-top: 0.5rem; }
    `
		];
	}
	get mapElement() {
		return this.mapHost;
	}
	onActivate() {
		this.wanted = !0, this.begin();
	}
	onMapAttached(e) {
		super.onMapAttached(e), this.wanted && this.begin();
	}
	onDeactivate() {
		this.wanted = !1, this.started = !1, this.stopPlaying(), this.stepper.stop();
	}
	readConfig() {
		let e = this.toolsConfig, t = e?.[this.instanceId] ?? e?.[this.toolId];
		if (!this.hasAttribute("data") && this.data === null && (this.data = this.resolveConfigAsset(I)), t) {
			for (let e of [
				"layer",
				"attribute",
				"water",
				"land",
				"tiles",
				"geojson"
			]) !this.hasAttribute(e) && typeof t[e] == "string" && (this[e] = t[e]);
			for (let e of [
				"min",
				"max",
				"step",
				"today",
				"transparency"
			]) !this.hasAttribute(e) && typeof t[e] == "number" && (this[e] = t[e]);
			Array.isArray(t.levels) && t.levels.every((e) => typeof e == "number") && (this.levels = [...t.levels].sort((e, t) => e - t)), !this.hasAttribute("data") && typeof t.data == "string" && (this.data = t.data);
		}
	}
	async loadCurve() {
		let e = this.data;
		if (!(!e || this.curveRequested === e)) {
			this.curveRequested = e;
			try {
				let t = await fetch(e);
				this.curve = t.ok ? O(await t.json()) : null;
			} catch {
				this.curve = null;
			}
			this.curve && this.ageKa === null && (this.ageKa = k(this.curve).oldest), !this.curve && this.mode === "time" && (this.mode = "level");
		}
	}
	get classLevels() {
		return this.levels ?? y(this.min, this.max);
	}
	get styleOptions() {
		return {
			attribute: this.attribute,
			today: this.today,
			water: this.water,
			land: this.land
		};
	}
	async begin() {
		if (!(this.started || !this.adapter || !this.mapElement)) {
			if (this.started = !0, this.readConfig(), this.error = null, this.level = this.clamp(this.level ?? this.today), this.loadCurve(), !(this.layer in (this.adapter.store.getState().mapLayers ?? {}))) {
				let e = this.lentLayerConfig(), t = await this.missingZonesFile(e);
				if (t) {
					this.error = "The coastal zones data is missing, so the sea level cannot be shown.", console.warn(`[webmapx-sealevel-tool] coastal zones file not found: ${t}. It is a release asset of edugis-org/coastal_zones, not part of any repository; download coastal_zones.pmtiles and coastal_zones_16m.geojson into public/data/, or set the tool's \`tiles\`/\`geojson\`.`);
					return;
				}
				if (!await this.mapElement.addLayerRequest(e)) {
					this.error = "The coastal zones could not be added to the map.";
					return;
				}
			}
			if (!await this.ensureClassSubLayers()) {
				this.error = `Layer "${this.layer}" cannot be split into sea level classes.`;
				return;
			}
			this.apply();
		}
	}
	async missingZonesFile(e) {
		let t = Object.values(e.sources)[0], n = (t?.data ?? t?.url ?? "").replace(/^pmtiles:\/\//, "");
		if (!n) return null;
		try {
			let e = await fetch(n, { method: "HEAD" }), t = e.headers.get("content-type") ?? "";
			return !e.ok || t.includes("text/html") ? n : null;
		} catch {
			return null;
		}
	}
	lentLayerConfig() {
		let e = `${this.layer}-source`, t = {
			id: e,
			type: "vector",
			url: `pmtiles://${this.resolveConfigAsset((this.tiles ?? L).replace(/^pmtiles:\/\//, ""))}`,
			attribution: B
		}, n = this.adapter?.canDrawSource(t) ?? !0, r = n ? t : {
			id: e,
			type: "geojson",
			data: this.resolveConfigAsset(this.geojson ?? R),
			attribution: B
		};
		return {
			id: this.layer,
			type: "fill",
			source: e,
			...n ? { "source-layer": z } : {},
			sources: { [e]: r },
			paint: {
				"fill-color": [
					"case",
					[
						"<=",
						["get", this.attribute],
						this.today
					],
					this.water,
					"rgba(0, 0, 0, 0)"
				],
				"fill-antialias": !1
			},
			title: "Coastal zones",
			metadata: {
				title: "Coastal zones",
				ownerTool: this.permalinkKey,
				...this.transparency > 0 ? { transparency: Math.min(this.transparency, 100) } : {}
			}
		};
	}
	async ensureClassSubLayers() {
		let e = this.adapter, t = e?.getSubLayers(this.layer);
		if (!e || !t?.length) return !1;
		let n = this.classLevels, r = new Map(t.map((e) => [e.id, e]));
		if (this.appliedRoles.clear(), n.every((e) => r.has(E(this.layer, e)))) {
			let e = [
				"sea",
				"dry",
				"today"
			];
			for (let t of n) {
				let n = r.get(E(this.layer, t)), i = n?.metadata?.title, a = n?.paint?.["fill-color"], o = e.find((e) => b[e] === i) ?? e.find((e) => S(e, this.styleOptions) === a);
				o && (this.appliedRoles.set(t, o), this.seenPaint.has(t) || this.seenPaint.set(t, w(o, this.styleOptions, this.edits)));
			}
			return this.collectEdits(), !0;
		}
		let { id: i, filter: a, paint: o, layout: s, type: c, ...l } = t[0], u = this.roundedLevel(), d = D(this.layer, l, n, u, this.styleOptions).map((e, t) => ({
			...e,
			paint: {
				...e.paint,
				...w(x(n[t], u, this.today), this.styleOptions, this.edits)
			}
		}));
		if (!await e.setSubLayers(this.layer, d)) return !1;
		for (let e of n) this.appliedRoles.set(e, x(e, u, this.today));
		return this.seenPaint = this.drawnPaint(), !0;
	}
	collectEdits() {
		let e = this.drawnPaint(), t = T(e, this.seenPaint, this.appliedRoles, this.edits);
		this.seenPaint = e, JSON.stringify(t) !== JSON.stringify(this.edits) && (this.edits = t);
	}
	drawnPaint() {
		let e = new Map((this.adapter?.getSubLayers(this.layer) ?? []).map((e) => [e.id, e])), t = /* @__PURE__ */ new Map();
		for (let n of this.classLevels) {
			let r = e.get(E(this.layer, n))?.paint;
			r && t.set(n, r);
		}
		return t;
	}
	shownColor(e) {
		let t = this.edits[e]?.["fill-color"];
		return typeof t == "string" ? t : S(e, this.styleOptions);
	}
	roundedLevel() {
		return Math.round((this.level ?? this.today) / this.step) * this.step;
	}
	clamp(e) {
		return Math.min(Math.max(e, this.min), this.max);
	}
	publishState() {
		this.publishToolState({
			lv: this.roundedLevel(),
			...Object.keys(this.edits).length > 0 ? { p: this.edits } : {},
			...this.mode === "time" && this.ageKa !== null ? {
				m: "time",
				a: Math.round(this.ageKa * 10) / 10
			} : {}
		});
	}
	apply() {
		if (!this.adapter || !this.started) return;
		let e = this.roundedLevel();
		this.collectEdits(), this.publishState(), this.applying = !0;
		try {
			for (let t of this.classLevels) {
				let n = x(t, e, this.today);
				if (this.appliedRoles.get(t) === n) continue;
				let r = E(this.layer, t);
				this.adapter.updateLayerStyle(this.layer, r, w(n, this.styleOptions, this.edits)) && (this.adapter.setSubLayerMetadata(this.layer, r, { title: b[n] }), this.appliedRoles.set(t, n));
			}
		} finally {
			this.applying = !1, this.seenPaint = this.drawnPaint();
		}
	}
	setLevel(e) {
		let t = this.clamp(e);
		t !== this.level && (this.level = t, this.apply());
	}
	nudge(e) {
		this.playing && this.stopPlaying(), this.setLevel(this.roundedLevel() + e * this.step);
	}
	setAge(e) {
		if (!this.curve) return;
		let { oldest: t, youngest: n } = k(this.curve);
		this.ageKa = Math.min(Math.max(e, n), t), this.setLevel(this.today + A(this.curve, this.ageKa));
	}
	nudgeAge(e) {
		this.playing && this.stopPlaying();
		let t = this.ageKa ?? (this.curve ? k(this.curve).oldest : 0);
		this.setAge(Math.round((t + e * P) / N) * N);
	}
	setMode(e) {
		e !== this.mode && (this.stopPlaying(), this.mode = e, e === "time" && this.ageKa !== null && this.setAge(this.ageKa), this.apply());
	}
	followLegend() {
		if (this.applying || this.appliedRoles.size === 0) return;
		let e = this.edits;
		this.collectEdits(), this.edits !== e && this.publishState();
	}
	onStateChanged(e) {
		if (super.onStateChanged(e), this.layer in (e.mapLayers ?? {})) {
			let t = e.mapLayers[this.layer];
			t !== this.seenLayer && (this.seenLayer = t, this.followLegend()), this.hadLayer = !0;
		} else this.hadLayer && (this.hadLayer = !1, this.seenLayer = null, this.publishToolState(null));
	}
	applyToolState(e) {
		typeof e.lv == "number" && Number.isFinite(e.lv) && (this.level = e.lv), e.p && typeof e.p == "object" && (this.edits = G(e.p)), e.m === "time" && typeof e.a == "number" && Number.isFinite(e.a) && (this.mode = "time", this.ageKa = e.a), this.begin();
	}
	togglePlay() {
		if (this.playing) return this.stopPlaying();
		if (this.mode === "time" && this.curve) {
			let { oldest: e, youngest: t } = k(this.curve);
			(this.ageKa ?? t) <= t && this.setAge(e), this.run((n) => {
				let r = (this.ageKa ?? e) - n * M[this.timeSpeedIndex].perSecond;
				this.setAge(r < t ? e : r);
			});
			return;
		}
		(this.level ?? this.today) >= this.max && this.setLevel(this.min), this.run((e) => {
			let t = (this.level ?? this.today) + e * j[this.speedIndex].perSecond;
			this.setLevel(t > this.max ? this.min : t);
		});
	}
	run(e) {
		this.playing = !0, this.lastFrameAt = performance.now();
		let t = (n) => {
			if (!this.playing) return;
			let r = (n - this.lastFrameAt) / 1e3;
			this.lastFrameAt = n, e(r), this.frame = requestAnimationFrame(t);
		};
		this.frame = requestAnimationFrame(t);
	}
	stopPlaying() {
		this.playing = !1, this.frame !== null && cancelAnimationFrame(this.frame), this.frame = null;
	}
	renderStep(e) {
		let t = this.level ?? this.today;
		return h({
			icon: e === -1 ? g : p,
			label: `${this.step} m ${e === -1 ? "lower" : "higher"}`,
			disabled: e === -1 ? t <= this.min : t >= this.max,
			step: () => this.nudge(e),
			repeater: this.stepper
		});
	}
	renderPlay() {
		return i`
            <sl-button size="small" class="play icon-only"
                title=${this.playing ? "Pause" : "Play"}
                @click=${() => this.togglePlay()}>
                ${this.playing ? _ : m}<span class="visually-hidden">${this.playing ? "Pause" : "Play"}</span>
            </sl-button>`;
	}
	renderLevelMode(e) {
		let t = e - this.today, n = U.find((t) => t.level === e);
		return i`
            <div class="level">${K(e)}</div>
            <div class="relative">
                ${t === 0 ? "Today’s sea level" : `${Math.abs(t)} m ${t > 0 ? "above" : "below"} today`}
            </div>
            <div class="landmark">${n?.label ?? ""}</div>

            <input type="range" aria-label="Sea level in metres"
                min=${this.min} max=${this.max} step=${this.step}
                .value=${String(e)}
                @input=${(e) => {
			this.playing && this.stopPlaying(), this.setLevel(Number(e.target.value));
		}}>
            <div class="scale"><span>${K(this.min)}</span><span>${K(this.max)}</span></div>

            <sl-select class="speed" size="small" hoist label="Speed"
                .value=${String(this.speedIndex)}
                @sl-change=${(e) => {
			this.speedIndex = Number(e.target.value);
		}}>
                ${j.map((e, t) => i`
                    <sl-option value=${String(t)}>${e.label} per second</sl-option>`)}
            </sl-select>

            <div class="controls">
                ${this.renderStep(-1)}
                ${this.renderPlay()}
                ${this.renderStep(1)}
                <sl-button size="small" class="today" ?disabled=${e === this.today}
                    @click=${() => {
			this.stopPlaying(), this.setLevel(this.today);
		}}><sl-icon slot="prefix" name="arrow-return-left"></sl-icon>Today</sl-button>
            </div>`;
	}
	renderTimeMode(e) {
		let { oldest: t, youngest: n } = k(e), r = this.ageKa ?? t, a = F.find((e) => r <= e.from && r >= e.to);
		return i`
            <div class="level">${q(r)}</div>
            <div class="relative">Sea level ${K(Math.round(A(e, r)))}</div>
            <div class="landmark">${a?.label ?? ""}</div>

            <!-- Runs from -oldest to -youngest, so the thumb moves the way time does. -->
            <input type="range" aria-label="Thousands of years before present"
                min=${-t} max=${-n} step=${N}
                .value=${String(-r)}
                @input=${(e) => {
			this.playing && this.stopPlaying(), this.setAge(-Number(e.target.value));
		}}>
            <div class="scale"><span>${q(t)}</span><span>${q(n)}</span></div>

            <sl-select class="speed" size="small" hoist label="Speed"
                .value=${String(this.timeSpeedIndex)}
                @sl-change=${(e) => {
			this.timeSpeedIndex = Number(e.target.value);
		}}>
                ${M.map((e, t) => i`
                    <sl-option value=${String(t)}>${e.label} per second</sl-option>`)}
            </sl-select>

            <div class="controls">
                ${h({
			icon: g,
			label: `${P * 1e3} years earlier`,
			disabled: r >= t,
			step: () => this.nudgeAge(1),
			repeater: this.stepper
		})}
                ${this.renderPlay()}
                ${h({
			icon: p,
			label: `${P * 1e3} years later`,
			disabled: r <= n,
			step: () => this.nudgeAge(-1),
			repeater: this.stepper
		})}
            </div>
            ${e.attribution ? i`
                <div class="credit" title=${e.note ?? ""}>${u(d(e.attribution))}</div>` : ""}`;
	}
	render() {
		let e = this.roundedLevel(), t = this.mode === "time" ? this.curve : null;
		return i`
            ${this.curve ? i`
                <sl-radio-group class="modes label-hidden" size="small" label="Slider" .value=${this.mode}
                    @sl-change=${(e) => this.setMode(e.target.value)}>
                    <sl-radio-button value="level">Level</sl-radio-button>
                    <sl-radio-button value="time">Time</sl-radio-button>
                </sl-radio-group>` : ""}

            ${t ? this.renderTimeMode(t) : this.renderLevelMode(e)}

            ${this.error ? i`<div class="error">${this.error}</div>` : ""}

            <div class="legend">
                <span><i style="background:${this.shownColor("sea")}"></i>Sea</span>
                ${e < this.today ? i`<span><i style="background:${this.shownColor("dry")}"></i>Dry sea floor</span>` : ""}
            </div>
        `;
	}
};
a([e({ type: String })], W.prototype, "layer", void 0), a([e({ type: String })], W.prototype, "attribute", void 0), a([e({ type: Number })], W.prototype, "min", void 0), a([e({ type: Number })], W.prototype, "max", void 0), a([e({ type: Number })], W.prototype, "step", void 0), a([e({ type: Number })], W.prototype, "today", void 0), a([e({ type: String })], W.prototype, "water", void 0), a([e({ type: String })], W.prototype, "land", void 0), a([e({ attribute: !1 })], W.prototype, "levels", void 0), a([e({ type: String })], W.prototype, "data", void 0), a([e({ type: String })], W.prototype, "tiles", void 0), a([e({ type: String })], W.prototype, "geojson", void 0), a([e({ type: Number })], W.prototype, "transparency", void 0), a([n()], W.prototype, "level", void 0), a([n()], W.prototype, "playing", void 0), a([n()], W.prototype, "speedIndex", void 0), a([n()], W.prototype, "error", void 0), a([n()], W.prototype, "mode", void 0), a([n()], W.prototype, "curve", void 0), a([n()], W.prototype, "ageKa", void 0), a([n()], W.prototype, "timeSpeedIndex", void 0), a([n()], W.prototype, "edits", void 0), W = a([r("webmapx-sealevel-tool")], W);
function G(e) {
	let t = {};
	for (let n of [
		"sea",
		"dry",
		"today"
	]) {
		let r = e[n], i = {};
		typeof r?.["fill-color"] == "string" && /^[#\w\s(),.%/-]+$/.test(r["fill-color"]) && (i["fill-color"] = r["fill-color"]), typeof r?.["fill-opacity"] == "number" && (i["fill-opacity"] = r["fill-opacity"]), Object.keys(i).length > 0 && (t[n] = i);
	}
	return t;
}
function K(e) {
	return `${e > 0 ? "+" : e < 0 ? "−" : ""}${Math.abs(e)} m`;
}
function q(e) {
	let t = Math.round(e * 10) * 100;
	return t === 0 ? "Today" : `${t.toLocaleString("en-US")} years ago`;
}
//#endregion
export { W as WebmapxSealevelTool };
