import { c as e, h as t, i as n, o as r, p as i } from "./decorators-d8E4nZJy.js";
import { t as a } from "./decorate-BkGWDA5j.js";
import { t as o } from "./webmapx-modal-tool-S3P1GMeE.js";
import "./button-BmvunzcI.js";
import "./checkbox-DigllOlW.js";
import "./icon-Qf3FyAAL.js";
import { t as s } from "./control-surface-styles-zbl1JfZH.js";
import { t as c } from "./accent-control-styles-0YoGl5gm.js";
import { t as l } from "./form-label-styles-D-b4atN_.js";
import { n as u, t as d } from "./attribute-translations-Dic1FN5V.js";
import { n as f } from "./layer-features-NC94kZP4.js";
import "./radio-button-CaxcttLo.js";
import "./option-BOQESyxL.js";
import { t as p } from "./announce-DxxaToE8.js";
import { a as m, i as h } from "./maplibre-expression-evaluator-ChQaR-XH.js";
//#region src/utils/layer-filter.ts
var g = {
	"==": "is",
	"!=": "is not",
	"<": "is less than",
	"<=": "is at most",
	">": "is more than",
	">=": "is at least",
	contains: "contains",
	"!contains": "does not contain",
	startsWith: "starts with",
	endsWith: "ends with",
	null: "has no value",
	"!null": "has a value"
}, _ = [
	"==",
	"!=",
	"contains",
	"!contains",
	"startsWith",
	"endsWith",
	"null",
	"!null"
], v = [
	"==",
	"!=",
	"<",
	"<=",
	">",
	">=",
	"null",
	"!null"
];
function y(e) {
	return e === "number" ? v : e === "boolean" ? [
		"==",
		"!=",
		"null",
		"!null"
	] : e === "string" ? _ : [
		"==",
		"!=",
		"<",
		"<=",
		">",
		">=",
		"contains",
		"!contains",
		"startsWith",
		"endsWith",
		"null",
		"!null"
	];
}
function b(e) {
	return e !== "null" && e !== "!null";
}
function x(e) {
	if (!e.field) return !1;
	if (!b(e.operator)) return !0;
	let t = e.value.trim();
	return t === "" ? !1 : S(e.operator) || e.kind === "number" ? Number.isFinite(Number(t)) : !0;
}
function S(e) {
	return e === "<" || e === "<=" || e === ">" || e === ">=";
}
function C(e) {
	let { field: t, kind: n, operator: r } = e, i = ["get", t];
	if (r === "null") return [
		"==",
		i,
		null
	];
	if (r === "!null") return [
		"!=",
		i,
		null
	];
	let a = e.value.trim();
	if (S(r) || n === "number" && (r === "==" || r === "!=")) {
		let e = r === "<" || r === "<=" ? Number.MAX_VALUE : -Number.MAX_VALUE;
		return [
			"all",
			[
				"!=",
				["to-string", i],
				""
			],
			[
				r,
				[
					"to-number",
					i,
					e
				],
				Number(a)
			]
		];
	}
	if (n === "boolean") return [
		r,
		i,
		a.toLowerCase() === "true"
	];
	let o = a.toLowerCase(), s = ["downcase", ["to-string", i]];
	switch (r) {
		case "contains": return [
			"in",
			o,
			s
		];
		case "!contains": return ["!", [
			"in",
			o,
			s
		]];
		case "startsWith": return [
			"==",
			[
				"slice",
				s,
				0,
				o.length
			],
			o
		];
		case "endsWith": return [
			"all",
			[
				">=",
				["length", s],
				o.length
			],
			[
				"==",
				[
					"slice",
					s,
					[
						"-",
						["length", s],
						o.length
					]
				],
				o
			]
		];
		default: return [
			r,
			s,
			o
		];
	}
}
function w(e) {
	let t = e.conditions.filter(x).map(C);
	return t.length === 0 ? null : [e.match, ...t];
}
function T(e, t) {
	return JSON.stringify(e) === JSON.stringify(t);
}
function E(e, t) {
	return t ? T(e, t) ? {
		own: void 0,
		has: !0
	} : Array.isArray(e) && e[0] === "all" && e.length === 3 && T(e[2], t) ? {
		own: e[1],
		has: !0
	} : {
		own: e,
		has: !1
	} : {
		own: e,
		has: !1
	};
}
function D(e, t) {
	return !t.sourceLayer || e["source-layer"] === t.sourceLayer;
}
function O(e, t) {
	let n = w(t);
	return n !== null && e.some((e) => D(e, t) && E(e.filter, n).has);
}
function k(e, t, n) {
	let r = t ? w(t) : null, i = n ? w(n) : null;
	return e.map((e) => {
		let { own: a } = t && D(e, t) ? E(e.filter, r) : { own: e.filter }, { filter: o, ...s } = e;
		if (!i || !n || !D(e, n)) return a === void 0 ? s : {
			...s,
			filter: a
		};
		let c = Array.isArray(a) ? m(a) : a;
		return {
			...s,
			filter: c === void 0 ? i : [
				"all",
				c,
				i
			]
		};
	});
}
var A = 200;
function j(e) {
	let t = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Map();
	for (let r of e) for (let [e, i] of Object.entries(r.properties ?? {})) {
		if (t.has(e) || t.set(e, null), i == null) continue;
		let r = typeof i, a = r === "number" || r === "boolean" || r === "string" ? r : "mixed", o = t.get(e);
		if (t.set(e, !o || o === a ? a : "mixed"), r === "object") continue;
		let s = n.get(e) ?? /* @__PURE__ */ new Set();
		n.set(e, s), s.size <= A && s.add(String(i));
	}
	return [...t].map(([e, t]) => {
		let r = n.get(e), i = r && r.size <= A ? [...r] : [];
		return i.sort((e, n) => t === "number" ? Number(e) - Number(n) : e.localeCompare(n)), {
			name: e,
			kind: t ?? "mixed",
			values: i
		};
	});
}
function M(e) {
	let t = e;
	if (!t || typeof t != "object" || !Array.isArray(t.conditions)) return null;
	let n = t.conditions.filter((e) => !!e && typeof e.field == "string" && typeof e.value == "string" && [
		"string",
		"number",
		"boolean",
		"mixed"
	].includes(e.kind) && e.operator in g && x(e));
	return n.length === 0 ? null : {
		match: t.match === "any" ? "any" : "all",
		conditions: n.map(({ field: e, kind: t, operator: n, value: r }) => ({
			field: e,
			kind: t,
			operator: n,
			value: r
		})),
		...typeof t.sourceLayer == "string" ? { sourceLayer: t.sourceLayer } : {}
	};
}
function N(e) {
	return e.conditions.filter(x).map((e) => {
		let t = g[e.operator];
		return b(e.operator) ? `${e.field} ${t} ${e.value.trim()}` : `${e.field} ${t}`;
	}).join(e.match === "all" ? " and " : " or ");
}
function P(e, t) {
	let n = w(t);
	return n ? {
		...e,
		features: e.features.filter((e) => h(n, e))
	} : e;
}
function F(e, t) {
	let n = Array.isArray(t?.sublayers) ? t.sublayers : [];
	return n.length > 0 ? [...new Set(n.map((e) => e.source).filter((e) => typeof e == "string"))].map((t) => ({
		key: t,
		engineId: `${e}:${t}`
	})) : typeof t?.sourceId == "string" ? [{
		key: t.sourceId,
		engineId: t.sourceId
	}] : [];
}
function I(e, t, n) {
	return Object.entries(n).some(([n, r]) => n !== t && F(n, r).some((t) => t.engineId === e));
}
function L(e) {
	let t = e, n = M(t?.filter);
	return !t || !n ? null : t.mode === "layer" ? typeof t.from == "string" ? {
		filter: n,
		mode: "layer",
		from: t.from
	} : null : {
		filter: n,
		mode: t.mode === "data" ? "data" : "render"
	};
}
//#endregion
//#region src/components/webmapx-filter-tool.ts
var R = new Set([
	"fill",
	"line",
	"circle",
	"symbol",
	"geojson",
	"vector",
	"label",
	"fill-extrusion",
	"style"
]);
function z() {
	return {
		field: "",
		kind: "string",
		operator: "==",
		value: ""
	};
}
var B = class extends o {
	constructor(...e) {
		super(...e), this.toolId = "filter", this.layerId = "", this.sourceLayer = "", this.match = "all", this.conditions = [z()], this.fields = [], this.reading = !1, this.busy = !1, this.error = null, this.result = "", this.inPlace = !1, this.filters = /* @__PURE__ */ new Map(), this.pending = /* @__PURE__ */ new Map(), this.originals = /* @__PURE__ */ new Map(), this.counts = /* @__PURE__ */ new Map(), this.lastAdapter = null, this.mapLayers = {}, this.catalog = {}, this.sample = {
			features: [],
			complete: !1
		}, this.readToken = 0, this.wasBusy = !1, this.work = Promise.resolve();
	}
	get permalinkKey() {
		return "filter";
	}
	static {
		this.styles = [
			c,
			l,
			s,
			t`
        :host { display: block; }
        :host(:not([active])) .tool-content { display: none; }
        .tool-content {
            padding: var(--webmapx-tool-padding, var(--sl-spacing-medium));
            display: flex;
            flex-direction: column;
            gap: var(--webmapx-space-md, 0.75rem);
            font-size: var(--sl-font-size-small);
        }
        fieldset {
            margin: 0;
            min-width: 0;
            padding: 0.5rem;
            border: 1px solid var(--color-border, #d5dce3);
            border-radius: var(--webmapx-radius-md, 6px);
            display: flex;
            flex-direction: column;
            gap: 0.4rem;
        }
        legend { padding: 0 0.25rem; color: var(--color-text-secondary, #5a6773); }
        .value { display: block; }
        .value input {
            box-sizing: border-box;
            width: 100%;
            min-height: 30px;
            padding: 0 0.6rem;
            font: inherit;
            color: inherit;
            background: var(--sl-input-background-color, transparent);
            border: 1px solid var(--color-border, #d5dce3);
            border-radius: var(--webmapx-radius-sm, 4px);
        }
        .value input:focus-visible {
            outline: 2px solid var(--webmapx-focus-color, var(--color-primary, #1b6ec2));
            outline-offset: 1px;
        }
        .actions { display: flex; gap: 0.5rem; }
        .actions .main-action { flex: 1; }
        .note, .result { color: var(--color-text-secondary, #5a6773); }
        .error { color: var(--color-danger, #b3261e); }
    `
		];
	}
	onMapAttached(e) {
		if (super.onMapAttached(e), this.lastAdapter && this.lastAdapter !== e) {
			let e = /* @__PURE__ */ new Map();
			for (let [t, n] of this.filters) n.mode === "layer" ? e.set(t, n) : this.pending.set(t, n);
			this.filters = e, this.originals.clear(), this.counts.clear();
		}
		this.lastAdapter = e;
	}
	onActivate() {
		this.layerId ? this.readFields() : this.selectLayer(this.defaultLayerId());
	}
	onStateChanged(e) {
		super.onStateChanged(e), this.catalog = e.attributeMetadata ?? {};
		let t = e.mapBusy === !0, n = this.wasBusy && !t;
		this.wasBusy = t, e.mapLayers !== this.mapLayers && (this.mapLayers = e.mapLayers ?? {}, this.busy || (this.dropLost(), this.applyPending(), this.layerId && !(this.layerId in this.mapLayers) && this.selectLayer(""))), n && this.active && this.layerId && this.fields.length === 0 && this.readFields(), this.active && !this.layerId && this.layers.length > 0 && !this.busy && this.selectLayer(this.defaultLayerId());
	}
	dropLost() {
		let e = [...this.filters].filter(([e, t]) => {
			if (!(e in this.mapLayers)) return !1;
			if (t.mode === "render") {
				let n = this.adapter?.getSubLayers(e);
				return !!n && !O(n, t.filter);
			}
			return t.mode === "data" && !this.stillCut(e);
		}).map(([e]) => e);
		if (e.length === 0) return;
		let t = new Map(this.filters);
		for (let n of e) t.delete(n), this.originals.delete(n), this.counts.delete(n);
		e.includes(this.layerId) && (this.conditions = [z()]), this.filters = t, this.publish();
	}
	stillCut(e) {
		for (let [t, n] of this.counts.get(e) ?? []) {
			let e = this.adapter?.getSourceData(t);
			if (e && typeof e == "object" && e.features.length !== n) return !1;
		}
		return !0;
	}
	applyPending() {
		for (let [e, t] of [...this.pending]) {
			if (t.mode === "layer") {
				if (e in this.mapLayers) {
					this.pending.delete(e), this.record(e, t);
					continue;
				}
				let n = t.from;
				if (!(n in this.mapLayers) || !this.adapter?.getSubLayers(n)) continue;
				this.pending.delete(e), this.run(() => this.apply(n, t.filter, "layer", {
					id: e,
					keepOriginal: !0
				}));
				continue;
			}
			!(e in this.mapLayers) || !this.adapter?.getSubLayers(e) || (this.pending.delete(e), this.run(() => this.apply(e, t.filter, t.mode)));
		}
	}
	applyToolState(e) {
		for (let [t, n] of Object.entries(e)) {
			let e = L(n);
			e && this.pending.set(t, e);
		}
		this.applyPending();
	}
	record(e, t) {
		let n = new Map(this.filters);
		t ? n.set(e, t) : n.delete(e), this.filters = n, this.publish();
	}
	publish() {
		let e = Object.fromEntries([...this.filters].filter(([e]) => e in this.mapLayers));
		this.publishToolState(Object.keys(e).length > 0 ? e : null);
	}
	inPlaceFilter(e) {
		let t = this.filters.get(e);
		return t && t.mode !== "layer" ? t : null;
	}
	get layers() {
		return Object.entries(this.mapLayers).filter(([e, t]) => (!t.layerType || R.has(t.layerType)) && this.adapter?.canRebuildLayer(e) === !0).map(([e, t]) => ({
			id: e,
			label: t.label ?? e
		})).reverse();
	}
	defaultLayerId() {
		let e = this.layers;
		return (e.find((e) => this.mapLayers[e.id]?.visible !== !1) ?? e[0])?.id ?? "";
	}
	sourceLayersOf(e) {
		let t = (this.adapter?.getSubLayers(e) ?? []).map((e) => e["source-layer"]);
		return [...new Set(t.filter((e) => typeof e == "string" && e !== ""))];
	}
	selectLayer(e) {
		let t = this.inPlaceFilter(e)?.filter;
		this.layerId = e, this.sourceLayer = t?.sourceLayer ?? this.sourceLayersOf(e)[0] ?? "", this.match = t?.match ?? "all", this.conditions = t ? t.conditions.map((e) => ({ ...e })) : [z()], this.error = null, this.result = "", this.fields = [], e && this.active && this.readFields();
	}
	async readFields() {
		let e = ++this.readToken, t = this.layerId;
		if (!this.adapter || !t) return;
		this.reading = !0, await this.updateComplete, await new Promise((e) => requestAnimationFrame(() => e(null)));
		let n = await f(this.adapter, t, {
			sourceId: this.mapLayers[t]?.sourceId,
			sourceLayer: this.sourceLayer || void 0
		});
		if (e !== this.readToken) return;
		this.reading = !1;
		let r = j(n.features ?? []);
		this.sample = {
			features: n.features ?? [],
			complete: n.complete
		}, r.length > 0 && !(this.filters.has(t) && this.fields.length > 0 && !n.complete) && (this.fields = r);
	}
	run(e) {
		let t = this.work.then(async () => {
			this.busy = !0;
			try {
				return await e();
			} finally {
				this.busy = !1;
			}
		});
		return this.work = t.catch((e) => {
			console.warn("[webmapx-filter-tool] filter failed", e);
		}), t.catch(() => !1);
	}
	geojsonRefs(e) {
		return F(e, this.mapLayers[e]).filter((e) => this.adapter?.getSourceConfig(e.engineId)?.type === "geojson");
	}
	async fullData(e, t, n) {
		let r = this.adapter?.getSourceData(t);
		if (r && typeof r == "object" && Array.isArray(r.features)) return r;
		if (n !== 1 || !this.adapter) return null;
		let i = await this.adapter.queryLayerFeatures(e).catch(() => null);
		return i && Array.isArray(i.features) ? i : null;
	}
	async rebuild(e, t) {
		let n = this.adapter;
		if (!n) return !1;
		let { visible: r, transparency: i } = this.mapLayers[e] ?? {};
		if (!await n.setSubLayers(e, t)) return !1;
		let a = n.store.getState().mapLayers?.[e];
		return r === !1 && a?.visible !== !1 && n.setLayerVisibility(e, !1), typeof i == "number" && (a?.transparency ?? 0) !== i && n.setLayerOpacity(e, (100 - i) / 100), !0;
	}
	async apply(e, t, n, r = {}) {
		if (n === "layer") {
			let i = await this.makeLayer(e, t, r.id);
			return i ? (r.keepOriginal || this.adapter?.setLayerVisibility(e, !1), this.record(i.id, {
				filter: t,
				mode: n,
				from: e
			}), i) : !1;
		}
		if (n === "data") {
			let r = await this.cutData(e, t);
			return r ? (this.record(e, {
				filter: t,
				mode: n
			}), {
				id: e,
				...r
			}) : !1;
		}
		let i = this.adapter?.getSubLayers(e);
		return !i || !await this.rebuild(e, k(i, this.inPlaceFilter(e)?.filter ?? null, t)) ? !1 : (this.record(e, {
			filter: t,
			mode: n
		}), {
			id: e,
			kept: null,
			total: null
		});
	}
	async makeLayer(e, t, n) {
		let r = this.adapter, i = this.mapHost, a = r?.getSubLayers(e), o = this.mapLayers[e];
		if (!r || !a?.length || !i?.addLayerRequest) return !1;
		let s = F(e, o), c = {}, l = /* @__PURE__ */ new Set(), u = null, d = null;
		for (let n of s) {
			let { id: i, ...a } = r.getSourceConfig(n.engineId) ?? {};
			if (a.type === "geojson") {
				let r = await this.fullData(e, n.engineId, s.length);
				if (!r) return !1;
				let i = P(r, t);
				c[n.key] = {
					...a,
					data: i
				}, u = (u ?? 0) + i.features.length, d = (d ?? 0) + r.features.length;
			} else if (typeof a.type == "string") c[n.key] = a, l.add(n.key);
			else return !1;
		}
		if (Object.keys(c).length === 0) return !1;
		let f = n ?? this.freshId(e), p = k(a, null, t), m = a.map((e, t) => ({
			...l.has(e.source) ? p[t] : e,
			id: `${f}-${t}`
		})), h = `${o?.label ?? e}: ${N(t)}`, g = {
			id: f,
			type: "style",
			version: 8,
			sources: c,
			layers: m,
			metadata: {
				label: h,
				title: h,
				ownerTool: this.permalinkKey,
				...o?.attributes ? { attributes: o.attributes } : {}
			}
		}, _ = Object.keys(this.mapLayers), v = _[_.indexOf(e) + 1];
		return await i.addLayerRequest(g, void 0, v ? { beforeLayerId: v } : void 0) ? {
			id: f,
			kept: u,
			total: d
		} : !1;
	}
	freshId(e) {
		let t = (e) => e in this.mapLayers || this.filters.has(e) || this.pending.has(e), n = `${e}-filtered`;
		for (let r = 2; t(n); r += 1) n = `${e}-filtered-${r}`;
		return n;
	}
	async cutData(e, t) {
		let n = this.adapter;
		if (!n) return !1;
		let r = this.originals.get(e);
		if (!r) {
			if (!t) return {
				kept: 0,
				total: 0
			};
			let n = this.geojsonRefs(e);
			if (n.length === 0) return !1;
			r = /* @__PURE__ */ new Map();
			for (let t of n) {
				let i = await this.fullData(e, t.engineId, n.length);
				if (!i) return !1;
				r.set(t.engineId, i);
			}
			this.originals.set(e, r);
		}
		let i = [...r.keys()].filter((t) => I(t, e, this.mapLayers));
		if (t && i.length > 0) {
			let a = new Map(F(e, this.mapLayers[e]).map((e) => [e.key, e.engineId])), o = new Map(i.map((e) => {
				let { id: i, ...a } = n.getSourceConfig(e) ?? { type: "geojson" };
				return [e, {
					...a,
					data: P(r.get(e), t)
				}];
			})), s = n.getSubLayers(e) ?? [], c = s.map((e) => {
				let t = typeof e.source == "string" ? a.get(e.source) : void 0;
				return t && o.has(t) ? {
					...e,
					source: o.get(t)
				} : e;
			});
			if (!await this.rebuild(e, c)) return !1;
			let l = n.getSubLayers(e) ?? [];
			for (let t of i) {
				let n = s.find((e) => typeof e.source == "string" && a.get(e.source) === t), i = l.find((e) => e.id === n?.id)?.source;
				if (typeof i != "string") return !1;
				r.set(`${e}:${i}`, r.get(t)), r.delete(t);
			}
		}
		let a = 0, o = 0, s = /* @__PURE__ */ new Map(), c = [];
		for (let [e, n] of r) {
			let r = t ? P(n, t) : n;
			s.set(e, r.features.length), c.push([e, r]), a += r.features.length, o += n.features.length;
		}
		t ? this.counts.set(e, s) : (this.counts.delete(e), this.originals.delete(e));
		for (let [e, t] of c) if (!n.setSourceData(e, t)) return !1;
		return {
			kept: a,
			total: o
		};
	}
	get draft() {
		return {
			match: this.match,
			conditions: this.conditions.filter(x).map((e) => ({ ...e })),
			...this.sourceLayer && this.sourceLayersOf(this.layerId).length > 1 ? { sourceLayer: this.sourceLayer } : {}
		};
	}
	async handleApply() {
		let e = this.layerId, t = this.draft;
		if (!w(t)) return;
		this.error = null;
		let n = this.inPlace ? this.geojsonRefs(e).length > 0 ? "data" : "render" : "layer", r = await this.run(() => this.apply(e, t, n));
		if (!r) {
			this.error = n === "layer" ? "No filtered layer could be made from this layer." : "This layer could not be filtered.";
			return;
		}
		let i = r.kept !== null && r.total !== null ? `${r.kept} of ${r.total} features match.` : "";
		this.result = n === "layer" ? `Added the layer “${this.mapLayers[r.id]?.label ?? r.id}”. ${i}`.trim() : i || "Filter applied.", p(this, this.result), n !== "layer" && this.readFields();
	}
	async handleClear() {
		let e = this.layerId, t = this.inPlaceFilter(e);
		if (t && !await this.run(async () => {
			if (t.mode === "data") {
				if (!await this.cutData(e, null)) return !1;
			} else {
				let n = this.adapter?.getSubLayers(e);
				if (!n || !await this.rebuild(e, k(n, t.filter, null))) return !1;
			}
			return this.record(e, null), !0;
		})) {
			this.error = "The filter could not be removed.";
			return;
		}
		this.conditions = [z()], this.match = "all", this.error = null, this.result = "Filter removed.", p(this, this.result), this.readFields();
	}
	edit(e, t) {
		this.conditions = this.conditions.map((n, r) => r === e ? {
			...n,
			...t
		} : n), this.result = "";
	}
	chooseField(e, t) {
		let n = this.fields.find((e) => e.name === t);
		if (!n) return;
		let r = y(n.kind), { operator: i } = this.conditions[e];
		this.edit(e, {
			field: t,
			kind: n.kind,
			operator: r.includes(i) ? i : r[0],
			value: n.kind === "boolean" ? "true" : ""
		});
	}
	get toolTip() {
		return !this.layerId || this.result ? "" : this.conditions.some(x) ? this.inPlace ? "Press Filter to keep only the matching features in this layer." : "Press Filter to add a layer with only the matching features." : "Choose an attribute and a value to filter by.";
	}
	renderSelect(e, t, n, r, a, o = !1) {
		let s = t.indexOf(r);
		return i`
            <sl-select size="small" hoist label=${e} placeholder="Choose…"
                .value=${s >= 0 ? String(s) : ""}
                ?disabled=${o || this.busy}
                @sl-change=${(e) => {
			let n = t[Number(e.target.value)];
			n !== void 0 && n !== r && a(n);
		}}>
                ${t.map((e, t) => i`<sl-option value=${String(t)}>${n[t]}</sl-option>`)}
            </sl-select>`;
	}
	renderCondition(t, n) {
		let r = u(this.mapLayers[this.layerId]?.attributes, this.catalog), a = this.fields.map((e) => e.name);
		t.field && !a.includes(t.field) && a.unshift(t.field);
		let o = y(t.kind), s = this.fields.find((e) => e.name === t.field)?.values ?? [];
		return i`
            <fieldset>
                <legend>Condition ${n + 1}</legend>
                ${this.renderSelect("Attribute", a, a.map((e) => d(e, r)), t.field, (e) => this.chooseField(n, e), a.length === 0)}
                ${t.field ? this.renderSelect("Test", o, o.map((e) => g[e]), t.operator, (e) => this.edit(n, { operator: e })) : e}
                ${t.field && b(t.operator) ? t.kind === "boolean" ? this.renderSelect("Value", ["true", "false"], ["true", "false"], t.value, (e) => this.edit(n, { value: e })) : i`
                    <label class="value">Value
                        <input type="text" list="values-${n}" autocomplete="off"
                            inputmode=${t.kind === "number" ? "decimal" : "text"}
                            .value=${t.value}
                            @input=${(e) => this.edit(n, { value: e.target.value })}
                            @keydown=${(e) => {
			e.key === "Enter" && this.handleApply();
		}}>
                        <datalist id="values-${n}">${s.map((e) => i`<option value=${e}></option>`)}</datalist>
                    </label>` : e}
                ${this.conditions.length > 1 ? i`
                    <sl-button size="small" @click=${() => {
			this.conditions = this.conditions.filter((e, t) => t !== n);
		}}>
                        Remove condition ${n + 1}
                    </sl-button>` : e}
            </fieldset>`;
	}
	render() {
		let t = this.layers;
		if (t.length === 0) return i`<div class="tool-content">Add a layer with points, lines or areas to the map first.</div>`;
		let n = this.sourceLayersOf(this.layerId), r = this.fields.length > 0 && !this.sample.complete;
		return i`
            <div class="tool-content">
                ${this.renderSelect("Layer", t.map((e) => e.id), t.map((e) => this.inPlaceFilter(e.id) ? `${e.label} (filtered)` : e.label), this.layerId, (e) => this.selectLayer(e))}
                ${n.length > 1 ? this.renderSelect("Sub-layer", n, n, this.sourceLayer, (e) => {
			this.sourceLayer = e, this.conditions = [z()], this.fields = [], this.readFields();
		}, this.inPlaceFilter(this.layerId)?.mode === "render") : e}

                ${this.conditions.length > 1 ? i`
                    <sl-radio-group size="small" label="Show features that meet" .value=${this.match}
                        @sl-change=${(e) => {
			this.match = e.target.value === "any" ? "any" : "all", this.result = "";
		}}>
                        <sl-radio-button value="all">All conditions</sl-radio-button>
                        <sl-radio-button value="any">Any condition</sl-radio-button>
                    </sl-radio-group>` : e}

                ${this.conditions.map((e, t) => this.renderCondition(e, t))}

                ${this.reading ? i`<div class="note">Reading attributes…</div>` : e}
                ${!this.reading && this.fields.length === 0 ? i`
                    <div class="note">No features to read attributes from. Zoom or pan to where the layer is drawn.</div>` : e}
                ${r ? i`<div class="note">Attributes and suggested values come from the current view only.</div>` : e}

                <sl-button size="small" ?disabled=${this.fields.length === 0 || this.busy}
                    @click=${() => {
			this.conditions = [...this.conditions, z()];
		}}>
                    <sl-icon slot="prefix" name="plus-lg"></sl-icon>Add condition
                </sl-button>
                <sl-checkbox size="small" .checked=${this.inPlace} ?disabled=${this.busy}
                    @sl-change=${(e) => {
			this.inPlace = e.target.checked, this.result = "";
		}}>
                    Filter this layer itself
                </sl-checkbox>
                ${this.inPlace ? i`
                    <div class="note">Features that do not match are gone from this layer, for every tool, until you press Clear.</div>` : e}
                <div class="actions">
                    <sl-button class="main-action" size="small" variant="primary"
                        ?disabled=${this.busy || !this.conditions.some(x)}
                        @click=${() => void this.handleApply()}>
                        <sl-icon slot="prefix" name="funnel"></sl-icon>Filter
                    </sl-button>
                    ${this.inPlaceFilter(this.layerId) ? i`
                        <sl-button class="clear" size="small" ?disabled=${this.busy}
                            @click=${() => void this.handleClear()}>Clear</sl-button>` : e}
                </div>
                ${this.result ? i`<div class="result">${this.result}</div>` : e}
                ${this.error ? i`<div class="error" role="alert">${this.error}</div>` : e}
            </div>`;
	}
};
a([n()], B.prototype, "layerId", void 0), a([n()], B.prototype, "sourceLayer", void 0), a([n()], B.prototype, "match", void 0), a([n()], B.prototype, "conditions", void 0), a([n()], B.prototype, "fields", void 0), a([n()], B.prototype, "reading", void 0), a([n()], B.prototype, "busy", void 0), a([n()], B.prototype, "error", void 0), a([n()], B.prototype, "result", void 0), a([n()], B.prototype, "inPlace", void 0), a([n()], B.prototype, "filters", void 0), a([n()], B.prototype, "mapLayers", void 0), B = a([r("webmapx-filter-tool")], B);
//#endregion
export { B as WebmapxFilterTool };
