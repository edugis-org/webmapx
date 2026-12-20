import { n as e, t } from "./archive-urls-Dm-7xpEF.js";
import { t as n } from "./reproject-url-B0LMh2Ek.js";
import { t as r } from "./lib-CStxbLgN.js";
import { i, n as a } from "./maplibre-expression-evaluator-ChQaR-XH.js";
import { t as o } from "./wms-feature-info-BjPjL6VU.js";
import { t as s } from "./dom-focus-utils-Bn3WmmrK.js";
import { i as c, n as l, o as u, r as d, s as f, t as p } from "./view-projections-C5IjVhUX.js";
import { a as m, c as h, i as g, n as _, o as v, s as y, t as ee } from "./deferred-query-service-C4NRtr6u.js";
import { t as te } from "./reduced-motion-B1ZGBLfz.js";
import { t as ne } from "./vector-tile-features-C0E_ATGB.js";
import { equivalent as re, fromLonLat as b, get as x, getTransform as ie, transform as S, transformExtent as C } from "ol/proj";
import { register as ae } from "ol/proj/proj4";
import { VERSION as oe } from "ol/util.js";
import w from "ol/Map";
import T from "ol/View";
import { apply as E, stylefunction as D } from "ol-mapbox-style";
import "ol/ol.css";
import O from "ol/layer/Vector";
import k from "ol/source/Vector";
import se from "ol/format/GeoJSON";
import { defaults as ce } from "ol/interaction/defaults";
import le from "ol/interaction/KeyboardPan";
import ue from "ol/interaction/KeyboardZoom";
import { noModifierKeys as de, platformModifierKey as fe } from "ol/events/condition";
import A from "ol/layer/Tile";
import pe from "ol/source/OSM";
import j from "ol/source/XYZ";
import { Fill as M, Stroke as N, Style as P } from "ol/style";
import { unByKey as me } from "ol/Observable";
import { intersects as he } from "ol/extent";
import F from "ol/layer/VectorTile";
import I from "ol/source/VectorTile";
import L from "ol/format/MVT";
import { toFeature as ge } from "ol/render/Feature";
import _e from "ol/source/ImageWMS";
import ve from "ol/layer/Image";
import ye from "ol/source/TileWMS";
import { createXYZ as R } from "ol/tilegrid";
import { createFromTemplate as be } from "ol/tileurlfunction";
import xe from "ol/Feature";
import Se from "ol/geom/Polygon";
import Ce from "ol/style/Style";
import we from "ol/style/Fill";
import Te from "ol/Overlay";
//#region src/map/openlayers-services/projection-support.ts
var z = "EPSG:4326", B = /* @__PURE__ */ new Set();
function V(e) {
	if (B.has(e)) return x(e);
	let t = c(e);
	t?.proj4 && (r.defs(e, t.proj4), ae(r));
	let n = x(e);
	if (!n) return null;
	if (n.getUnits() === "degrees") return console.error(`[projection] ${e} uses degrees; a view in degrees breaks vector-tile scaling in OpenLayers.`), null;
	if (t?.proj4) {
		let t = De(e);
		if (!t) return null;
		n.setExtent(t), n.setGlobal(Ee.has(e));
	}
	return B.add(e), n;
}
var Ee = new Set([
	"EPSG:6933",
	"ESRI:54009",
	"EPSG:8857",
	"ESRI:54001"
]);
function De(e) {
	let t = r(z, e), [n, i] = u(e), a = Infinity, o = Infinity, s = -Infinity, c = -Infinity;
	for (let e = -180; e <= 180; e += 2) for (let r = n; r <= i; r += 2) {
		let n;
		try {
			n = t.forward([e, r]);
		} catch {
			continue;
		}
		!Number.isFinite(n[0]) || !Number.isFinite(n[1]) || (a = Math.min(a, n[0]), s = Math.max(s, n[0]), o = Math.min(o, n[1]), c = Math.max(c, n[1]));
	}
	let l = s - a, d = c - o;
	return !Number.isFinite(l) || !Number.isFinite(d) || l <= 0 || d <= 0 || l > Oe ? (console.error(`[projection] ${e} has no usable extent (${l} x ${d}); check its latitudeRange.`), null) : [
		a,
		o,
		s,
		c
	];
}
var Oe = 6e7;
function H(e) {
	return typeof e?.getView == "function" ? e.getView()?.getProjection()?.getCode() ?? "EPSG:3857" : p;
}
function U(e) {
	return H(e);
}
function W(e, t) {
	return S([t[0], t[1]], z, H(e));
}
function G(e, t) {
	return S([t[0], t[1]], H(e), z);
}
//#endregion
//#region src/utils/crs-identifier.ts
var ke = {
	CRS84: "EPSG:4326",
	CRS83: "EPSG:4269",
	CRS27: "EPSG:4267",
	84: "EPSG:4326",
	83: "EPSG:4269",
	27: "EPSG:4267"
};
function Ae(e) {
	if (!e) return null;
	let t = e.trim();
	if (!t) return null;
	let n = /^urn:(?:x-)?ogc:def:crs:([^:]+):([^:]*):(.+)$/i.exec(t);
	if (n) return K(n[1], n[3]);
	let r = /^https?:\/\/[^/]*opengis\.net\/def\/crs\/([^/]+)\/[^/]*\/(.+)$/i.exec(t);
	if (r) return K(r[1], r[2]);
	let i = /^https?:\/\/[^/]*opengis\.net\/gml\/srs\/([a-z]+)\.xml#(\d+)$/i.exec(t);
	if (i) return K(i[1], i[2]);
	let a = /^([A-Za-z][A-Za-z0-9_-]*)::?([^:]+)$/.exec(t);
	return a ? K(a[1], a[2]) : /^\d+$/.test(t) ? `EPSG:${t}` : null;
}
function K(e, t) {
	let n = e.trim().toUpperCase(), r = t.trim();
	if (n === "OGC" || n === "CRS") {
		let e = ke[r.toUpperCase()];
		if (e) return e;
	}
	return n === "EPSG" && r === "4326" ? "EPSG:4326" : `${n}:${r}`;
}
//#endregion
//#region src/map/openlayers-services/geojson-format.ts
var q = "EPSG:4326", J = class extends se {
	readProjectionFromObject(e) {
		return x(je(e)) ?? x(q);
	}
};
function je(e) {
	let t = Me(e);
	if (!t) return q;
	let n = Ae(t);
	return !n || n === q ? q : x(n) ? n : (console.warn(`[projection] GeoJSON declares "${t}" (${n}), which this build has no definition for; reading it as ${q}.`), q);
}
function Me(e) {
	if (!e || typeof e != "object") return null;
	let t = e.crs;
	if (!t || typeof t != "object") return null;
	let { type: n, properties: r } = t;
	return r ? n === "name" && typeof r.name == "string" ? r.name : n === "EPSG" && r.code != null ? `EPSG:${String(r.code)}` : null : null;
}
//#endregion
//#region src/map/openlayers-services/MapCoreService.ts
var Ne = class e {
	static {
		this.ZOOM_OFFSET = 1;
	}
	constructor(e, t) {
		this.store = e, this.eventBus = t, this.mapInstance = null, this.panDisabled = !1, this.mapReadyCallbacks = [], this.silentSourceIds = /* @__PURE__ */ new Set(), this.initialConfig = {
			center: [10.45, 51.17],
			zoom: 4
		}, this.layerOrderRegistry = null, this.sources = /* @__PURE__ */ new Map(), this.pendingTileLoads = 0;
	}
	toMapCoord(e) {
		return W(this.mapInstance, e);
	}
	toLonLat(e) {
		return G(this.mapInstance, e);
	}
	featureProjection() {
		return U(this.mapInstance);
	}
	toLogicalBearing(e) {
		return -(e.getRotation() || 0) * 180 / Math.PI;
	}
	toOLZoom(t) {
		return t + e.ZOOM_OFFSET;
	}
	fromOLZoom(t) {
		return t - e.ZOOM_OFFSET;
	}
	getViewportState() {
		if (this.mapInstance) {
			let e = this.mapInstance.getView();
			return {
				center: this.toLonLat(e.getCenter() || [0, 0]),
				zoom: this.fromOLZoom(e.getZoom() || 1),
				bearing: this.toLogicalBearing(e),
				pitch: 0
			};
		}
		return {
			center: [0, 0],
			zoom: 1,
			bearing: 0,
			pitch: 0
		};
	}
	setViewport(e, t, n) {
		if (!this.mapInstance) return;
		let r = this.clampZoom(t), i = this.mapInstance.getView();
		te(n) ? (i.setCenter(this.toMapCoord(e)), i.setZoom(this.toOLZoom(r))) : this.flyTo(i, this.toMapCoord(e), this.toOLZoom(r)), r !== t && this.scheduleViewportSync();
	}
	static {
		this.FLY_FIT_FRACTION = .6;
	}
	static {
		this.FLY_MIN_ZOOM_OUT = .75;
	}
	static clampNumber(e, t, n) {
		return Math.min(n, Math.max(t, e));
	}
	flyTo(t, n, r) {
		let i = t.getCenter(), a = t.getZoom();
		if (!i || a === void 0) {
			t.animate({
				center: n,
				zoom: r,
				duration: 500
			});
			return;
		}
		let o = Math.hypot(n[0] - i[0], n[1] - i[1]), s = this.mapInstance?.getSize(), c = s ? Math.min(s[0], s[1]) : 0, l = Math.min(a, r), u = t.getResolutionForZoom(l), d = c > 0 && u ? o / u : 0, f = () => {
			let i = e.clampNumber(d, 500, 1800);
			t.animate({
				center: n,
				zoom: r,
				duration: i
			});
		};
		if (o === 0 || d <= c * e.FLY_FIT_FRACTION) {
			f();
			return;
		}
		let p = o / (c * e.FLY_FIT_FRACTION), m = t.getMinZoom(), h = e.clampNumber(t.getZoomForResolution(p) ?? l, m, l - e.FLY_MIN_ZOOM_OUT);
		if (h >= l - e.FLY_MIN_ZOOM_OUT) {
			f();
			return;
		}
		let g = o / (t.getResolutionForZoom(h) ?? p), _ = e.clampNumber(150 * (a - h), 300, 1200), v = e.clampNumber(g * .6, 400, 2500), y = e.clampNumber(150 * (r - h), 300, 1200);
		t.animate({
			zoom: h,
			duration: _
		}, {
			center: n,
			duration: v
		}, {
			zoom: r,
			duration: y
		});
	}
	resolveInitialProjection(e) {
		return !e || e === "mercator" || e === "EPSG:3857" ? null : c(e) ? V(e) || (console.warn(`[projection] "${e}" could not be registered; the map is drawn in Web Mercator.`), null) : (console.warn(`[projection] "${e}" is not a view projection this build offers; the map is drawn in Web Mercator.`), null);
	}
	initialize(e, t) {
		let n = t?.center ?? this.initialConfig.center, r = t?.zoom ?? this.initialConfig.zoom, i = this.toOLZoom(r);
		this.minZoom = t?.minZoom, this.maxZoom = t?.maxZoom;
		let a = t?.minZoom, o = t?.maxZoom, c = this.resolveContainer(e), l = this.resolveInitialProjection(t?.projection), u = l?.getCode() ?? "EPSG:3857", f = {
			center: S(d(u, n), "EPSG:4326", u),
			zoom: i,
			multiWorld: !0
		};
		a !== void 0 && (f.minZoom = this.toOLZoom(a)), o !== void 0 && (f.maxZoom = this.toOLZoom(o)), t?.maxBounds && (this.maxBounds = t.maxBounds, f.extent = C(t.maxBounds, "EPSG:4326", u)), l && (f.projection = l), this.mapInstance = new w({
			target: c,
			layers: [],
			view: new T({ ...f }),
			controls: [],
			keyboardEventTarget: document,
			interactions: ce({ keyboard: !1 }).extend([new le({ condition: (e) => de(e) && !s(e.originalEvent) }), new ue({ condition: (e) => !fe(e) && !s(e.originalEvent) })])
		});
		let p = this.mapInstance.getViewport();
		if (p && (p.tabIndex = -1), t?.styleUrl) E(this.mapInstance, t.styleUrl).catch((e) => {
			console.error("[OL CORE] Failed to apply style from URL:", e);
		});
		else if (t?.style) {
			let e = {
				version: 8,
				...t.style
			};
			Array.isArray(e.layers) && e.layers.length > 0 && E(this.mapInstance, e).catch((e) => {
				console.error("[OL CORE] Failed to apply inline style:", e);
			});
		}
		this.mapInstance.once("rendercomplete", () => {
			let e = this.buildViewportFeature();
			this.store.dispatch({
				mapLoaded: !0,
				zoomLevel: r,
				mapCenter: n,
				mapViewportBounds: e
			}, "MAP"), this.flushMapReadyCallbacks();
		}), this.attachLoadingEvents(this.mapInstance), this.attachViewEvents(this.mapInstance.getView()), this.mapInstance.on("moveend", () => {
			this.emitViewChangeEnd();
		}), this.mapInstance.on("pointerdrag", () => {
			this.dispatchViewportBoundsSnapshot(), this.emitViewChange();
		}), this.attachPointerEvents(this.mapInstance);
	}
	attachViewEvents(e) {
		e.on("change:resolution", () => {
			let t = this.fromOLZoom(e.getZoom() || 0), n = this.buildViewportFeature();
			this.store.dispatch({
				zoomLevel: t,
				mapViewportBounds: n
			}, "MAP"), this.eventBus?.emit({
				type: "zoom-end",
				zoom: t
			});
		}), e.on("change:center", () => {
			let t = this.toLonLat(e.getCenter() || [0, 0]), n = this.fromOLZoom(e.getZoom() || 0), r = this.buildViewportFeature();
			this.store.dispatch({
				mapCenter: t,
				zoomLevel: n,
				mapViewportBounds: r
			}, "MAP");
		}), e.on("change:rotation", () => {
			let t = this.toLonLat(e.getCenter() || [0, 0]), n = this.fromOLZoom(e.getZoom() || 0), r = this.buildViewportFeature();
			this.store.dispatch({
				mapCenter: t,
				zoomLevel: n,
				mapViewportBounds: r
			}, "MAP"), this.emitViewChange();
		});
	}
	attachPointerEvents(e) {
		e.on("pointermove", (e) => {
			if (e.dragging && !this.panDisabled) return;
			let t = this.toLonLat(e.coordinate), n = [e.pixel[0], e.pixel[1]], r = this.computePointerResolution();
			this.eventBus?.emit({
				type: "pointer-move",
				coords: t,
				pixel: n,
				resolution: r,
				originalEvent: e.originalEvent
			}), this.store.dispatch({
				pointerCoordinates: t,
				pointerResolution: r
			}, "MAP");
		}), e.getViewport().addEventListener("mouseout", (e) => {
			this.eventBus?.emit({
				type: "pointer-leave",
				originalEvent: e
			}), this.store.dispatch({
				pointerCoordinates: null,
				pointerResolution: null
			}, "MAP");
		}), e.on("click", (e) => {
			let t = this.toLonLat(e.coordinate), n = [e.pixel[0], e.pixel[1]], r = this.computePointerResolution();
			this.eventBus?.emit({
				type: "click",
				coords: t,
				pixel: n,
				resolution: r,
				originalEvent: e.originalEvent
			}), this.store.dispatch({
				lastClickedCoordinates: t,
				lastClickedResolution: r,
				pointerCoordinates: t,
				pointerResolution: r
			}, "MAP");
		}), e.on("dblclick", (e) => {
			let t = this.toLonLat(e.coordinate), n = [e.pixel[0], e.pixel[1]];
			this.eventBus?.emit({
				type: "dblclick",
				coords: t,
				pixel: n,
				originalEvent: e.originalEvent
			});
		}), e.getViewport().addEventListener("pointerdown", (t) => {
			let n = e.getEventPixel(t), r = e.getCoordinateFromPixel(n);
			if (!r) return;
			let i = this.toLonLat(r);
			this.eventBus?.emit({
				type: "pointer-down",
				coords: i,
				pixel: n,
				button: t.button,
				originalEvent: t
			});
		}), e.getViewport().addEventListener("pointerup", (t) => {
			let n = e.getEventPixel(t), r = e.getCoordinateFromPixel(n);
			if (!r) return;
			let i = this.toLonLat(r);
			this.eventBus?.emit({
				type: "pointer-up",
				coords: i,
				pixel: n,
				button: t.button,
				originalEvent: t
			});
		}), e.getViewport().addEventListener("pointercancel", () => {
			this.eventBus?.emit({ type: "pointer-cancel" });
		}), e.getViewport().addEventListener("contextmenu", (t) => {
			t.preventDefault();
			let n = e.getEventPixel(t), r = e.getCoordinateFromPixel(n);
			if (r) {
				let e = this.toLonLat(r);
				this.eventBus?.emit({
					type: "contextmenu",
					coords: e,
					pixel: [n[0], n[1]],
					originalEvent: t
				});
			}
		});
	}
	computePointerResolution() {
		if (!this.mapInstance) return null;
		let e = this.mapInstance.getView().getResolution();
		if (!e) return null;
		let t = e / 111320;
		return {
			lng: t,
			lat: t
		};
	}
	emitViewChange() {
		if (!this.eventBus || !this.mapInstance) return;
		let e = this.mapInstance.getView(), t = this.toLonLat(e.getCenter() || [0, 0]), n = e.calculateExtent(this.mapInstance.getSize()), r = this.toLonLat([n[0], n[1]]), i = this.toLonLat([n[2], n[3]]);
		this.eventBus.emit({
			type: "view-change",
			center: t,
			zoom: this.fromOLZoom(e.getZoom() || 0),
			bearing: this.toLogicalBearing(e),
			pitch: 0,
			bounds: {
				sw: r,
				ne: i
			}
		});
	}
	emitViewChangeEnd() {
		if (!this.eventBus || !this.mapInstance) return;
		let e = this.mapInstance.getView(), t = this.toLonLat(e.getCenter() || [0, 0]), n = e.calculateExtent(this.mapInstance.getSize()), r = this.toLonLat([n[0], n[1]]), i = this.toLonLat([n[2], n[3]]);
		this.eventBus.emit({
			type: "view-change-end",
			center: t,
			zoom: this.fromOLZoom(e.getZoom() || 0),
			bearing: this.toLogicalBearing(e),
			pitch: 0,
			bounds: {
				sw: r,
				ne: i
			}
		});
	}
	setZoom(e) {
		if (this.mapInstance) {
			let t = this.clampZoom(e), n = this.mapInstance.getView();
			if (this.fromOLZoom(n.getZoom() || 0) === t && t !== e) {
				this.scheduleViewportSync();
				return;
			}
			n.setZoom(this.toOLZoom(t));
		}
	}
	getZoom() {
		return this.fromOLZoom(this.mapInstance?.getView().getZoom() || this.toOLZoom(this.initialConfig.zoom));
	}
	getNavigationCapabilities() {
		return {
			bearing: !0,
			pitch: !1,
			keyboard: !0
		};
	}
	getBearing() {
		let e = this.mapInstance?.getView();
		return e ? this.toLogicalBearing(e) : 0;
	}
	setBearing(e) {
		let t = this.mapInstance?.getView();
		t && t.setRotation(-e * Math.PI / 180);
	}
	getPitch() {
		return 0;
	}
	setPitch(e) {}
	setTerrainEnabled(e) {
		return !1;
	}
	isTerrainEnabled() {
		return null;
	}
	resetNorth() {
		this.setBearing(0);
	}
	resetNorthPitch() {
		this.resetNorth();
	}
	setProjection(e) {
		let t = typeof e == "string" ? e : e.name;
		if (!this.mapInstance || !c(t)) return !1;
		let n = V(t);
		if (!n) return !1;
		let r = this.mapInstance.getView(), i = r.getProjection();
		if (re(i, n)) return !0;
		let a = d(t, this.toLonLat(r.getCenter() ?? [0, 0])), o = (r.getResolution() ?? 1) / f(i.getCode(), a[1]) * f(t, a[1]), s;
		try {
			s = new T({
				projection: n,
				multiWorld: !0,
				center: S(a, "EPSG:4326", t),
				resolution: o,
				rotation: r.getRotation(),
				...this.minZoom === void 0 ? {} : { minZoom: this.toOLZoom(this.minZoom) },
				...this.maxZoom === void 0 ? {} : { maxZoom: this.toOLZoom(this.maxZoom) },
				...this.maxBounds ? { extent: C(this.maxBounds, "EPSG:4326", t) } : {}
			});
		} catch (e) {
			return console.error(`[projection] could not build a view in ${t}; the map was left unchanged.`, e), !1;
		}
		return this.reprojectRenderedGeometry(i.getCode(), t) ? (this.mapInstance.setView(s), this.attachViewEvents(s), this.scheduleViewportSync(), !0) : !1;
	}
	reprojectRenderedGeometry(e, t) {
		if (!this.mapInstance) return !1;
		let n = ie(e, t);
		if (typeof n != "function") return console.error(`[projection] OpenLayers has no transform from ${e} to ${t}; the view was left unchanged.`), !1;
		let r = 0, i = /* @__PURE__ */ new Set(), a = (e) => {
			for (let t of e.getFeatures()) {
				let e = t.getGeometry();
				if (!(!e || i.has(e))) {
					i.add(e);
					try {
						e.applyTransform(n);
					} catch {
						r++;
					}
				}
			}
		}, o = (e) => {
			let t = typeof e?.getSource == "function" ? e.getSource() : null;
			t instanceof k && a(t), (typeof e?.getLayers == "function" ? e.getLayers() : null)?.forEach?.(o);
		};
		for (let e of this.layerOrderRegistry?.sharedVectorSources?.() ?? []) a(e);
		return this.mapInstance.getLayers().forEach(o), this.mapInstance.getOverlays().forEach((e) => {
			let t = e.getPosition();
			if (t) try {
				e.setPosition(n(t, void 0, t.length));
			} catch {
				r++;
			}
		}), r > 0 && console.warn(`[projection] ${r} ${r === 1 ? "feature" : "features"} could not be converted to ${t} and were left where they were.`), !0;
	}
	getProjection() {
		return { name: H(this.mapInstance) };
	}
	scheduleViewportSync() {
		this.mapInstance && requestAnimationFrame(() => {
			if (!this.mapInstance) return;
			let e = this.mapInstance.getView(), t = this.toLonLat(e.getCenter() || [0, 0]), n = this.fromOLZoom(e.getZoom() || 0), r = this.buildViewportFeature();
			this.store.dispatch({
				zoomLevel: n,
				mapCenter: t,
				mapViewportBounds: r
			}, "MAP"), this.emitViewChangeEnd();
		});
	}
	clampZoom(e) {
		let t = e;
		return this.minZoom !== void 0 && (t = Math.max(t, this.minZoom)), this.maxZoom !== void 0 && (t = Math.min(t, this.maxZoom)), t;
	}
	setLayerOrderRegistry(e) {
		this.layerOrderRegistry = e;
	}
	addLayer(e, t) {
		if (!this.mapInstance) return !1;
		let n = e.source, r = this.sources.get(n);
		if (!r) return console.error(`[OL CORE] Source "${n}" not found for layer "${e.id}".`), !1;
		let i = e?.metadata && typeof e.metadata == "object" ? e.metadata : {};
		r.olLayer.__mapLayerId = typeof i.mapLayerId == "string" ? i.mapLayerId : e.id, this.layerOrderRegistry?.registerInlineLayer(r.olLayer.__mapLayerId ?? e.id, r.olLayer, t);
		let a = t?.beforeLayerId, o = t?.afterLayerId;
		if (typeof a == "string") {
			let t = r.layers.findIndex((e) => e?.id === a);
			t >= 0 ? r.layers.splice(t, 0, e) : r.layers.push(e);
		} else if (typeof o == "string") {
			let t = r.layers.findIndex((e) => e?.id === o);
			t >= 0 ? r.layers.splice(t + 1, 0, e) : r.layers.push(e);
		} else r.layers.push(e);
		return this.updateStyle(n), !0;
	}
	removeLayer(e) {
		for (let [t, n] of this.sources.entries()) {
			let r = n.layers.findIndex((t) => t.id === e);
			if (r > -1) {
				n.layers.splice(r, 1), n.layers.length === 0 ? (this.mapInstance?.removeLayer(n.olLayer), this.sources.delete(t), this.layerOrderRegistry?.unregisterInlineLayer(e)) : this.updateStyle(t);
				return;
			}
		}
	}
	addSource(e, t) {
		if (this.sources.has(e)) return;
		let n = new k({ features: new J().readFeatures(t.data, {
			dataProjection: "EPSG:4326",
			featureProjection: this.featureProjection()
		}) });
		n.set("_webmapx_source_id", e);
		let r = new O({ source: n });
		this.sources.set(e, {
			source: n,
			layers: [],
			olLayer: r
		}), this.mapInstance?.addLayer(r);
	}
	removeSource(e) {
		let t = this.sources.get(e);
		t && (this.mapInstance?.removeLayer(t.olLayer), this.sources.delete(e));
	}
	getSource(e) {
		let t = this.sources.get(e);
		if (t) return {
			id: e,
			setData: (e) => {
				t.source.clear(), t.source.addFeatures(new J().readFeatures(e, {
					dataProjection: "EPSG:4326",
					featureProjection: this.featureProjection()
				}));
			}
		};
	}
	project(e) {
		if (!this.mapInstance) return console.warn("[CORE SERVICE - OpenLayers] project called before map instance is ready."), [0, 0];
		let t = this.toMapCoord(e), n = this.mapInstance.getPixelFromCoordinate(t);
		return n ? [n[0], n[1]] : [0, 0];
	}
	unproject(e) {
		if (!this.mapInstance) return null;
		let t = this.mapInstance.getCoordinateFromPixel([e[0], e[1]]);
		return t ? this.toLonLat(t) : null;
	}
	fitBounds(e) {
		if (!this.mapInstance) return;
		let t = this.toMapCoord([e[0], e[1]]), n = this.toMapCoord([e[2], e[3]]), r = [
			t[0],
			t[1],
			n[0],
			n[1]
		];
		this.mapInstance.getView().fit(r, {
			size: this.mapInstance.getSize(),
			padding: [
				40,
				40,
				40,
				40
			],
			duration: 3e3
		});
	}
	setCursor(e) {
		if (!this.mapInstance) return;
		let t = this.mapInstance.getViewport();
		t.style.cursor = e;
	}
	setPanEnabled(e) {
		this.mapInstance && (this.panDisabled = !e, this.mapInstance.getInteractions().forEach((t) => {
			t.constructor?.name === "DragPan" && t.setActive(e);
		}));
	}
	setTouchCaptureEnabled(e) {
		if (!this.mapInstance) return;
		let t = this.mapInstance.getViewport();
		t.style.touchAction = e ? "" : "none";
	}
	setDoubleClickZoomEnabled(e) {}
	setLayerVisibility(e, t) {
		let n = this.sources.get(e);
		n?.olLayer && n.olLayer.setVisible(t);
	}
	getSourceData(e) {
		let t = this.sources.get(e);
		if (!t) return null;
		let n = new J();
		return {
			type: "FeatureCollection",
			features: t.source.getFeatures().map((e) => JSON.parse(n.writeFeature(e, {
				dataProjection: "EPSG:4326",
				featureProjection: this.featureProjection()
			})))
		};
	}
	updateStyle(e) {
		let t = this.sources.get(e);
		if (!t) return;
		let n = {
			version: 8,
			sources: { [e]: { type: "geojson" } },
			layers: t.layers
		};
		D(t.olLayer, n, e);
	}
	suppressBusySignalForSource(e) {
		this.silentSourceIds.add(e);
	}
	unsuppressBusySignalForSource(e) {
		this.silentSourceIds.delete(e);
	}
	onMapReady(e) {
		if (this.mapInstance) {
			e(this.mapInstance);
			return;
		}
		this.mapReadyCallbacks.push(e);
	}
	flushMapReadyCallbacks() {
		this.mapInstance && this.mapReadyCallbacks.splice(0).forEach((e) => {
			try {
				e(this.mapInstance);
			} catch (e) {
				console.error("[OL CORE SERVICE] mapReady callback failed.", e);
			}
		});
	}
	attachLoadingEvents(e) {
		let t = (e) => {
			let t = e.getSource?.();
			if (!t) return;
			let n = t.get?.("_webmapx_source_id");
			t.on?.("tileloadstart", () => {
				n && this.silentSourceIds.has(n) || (this.pendingTileLoads++, this.store.dispatch({ mapBusy: !0 }, "MAP"));
			});
			let r = () => {
				this.pendingTileLoads = Math.max(0, this.pendingTileLoads - 1), this.pendingTileLoads === 0 && this.store.dispatch({ mapBusy: !1 }, "MAP");
			};
			t.on?.("tileloadend", r), t.on?.("tileloaderror", r);
		};
		e.getLayers().forEach(t), e.getLayers().on("add", (e) => {
			t(e.element);
		}), e.on("rendercomplete", () => {
			this.pendingTileLoads === 0 && this.store.dispatch({ mapBusy: !1 }, "MAP");
		}), e.on("loadstart", () => {
			this.store.dispatch({ mapBusy: !0 }, "MAP");
		});
	}
	dispatchViewportBoundsSnapshot() {
		let e = this.buildViewportFeature();
		this.store.dispatch({ mapViewportBounds: e }, "MAP");
	}
	buildViewportFeature() {
		if (!this.mapInstance) return null;
		let e = this.mapInstance.getView(), t = this.mapInstance.getSize();
		if (!t) return null;
		let n = [], r = e.getCenter(), i = e.getResolution();
		if (r && typeof i == "number") {
			let a = e.getRotation(), o = t[0] * i / 2, s = t[1] * i / 2, c = Math.cos(a), l = Math.sin(a), u = (e, t) => {
				let n = [r[0] + e * c - t * l, r[1] + e * l + t * c];
				return this.toLonLat(n);
			};
			n.push(u(-o, -s), u(o, -s), u(o, s), u(-o, s));
		}
		if (n.length === 0) {
			let r = e.calculateExtent(t), i = this.toLonLat([r[0], r[1]]), a = this.toLonLat([r[2], r[3]]);
			n.push([i[0], i[1]], [i[0], a[1]], [a[0], a[1]], [a[0], i[1]]);
		}
		return n.length > 0 && n.push(n[0]), {
			type: "Feature",
			properties: { role: "mapViewport" },
			geometry: {
				type: "Polygon",
				coordinates: [n]
			}
		};
	}
	resolveContainer(e) {
		let t = document.getElementById(e);
		if (!t) throw Error(`Container #${e} not found.`);
		if (t.tagName.toLowerCase() === "webmapx-map") {
			let e = t.querySelector("[slot=\"map-view\"]");
			if (e) return e;
		}
		return t;
	}
}, Pe = class {
	constructor() {}
	setBufferRadius(e) {
		console.log(`[OL SERVICE] Set buffer radius to ${e}km.`);
	}
	toggleTool() {
		console.log("[OL SERVICE] Toggled tool activation.");
	}
}, Y = class {
	constructor(e, t) {
		this.id = e, this.source = t;
	}
	setData(e) {
		this.source.clear();
		let t = new J().readFeatures(e, { featureProjection: "EPSG:3857" });
		this.source.addFeatures(t);
	}
}, X = class {
	constructor(e, t, n, r) {
		this.id = e, this.layer = t, this.sourceId = n, this.map = r;
	}
	getSource() {
		return new Y(this.sourceId, this.layer.getSource());
	}
	remove() {
		this.map.removeLayer(this.layer);
	}
}, Z = 1, Fe = class {
	constructor(e) {
		this.map = e, this.sources = new globalThis.Map(), this.layers = new globalThis.Map();
	}
	setViewport(e, t, n, r) {
		this.map.getView().animate({
			center: b(e),
			zoom: t + Z,
			rotation: n ? n * Math.PI / 180 : 0,
			duration: 0
		});
	}
	createSource(e, t) {
		if (!this.sources.has(e)) {
			let n = new k({ features: new J().readFeatures(t, { featureProjection: "EPSG:3857" }) });
			this.sources.set(e, n);
		}
		return new Y(e, this.sources.get(e));
	}
	getSource(e) {
		let t = this.sources.get(e);
		return t ? new Y(e, t) : null;
	}
	createLayer(e) {
		if (!this.layers.has(e.id)) {
			let t = this.sources.get(e.source);
			if (!t) throw Error(`Source "${e.source}" not found. Create source before layer.`);
			let n = new O({
				source: t,
				style: this.createStyle(e)
			});
			n.__layerId = e.id, this.map.addLayer(n), this.layers.set(e.id, n);
		}
		return new X(e.id, this.layers.get(e.id), e.source, this.map);
	}
	getLayer(e) {
		let t = this.layers.get(e);
		return t ? new X(e, t, Array.from(this.sources.entries()).find(([e, n]) => n === t.getSource())?.[0] ?? "", this.map) : null;
	}
	onReady(e) {
		this.map.once("rendercomplete", e), setTimeout(() => {
			this.map.getView() && e();
		}, 0);
	}
	destroy() {
		this.map.setTarget(void 0), this.sources.clear(), this.layers.clear();
	}
	createStyle(e) {
		let t = e.paint || {};
		switch (e.type) {
			case "fill": return new P({
				fill: new M({ color: this.toRgba(t["fill-color"] || "#000000", t["fill-opacity"] ?? 1) }),
				stroke: new N({
					color: this.toRgba(t["fill-color"] || "#000000", t["fill-opacity"] ?? 1),
					width: 1
				})
			});
			case "line": return new P({ stroke: new N({
				color: this.toRgba(t["line-color"] || "#000000", t["line-opacity"] ?? 1),
				width: t["line-width"] || 1
			}) });
			case "circle": return new P({
				fill: new M({ color: "#3399CC" }),
				stroke: new N({
					color: "#fff",
					width: 1
				})
			});
			default: return new P();
		}
	}
	toRgba(e, t) {
		if (e.startsWith("#")) {
			let n = e.slice(1);
			return `rgba(${parseInt(n.slice(0, 2), 16)}, ${parseInt(n.slice(2, 4), 16)}, ${parseInt(n.slice(4, 6), 16)}, ${t})`;
		}
		return e;
	}
}, Ie = class {
	createMap(e, t) {
		let n = t?.center ?? [0, 0], r = (t?.zoom ?? 2) + Z, i = new w({
			target: e,
			layers: [new A({ source: t?.tileUrl || Array.isArray(t?.tileUrls) && t.tileUrls.length > 0 ? new j({
				...Array.isArray(t?.tileUrls) && t.tileUrls.length > 0 ? { urls: t.tileUrls } : { url: t?.tileUrl },
				tileSize: t.tileSize ?? 256,
				attributions: t.tileAttribution
			}) : new pe({ attributions: t?.tileAttribution }) })],
			view: new T({
				center: b(n),
				zoom: r
			}),
			controls: []
		});
		return t?.interactive === !1 && i.getInteractions().forEach((e) => {
			e.setActive(!1);
		}), new Fe(i);
	}
};
//#endregion
//#region src/map/openlayers-services/filter-prefilter.ts
function Le(e, t) {
	return $(e, t) !== !1;
}
function Q(e) {
	if (!Array.isArray(e) || e.length === 0) return !1;
	let [t, ...n] = e;
	return t === "all" ? n.some(Q) : t === "any" ? n.length > 0 && n.every(Q) : Re.has(t) && n.length === 2 && ze(n[0], n[1]) !== null && Be(n[1]);
}
var Re = new Set([
	"==",
	"!=",
	"<",
	"<=",
	">",
	">="
]);
function $(e, t) {
	if (!Array.isArray(e) || e.length === 0) return null;
	let [n, ...r] = e;
	if (n === "all") {
		let e = !0;
		for (let n of r) {
			let r = $(n, t);
			if (r === !1) return !1;
			r === null && (e = null);
		}
		return e;
	}
	if (n === "any") {
		let e = !1;
		for (let n of r) {
			let r = $(n, t);
			if (r === !0) return !0;
			r === null && (e = null);
		}
		return e;
	}
	if (!Re.has(n) || r.length !== 2) return null;
	let i = ze(r[0], r[1]);
	return i === null || !Be(r[1]) ? null : He(n, t[i], Ve(r[1]));
}
function ze(e, t) {
	return Array.isArray(e) && e[0] === "get" && e.length === 2 && typeof e[1] == "string" ? e[1] : typeof e == "string" && !Array.isArray(t) && !e.startsWith("$") ? e : null;
}
function Be(e) {
	return Array.isArray(e) ? e[0] === "literal" && e.length === 2 && !Array.isArray(e[1]) : e === null || [
		"string",
		"number",
		"boolean"
	].includes(typeof e);
}
function Ve(e) {
	return Array.isArray(e) ? e[1] : e;
}
function He(e, t, n) {
	if (e === "==") return t === n;
	if (e === "!=") return t !== n;
	if (typeof t != typeof n || typeof t != "number" && typeof t != "string") return !1;
	let r = t, i = n;
	return e === "<" ? r < i : e === "<=" ? r <= i : e === ">" ? r > i : r >= i;
}
//#endregion
//#region src/map/openlayers-services/MapLayerService.ts
var Ue = "warpedmap://", We = [
	-2e7,
	-2e7,
	2e7,
	2e7
];
function Ge(e, t) {
	let n = e.indexOf("?"), r = n === -1 ? e : e.slice(0, n + 1) + e.slice(n + 1).replace(/#/g, "%23"), i;
	try {
		i = new URL(r, window.location.href);
	} catch {
		return e;
	}
	for (let [e, n] of Object.entries(t)) {
		for (let t of [...i.searchParams.keys()]) t.toLowerCase() === e.toLowerCase() && i.searchParams.delete(t);
		n !== null && i.searchParams.set(e, n);
	}
	return i.href.replace(/%7B/g, "{").replace(/%7D/g, "}");
}
var Ke = class r {
	static {
		this.LAYOUT_KEYS = new Set([
			"text-size",
			"icon-size",
			"text-field",
			"visibility"
		]);
	}
	constructor(e, t) {
		this.logicalToNative = /* @__PURE__ */ new Map(), this.logicalSourceToNative = /* @__PURE__ */ new Map(), this.nativeLayerToSource = /* @__PURE__ */ new Map(), this.nativeLayerInstances = /* @__PURE__ */ new Map(), this.rasterOpacityAuthored = /* @__PURE__ */ new Map(), this.rasterOpacityFactor = /* @__PURE__ */ new Map(), this.spriteResourceCache = /* @__PURE__ */ new Map(), this.warpedMapLayers = /* @__PURE__ */ new Map(), this.compositeSubLayerCache = /* @__PURE__ */ new Map(), this.geojsonSources = /* @__PURE__ */ new Map(), this.geojsonViews = /* @__PURE__ */ new Map(), this.styleBackedLayerCache = /* @__PURE__ */ new Map(), this.sourceIdCounter = 0, this.map = e, this.store = t;
	}
	findLayerIndexByInstance(e) {
		return this.map.getLayers().getArray().findIndex((t) => t === e);
	}
	resolveInsertIndexFromOptions(e) {
		if (e?.beforeLayerId) {
			let t = this.logicalToNative.get(e.beforeLayerId) ?? [];
			for (let e of t) {
				let t = this.nativeLayerInstances.get(e);
				if (!t) continue;
				let n = this.findLayerIndexByInstance(t);
				if (n >= 0) return n;
			}
			let n = this.map.getLayers().getArray().findIndex((t) => t.__mapLayerId === e.beforeLayerId);
			if (n >= 0) return n;
		}
		if (e?.afterLayerId) {
			let t = this.logicalToNative.get(e.afterLayerId) ?? [];
			for (let e = t.length - 1; e >= 0; --e) {
				let n = this.nativeLayerInstances.get(t[e]);
				if (!n) continue;
				let r = this.findLayerIndexByInstance(n);
				if (r >= 0) return r + 1;
			}
			let n = this.map.getLayers().getArray().findIndex((t) => t.__mapLayerId === e.afterLayerId);
			if (n >= 0) return n + 1;
		}
	}
	resolveInsertIndex(e) {
		let t = this.resolveInsertIndexFromOptions(e);
		if (t !== void 0) return t;
		let n = e?.beforeLayerId ?? e?.afterLayerId;
		if (!n) return;
		let r = e?.beforeLayerId !== void 0, i = 0;
		for (let [e, t] of this.logicalToNative.entries()) {
			if (e === n) return r ? i : i + t.length;
			for (let e of t) this.nativeLayerInstances.has(e) && i++;
		}
	}
	addMapLayerAtIndex(e, t) {
		if (typeof t != "number" || !Number.isFinite(t)) {
			this.map.addLayer(e);
			return;
		}
		let n = this.map.getLayers(), r = Math.max(0, Math.min(t, n.getLength()));
		return n.insertAt(r, e), r + 1;
	}
	sourceIdAliases(e) {
		let t = new Set([e]), n = this.logicalSourceToNative.get(e);
		n && t.add(n);
		for (let [n, r] of this.logicalSourceToNative.entries()) r === e && t.add(n);
		return t;
	}
	setSourceTiles(e, t) {
		let [n] = t;
		if (!n) return !1;
		let r = !1, i = this.sourceIdAliases(e);
		for (let [e, t] of this.nativeLayerToSource.entries()) {
			if (!i.has(t)) continue;
			let a = this.nativeLayerInstances.get(e)?.getSource?.();
			if (a) if (typeof a.updateParams == "function") {
				let { params: e } = this.parseUrlParams(n), t = {};
				for (let [n, r] of Object.entries(e)) t[n.toUpperCase()] = r;
				let i = a.getParams?.();
				if (i) for (let e of Object.keys(i)) e.toUpperCase() in t || delete i[e];
				a.updateParams(t), r = !0;
			} else typeof a.setUrl == "function" && (a.setUrl(n), r = !0);
		}
		return r;
	}
	setSourceParams(e, t) {
		let n = this.sourceIdAliases(e), r = !1;
		for (let [e, i] of this.nativeLayerToSource.entries()) {
			if (!n.has(i)) continue;
			let a = this.nativeLayerInstances.get(e)?.getSource?.();
			if (!a) continue;
			if (typeof a.updateParams == "function") {
				let e = a.getParams?.(), n = {};
				for (let [r, i] of Object.entries(t)) {
					if (e) for (let t of Object.keys(e)) t.toLowerCase() === r.toLowerCase() && delete e[t];
					i !== null && (n[r.toUpperCase()] = i);
				}
				a.updateParams(n), r = !0;
				continue;
			}
			let o = a.getUrls?.()?.[0] ?? a.getUrl?.();
			typeof o != "string" || typeof a.setUrl != "function" || (a.setUrl(Ge(o, t)), r = !0);
		}
		return r;
	}
	getSourceTiles(e) {
		let t = this.sourceIdAliases(e);
		for (let [e, n] of this.nativeLayerToSource.entries()) {
			if (!t.has(n)) continue;
			let r = this.nativeLayerInstances.get(e)?.getSource?.();
			if (!r) continue;
			let i = r.getUrls?.()?.[0] ?? r.getUrl?.();
			if (typeof i != "string") continue;
			let a = r.getParams?.();
			if (!a) return [i];
			let o = new URL(i, window.location.href);
			for (let [e, t] of Object.entries(a)) t != null && o.searchParams.set(e, String(t));
			return [o.href.replace(/%7B/g, "{").replace(/%7D/g, "}")];
		}
		return null;
	}
	getOrCreateNativeSourceId(e) {
		if (this.logicalSourceToNative.has(e.id)) return this.logicalSourceToNative.get(e.id);
		let t = `src-${e.id}-${this.sourceIdCounter++}`;
		return this.logicalSourceToNative.set(e.id, t), t;
	}
	isWarpedMapSource(e) {
		return e.type === "raster" && "url" in e ? (Array.isArray(e.url) ? e.url[0] : e.url).startsWith(Ue) : !1;
	}
	parseWarpedMapUrl(e) {
		return e.startsWith(Ue) ? "https://" + e.slice(12) : e;
	}
	async addWarpedMapLayer(e, t, n) {
		let { WarpedMapLayer: r } = await import("./dist-BdJRhgqw.js"), i = `warpedmap-${e}`, a = new r(), o = a;
		return typeof o.getDeclutter != "function" && (o.getDeclutter = () => !1), typeof o.renderDeferred != "function" && (o.renderDeferred = () => {}), this.addMapLayerAtIndex(a, n), await a.addGeoreferenceAnnotationByUrl(t), this.warpedMapLayers.set(e, a), this.nativeLayerInstances.set(i, a), this.logicalToNative.set(e, [i]), !0;
	}
	async addLayer(e, t) {
		let n = e.id, r = this.resolveInsertIndex(t);
		if (e.type === "allmaps") return this.addWarpedMapLayer(n, e.annotation, r);
		if (e.type === "style") {
			let n = y(e);
			return n ? this.addCompositeLayer(n, t) : !1;
		}
		let i = e;
		if (!i.source) return !1;
		let a = e.sources?.[i.source], o = a ? h(i.source, a) : null;
		if (!o) return !1;
		if (this.isWarpedMapSource(o)) {
			let e = Array.isArray(o.url) ? o.url[0] : o.url, t = this.parseWarpedMapUrl(e);
			return this.addWarpedMapLayer(n, t, r);
		}
		let s = this.getOrCreateNativeSourceId(o), c = [], l = `${n}-${o.id}-${i.type}`;
		if (!this.nativeLayerInstances.has(l)) {
			let e = await this.createLayer(l, i, o);
			e && (e.__mapLayerId = n, this.addMapLayerAtIndex(e, r), this.nativeLayerInstances.set(l, e), this.compositeSubLayerCache.set(l, {
				spec: i,
				sourceConfig: o
			}));
		}
		return c.push(l), this.nativeLayerToSource.set(l, s), this.logicalToNative.set(n, this.mergeNativeLayerIds(n, c)), c.length > 0;
	}
	async addCompositeLayer(e, t) {
		let n = e.styleId, r = this.resolveInsertIndex(t), i = e.rawConfig, a = [];
		for (let t of e.subLayers.filter((e) => e.type === "background")) {
			let e = `${n}-${t.id}`;
			if (!this.nativeLayerInstances.has(e)) {
				let i = this.createBackgroundLayer(t);
				i.__mapLayerId = n, r = this.addMapLayerAtIndex(i, r), this.nativeLayerInstances.set(e, i);
			}
			a.push(e);
		}
		let o = e.sources.filter((e) => e.config.type === "vector");
		if (o.length > 0 && typeof e.metadata?.styleUrl == "string") {
			let t = e.subLayers.filter((e) => e.type === "raster");
			for (let i of t) {
				let t = v(e, i.source);
				if (!t || t.config.type !== "raster") continue;
				let o = `${n}-${i.id}`;
				if (!this.nativeLayerInstances.has(o)) {
					let e = await this.createLayer(o, i, t.config);
					e && (e.__mapLayerId = n, r = this.addMapLayerAtIndex(e, r), this.nativeLayerInstances.set(o, e), this.compositeSubLayerCache.set(o, {
						spec: i,
						sourceConfig: t.config
					}), this.nativeLayerToSource.set(o, this.getOrCreateNativeSourceId(t.config)));
				}
				a.push(o);
			}
			for (let e of o) {
				if (!this.isStyleBackedVectorSource(i, e.config)) continue;
				let t = this.getOrCreateNativeSourceId(e.config), o = `${n}-${e.config.id}-vector-style`;
				if (!this.nativeLayerInstances.has(o)) {
					let t = await this.createStyleBackedVectorTileLayer(o, i, e.config);
					if (!t) return !1;
					let { layer: a, mapboxLayerIds: s, spriteResources: c } = t;
					a.__mapLayerId = n, r = this.addMapLayerAtIndex(a, r), this.nativeLayerInstances.set(o, a), this.styleBackedLayerCache.set(o, {
						layer: a,
						layerConfig: i,
						sourceConfig: e.config,
						mapboxLayerIds: s,
						spriteResources: c
					});
				}
				a.push(o), this.nativeLayerToSource.set(o, t);
			}
		} else for (let t of e.subLayers) {
			let i = v(e, t.source);
			if (!i) continue;
			let o = this.getOrCreateNativeSourceId(i.config), s = `${n}-${t.id}`;
			if (!this.nativeLayerInstances.has(s)) {
				let e = await this.createLayer(s, t, i.config);
				e && (e.__mapLayerId = n, r = this.addMapLayerAtIndex(e, r), this.nativeLayerInstances.set(s, e), this.compositeSubLayerCache.set(s, {
					spec: t,
					sourceConfig: i.config
				}));
			}
			a.push(s), this.nativeLayerToSource.set(s, o);
		}
		return this.logicalToNative.set(n, this.mergeNativeLayerIds(n, a)), a.length > 0;
	}
	updateLayerStyle(e, t, n) {
		let r = `${e}-${t}`;
		return this.rebuildWithPaint(r, n) || e === t && this.updateStandardLayerStyle(e, n) ? !0 : this.updateStyleBackedSubLayer(e, t, n);
	}
	static layerTypeForKey(e) {
		return e.startsWith("fill-extrusion") ? "fill-extrusion" : e.startsWith("text-") || e.startsWith("icon-") ? "symbol" : e.split("-")[0];
	}
	updateStandardLayerStyle(e, t) {
		let n = !1;
		for (let i of this.logicalToNative.get(e) ?? []) {
			let e = Object.fromEntries(Object.entries(t).filter(([e]) => i.endsWith(`-${r.layerTypeForKey(e)}`)));
			Object.keys(e).length !== 0 && this.rebuildWithPaint(i, e) && (n = !0);
		}
		return n;
	}
	rebuildWithPaint(e, t) {
		let n = this.compositeSubLayerCache.get(e), r = this.nativeLayerInstances.get(e);
		if (!n || !r) return !1;
		let i = {
			...n.spec,
			paint: {
				...n.spec.paint ?? {},
				...t
			}
		};
		if (n.sourceConfig.type === "geojson" && r instanceof O && [
			"fill",
			"line",
			"circle",
			"symbol"
		].includes(i.type)) return this.applyGeoJSONStyle(r, e, n.sourceConfig, i), this.compositeSubLayerCache.set(e, {
			spec: i,
			sourceConfig: n.sourceConfig
		}), !0;
		let a = this.findLayerIndexByInstance(r);
		return this.createLayer(e, i, n.sourceConfig).then((t) => {
			if (!t) return;
			t.__mapLayerId = r.__mapLayerId;
			let o = this.map.getLayers(), s = this.findLayerIndexByInstance(r);
			s >= 0 ? (o.removeAt(s), o.insertAt(s, t)) : a >= 0 ? o.insertAt(Math.min(a, o.getLength()), t) : this.map.addLayer(t), this.nativeLayerInstances.set(e, t), this.compositeSubLayerCache.set(e, {
				spec: i,
				sourceConfig: n.sourceConfig
			});
		}), !0;
	}
	updateStyleBackedSubLayer(e, t, n) {
		for (let [i, a] of this.styleBackedLayerCache) {
			if (!i.startsWith(`${e}-`)) continue;
			let o = (a.layerConfig.layers ?? []).find((e) => e.id === t);
			if (!o) continue;
			for (let [e, t] of Object.entries(n)) r.LAYOUT_KEYS.has(e) ? o.layout = {
				...o.layout ?? {},
				[e]: t
			} : o.paint = {
				...o.paint ?? {},
				[e]: t
			};
			let s = this.buildStyleBackedGlStyle(a.layerConfig, a.sourceConfig);
			return D(a.layer, s, a.mapboxLayerIds, void 0, a.spriteResources?.spriteData, a.spriteResources?.spriteImageUrl), a.layer.changed(), !0;
		}
		return !1;
	}
	mergeNativeLayerIds(e, t) {
		let n = this.logicalToNative.get(e) ?? [];
		return Array.from(new Set([...n, ...t]));
	}
	isStyleBackedVectorSource(e, t) {
		let n = e?.metadata;
		return t.type === "vector" && typeof n?.styleUrl == "string" && e.type === "style" && Array.isArray(e.layers) && e.layers.length > 0;
	}
	async createStyleBackedVectorTileLayer(e, t, n) {
		let r = await this.resolveVectorTileSourceInfo(n);
		if (!r) return null;
		let { urlTemplate: i, minZoom: a, maxZoom: o, tileLoadFunction: s } = r, c = new F({
			source: new I({
				format: new L(),
				...s ? { tileLoadFunction: s } : {},
				attributions: n.attribution,
				...a === void 0 ? {} : { minZoom: a },
				...o === void 0 ? {} : { maxZoom: o },
				...o === void 0 ? { url: i } : { tileUrlFunction: this.createClampedVectorTileUrlFunction(i, o) }
			}),
			declutter: !0
		}), l = this.buildStyleBackedGlStyle(t, n), u = await this.resolveStyleSpriteResources(t?.metadata ?? {}), d = (t.type === "style" ? t.layers ?? [] : []).map((e) => typeof e.id == "string" ? e.id : null).filter((e) => typeof e == "string" && e.length > 0), f = d.length > 0 ? d : n.id;
		return D(c, l, f, void 0, u?.spriteData, u?.spriteImageUrl), c.__layerId = e, {
			layer: c,
			mapboxLayerIds: f,
			spriteResources: u ?? null
		};
	}
	buildStyleBackedGlStyle(e, t) {
		let n = e?.metadata ?? {}, r = e.type === "style" ? e.layers ?? [] : [], i = { type: "vector" };
		typeof t.url == "string" && t.url.length > 0 && (i.url = t.url);
		let a = Array.isArray(t.tiles) ? t.tiles.filter((e) => typeof e == "string" && e.length > 0) : [];
		return a.length > 0 && (i.tiles = a), typeof t.minzoom == "number" && (i.minzoom = t.minzoom), typeof t.attribution == "string" && (i.attribution = t.attribution), {
			version: 8,
			...typeof n.styleSpriteUrl == "string" ? { sprite: n.styleSpriteUrl } : {},
			...typeof n.styleGlyphsUrl == "string" ? { glyphs: n.styleGlyphsUrl } : {},
			sources: { [t.id]: i },
			layers: r.map((e) => ({
				id: e.id,
				type: e.type,
				source: t.id,
				...typeof e["source-layer"] == "string" ? { "source-layer": e["source-layer"] } : {},
				...typeof e.minzoom == "number" ? { minzoom: e.minzoom } : {},
				...typeof e.maxzoom == "number" ? { maxzoom: e.maxzoom } : {},
				...e.filter ? { filter: e.filter } : {},
				...e.layout ? { layout: e.layout } : {},
				...e.paint ? { paint: e.paint } : {}
			}))
		};
	}
	async resolveStyleSpriteResources(e) {
		let t = typeof e.styleSpriteUrl == "string" ? e.styleSpriteUrl : null;
		return t ? (this.spriteResourceCache.has(t) || this.spriteResourceCache.set(t, (async () => {
			try {
				let e = this.buildSpriteAssetUrl(t, ".json"), n = await fetch(e);
				if (!n.ok) return null;
				let r = await n.json();
				return typeof r != "object" || !r || Array.isArray(r) ? null : {
					spriteData: r,
					spriteImageUrl: this.buildSpriteAssetUrl(t, ".png")
				};
			} catch {
				return null;
			}
		})()), this.spriteResourceCache.get(t) ?? null) : null;
	}
	buildSpriteAssetUrl(e, t) {
		try {
			let n = new URL(e);
			return n.pathname.endsWith(t) || (n.pathname = `${n.pathname}${t}`), n.toString();
		} catch {
			return e.endsWith(t) ? e : `${e}${t}`;
		}
	}
	async createLayer(e, t, n) {
		let r = await this.buildLayer(e, t, n), i = (e) => e + 1 - 1e-6;
		return typeof t.minzoom == "number" && r?.setMinZoom(i(t.minzoom)), typeof t.maxzoom == "number" && r?.setMaxZoom(i(t.maxzoom)), r;
	}
	async buildLayer(t, r, i) {
		if (r.type === "raster" && i.type === "raster") {
			let a = Array.isArray(i.url) ? i.url[0] : i.url;
			if (typeof a == "string" && n(a)) return this.createReprojectRasterLayer(t, a, i, r);
			if (e(a)) return this.createArchiveRasterLayer(t, a, i, r);
			if (i.service === "xyz") return this.createXYZLayer(t, i, r);
			if (i.service === "wms") return this.createWMSLayer(t, i, r);
		} else if ([
			"fill",
			"line",
			"circle",
			"symbol"
		].includes(r.type) && i.type === "geojson") return this.createGeoJSONLayer(t, i, r);
		else if ([
			"fill",
			"line",
			"circle",
			"symbol"
		].includes(r.type) && i.type === "vector") return this.createVectorTileLayer(t, i, r);
		else if (r.type === "hillshade" && i.type === "raster-dem" && e(i.url) === "cog") return this.createCogHillshadeLayer(t, i.url, i, r);
		else if (r.type === "hillshade" && i.type === "raster-dem" && i.tiles?.length) return this.createTileHillshadeLayer(t, i, r);
		return null;
	}
	createBackgroundLayer(e) {
		let t = 20037508.342789244, n = [
			[-20037508.342789244, -20037508.342789244],
			[t, -20037508.342789244],
			[t, t],
			[-20037508.342789244, t],
			[-20037508.342789244, -20037508.342789244]
		], r = e.paint ?? {}, i = typeof r["background-color"] == "string" ? r["background-color"] : "#ffffff", a = new xe({ geometry: new Se([n]) });
		return a.setStyle(new Ce({ fill: new we({ color: i }) })), new O({
			source: new k({ features: [a] }),
			opacity: this.getLiteralNumberValue(r["background-opacity"], 1)
		});
	}
	async resolveVectorTileUrl(e) {
		return (await this.resolveVectorTileSourceInfo(e))?.urlTemplate ?? null;
	}
	async resolveVectorTileSourceInfo(t) {
		if (e(t.url) === "pmtiles") {
			let { pmtilesVectorTileInfo: e } = await import("./archive-layers-DXsts-PI.js");
			return e(t.url);
		}
		let n = typeof t.minzoom == "number" ? t.minzoom : void 0, r = typeof t.maxzoom == "number" ? t.maxzoom : void 0, i = Array.isArray(t.tiles) ? t.tiles.filter((e) => typeof e == "string") : [];
		if (i.length > 0) return {
			urlTemplate: i[0],
			...n === void 0 ? {} : { minZoom: n },
			...r === void 0 ? {} : { maxZoom: r }
		};
		let a = t.url;
		if (typeof a != "string" || a.length === 0) return null;
		if (a.includes("{z}") && a.includes("{x}") && a.includes("{y}")) return {
			urlTemplate: a,
			...n === void 0 ? {} : { minZoom: n },
			...r === void 0 ? {} : { maxZoom: r }
		};
		try {
			let e = await fetch(a);
			if (!e.ok) return null;
			let t = await e.json();
			if (Array.isArray(t?.tiles)) {
				let e = t.tiles.find((e) => typeof e == "string");
				if (typeof e == "string") return {
					urlTemplate: e,
					...n === void 0 ? typeof t?.minzoom == "number" ? { minZoom: t.minzoom } : {} : { minZoom: n },
					...r === void 0 ? typeof t?.maxzoom == "number" ? { maxZoom: t.maxzoom } : {} : { maxZoom: r }
				};
			}
		} catch {
			return null;
		}
		return null;
	}
	createClampedVectorTileUrlFunction(e, t) {
		let n = be(e, null);
		return (e, r, i) => {
			if (!e || e.length < 3) return;
			let [a, o, s] = e;
			if (!Number.isInteger(a) || !Number.isInteger(o) || !Number.isInteger(s) || a <= t) return n(e, r, i);
			let c = 2 ** (a - t);
			return n([
				t,
				Math.floor(o / c),
				Math.floor(s / c)
			], r, i);
		};
	}
	createBboxTileUrlFunction(e) {
		let t = R();
		return (n) => {
			if (!n || n.length < 3) return;
			let [, r, i] = n, a = t.getTileCoordExtent(n).join(",");
			return e[Math.abs(r + i) % e.length].replace("{bbox-epsg-3857}", a);
		};
	}
	getLiteralNumberValue(e, t) {
		return typeof e == "number" && Number.isFinite(e) ? e : t;
	}
	bindDynamicRasterOpacity(e, t, n) {
		this.rasterOpacityAuthored.set(t, n), this.applyRasterOpacity(t), !(typeof n != "object" || !n) && this.map.getView().on("change:resolution", () => this.applyRasterOpacity(t));
	}
	applyRasterOpacity(e) {
		let t = this.nativeLayerInstances.get(e), n = this.rasterOpacityAuthored.get(e);
		if (!t || n === void 0) return;
		let r = this.rasterOpacityFactor.get(e) ?? 1, i = this.map.getView().getZoom() ?? 0, o = typeof n == "number" ? n : a(n, { properties: {} }, i, 1);
		t.setOpacity(o * r);
	}
	createVectorTileLayer(e, t, n) {
		return this.resolveVectorTileSourceInfo(t).then((r) => {
			if (!r) return null;
			let { urlTemplate: i, minZoom: a, maxZoom: o, tileLoadFunction: s } = r, c = new F({
				source: new I({
					format: new L(),
					...s ? { tileLoadFunction: s } : {},
					attributions: t.attribution,
					...a === void 0 ? {} : { minZoom: a },
					...o === void 0 ? {} : { maxZoom: o },
					...o === void 0 ? { url: i } : { tileUrlFunction: this.createClampedVectorTileUrlFunction(i, o) }
				}),
				minZoom: n.minzoom,
				maxZoom: n.maxzoom
			}), l = e, u = n.id ?? e;
			return D(c, {
				version: 8,
				sources: { [l]: {
					type: "vector",
					tiles: [i]
				} },
				layers: [{
					...n,
					id: u,
					source: l
				}]
			}, [u]), c.__layerId = e, c;
		});
	}
	async createArchiveRasterLayer(t, n, r, i) {
		let { createCogLayer: a, createPmtilesRasterLayer: o } = await import("./archive-layers-DXsts-PI.js"), s = {
			crs: r.crs,
			attribution: r.attribution,
			minZoom: i.minzoom,
			maxZoom: i.maxzoom,
			opacity: this.getLiteralNumberValue(i.paint?.["raster-opacity"], 1)
		}, c = e(n) === "cog" ? await a(n, s) : o(n, s);
		return this.bindDynamicRasterOpacity(c, t, i.paint?.["raster-opacity"]), c.__layerId = t, c;
	}
	async createReprojectRasterLayer(e, t, n, r) {
		let { createReprojectLayer: i } = await import("./reproject-layer-BuXpK_7H.js"), a = await i(t, {
			attribution: n.attribution,
			bounds: n.bounds,
			minZoom: r.minzoom,
			maxZoom: r.maxzoom,
			opacity: this.getLiteralNumberValue(r.paint?.["raster-opacity"], 1)
		});
		return this.bindDynamicRasterOpacity(a, e, r.paint?.["raster-opacity"]), a.__layerId = e, a;
	}
	async createCogHillshadeLayer(e, n, r, i) {
		let { createCogHillshadeLayer: a } = await import("./hillshade-DVyMKIt7.js"), o = i.paint ?? {}, s = await a(t(n), {
			attribution: r.attribution,
			minZoom: i.minzoom,
			maxZoom: i.maxzoom,
			...this.hillshadePaint(o)
		});
		return s.__layerId = e, s;
	}
	hillshadePaint(e) {
		let t = (e) => typeof e == "string" ? e : void 0;
		return {
			exaggeration: this.getLiteralNumberValue(e["hillshade-exaggeration"], .5),
			illuminationDirection: this.getLiteralNumberValue(e["hillshade-illumination-direction"], 335),
			illuminationAnchor: e["hillshade-illumination-anchor"] === "map" ? "map" : "viewport",
			shadowColor: t(e["hillshade-shadow-color"]),
			highlightColor: t(e["hillshade-highlight-color"]),
			accentColor: t(e["hillshade-accent-color"])
		};
	}
	async createTileHillshadeLayer(e, t, n) {
		let { createTileHillshadeLayer: r } = await import("./hillshade-DVyMKIt7.js"), i = n.paint ?? {}, a = r(t.tiles, {
			attribution: t.attribution,
			encoding: t.encoding,
			tileSize: t.tileSize,
			sourceMaxZoom: t.maxzoom,
			minZoom: n.minzoom,
			maxZoom: n.maxzoom,
			...this.hillshadePaint(i)
		});
		return a.__layerId = e, a;
	}
	createXYZLayer(e, t, n) {
		let r = Array.isArray(t.url) ? t.url : [t.url], i = new A({
			source: r.some((e) => e.includes("{bbox-epsg-3857}")) ? new j({
				tileUrlFunction: this.createBboxTileUrlFunction(r),
				tileSize: t.tileSize,
				attributions: t.attribution,
				minZoom: t.minzoom,
				maxZoom: t.maxzoom
			}) : new j({
				urls: r,
				tileSize: t.tileSize,
				attributions: t.attribution,
				minZoom: t.minzoom,
				maxZoom: t.maxzoom
			}),
			minZoom: n.minzoom,
			maxZoom: n.maxzoom,
			opacity: this.getLiteralNumberValue(n.paint?.["raster-opacity"], 1)
		});
		return this.bindDynamicRasterOpacity(i, e, n.paint?.["raster-opacity"]), i.__layerId = e, i;
	}
	createWMSLayer(e, t, n) {
		let r = Array.isArray(t.url) ? t.url[0] : t.url;
		if (r.includes("{bbox-epsg-3857}")) return this.createXYZLayer(e, t, n);
		let { baseUrl: i, params: a } = this.parseUrlParams(r), o = new Set(Object.keys(a).map((e) => e.toLowerCase()));
		o.has("format") || (a.FORMAT = t.format || "image/png"), o.has("transparent") || (a.TRANSPARENT = t.transparent === !1 ? "false" : "true"), t.layers && !o.has("layers") && (a.LAYERS = t.layers), t.styles && !o.has("styles") && (a.STYLES = t.styles), t.version && !o.has("version") && (a.VERSION = t.version);
		let s;
		if (t.tileSize) {
			let e = R({
				tileSize: t.tileSize,
				minZoom: t.minzoom,
				maxZoom: t.maxzoom
			});
			s = new A({
				source: new ye({
					url: i,
					params: a,
					attributions: t.attribution,
					tileGrid: e
				}),
				minZoom: n.minzoom,
				maxZoom: n.maxzoom,
				opacity: this.getLiteralNumberValue(n.paint?.["raster-opacity"], 1)
			});
		} else s = new ve({
			source: new _e({
				url: i,
				params: a,
				attributions: t.attribution,
				ratio: 1
			}),
			minZoom: n.minzoom,
			maxZoom: n.maxzoom,
			opacity: this.getLiteralNumberValue(n.paint?.["raster-opacity"], 1)
		});
		return this.bindDynamicRasterOpacity(s, e, n.paint?.["raster-opacity"]), s.__layerId = e, s;
	}
	parseUrlParams(e) {
		let t = e.indexOf("?");
		if (t === -1) return {
			baseUrl: e,
			params: {}
		};
		let n = e.substring(0, t), r = e.substring(t + 1), i = {};
		for (let e of r.split("&")) {
			let t = e.indexOf("=");
			if (t !== -1) {
				let n = e.substring(0, t);
				i[n] = decodeURIComponent(e.substring(t + 1));
			} else e && (i[e] = "");
		}
		return {
			baseUrl: n,
			params: i
		};
	}
	createGeoJSONLayer(e, t, n) {
		let r = this.getOrCreateNativeSourceId(t), i = this.geojsonSources.get(r);
		i || (i = new k({
			features: typeof t.data == "string" ? void 0 : new J().readFeatures(t.data, { featureProjection: U(this.map) }),
			url: typeof t.data == "string" ? t.data : void 0,
			format: typeof t.data == "string" ? new J() : void 0,
			attributions: t.attribution
		}), this.geojsonSources.set(r, i));
		let a = new O({
			source: Q(n.filter) ? this.filteredView(r, i, n.filter) : i,
			minZoom: n.minzoom,
			maxZoom: n.maxzoom,
			declutter: n.type === "symbol" || n.type === "circle"
		});
		return this.applyGeoJSONStyle(a, e, t, n), a.__layerId = e, a;
	}
	filteredView(e, t, n) {
		let r = JSON.stringify(n), i = this.geojsonViews.get(e);
		i || (i = /* @__PURE__ */ new Map(), this.geojsonViews.set(e, i));
		let a = i.get(r);
		if (a) return a.source;
		let o = (e) => !!e && Le(n, e.getProperties()), s = new k({ features: t.getFeatures().filter(o) }), c = [], l = () => {
			let e = c;
			c = [], s.addFeatures(e);
		}, u = [
			t.on("addfeature", (e) => {
				o(e.feature) && (c.length === 0 && queueMicrotask(l), c.push(e.feature));
			}),
			t.on("removefeature", (e) => {
				e.feature && s.hasFeature(e.feature) && s.removeFeature(e.feature);
			}),
			t.on("clear", () => {
				c = [], s.clear(!0);
			})
		];
		return i.set(r, {
			source: s,
			keys: u
		}), this.ensureLoaded(t), s;
	}
	ensureLoaded(e) {
		if (!e.getUrl() || e.__webmapxLoadRequested) return;
		e.__webmapxLoadRequested = !0;
		let t = x(U(this.map));
		t && e.loadFeatures([
			-Infinity,
			-Infinity,
			Infinity,
			Infinity
		], 1, t);
	}
	sharedVectorSources() {
		return this.geojsonSources.values();
	}
	featureSourceOf(e, t) {
		let n = this.nativeLayerToSource.get(e);
		return (n ? this.geojsonSources.get(n) : void 0) ?? t?.getSource?.();
	}
	applyGeoJSONStyle(e, t, n, r) {
		let i = t, a = r.id ?? t;
		D(e, {
			version: 8,
			sources: { [i]: {
				type: "geojson",
				data: n.data ?? {
					type: "FeatureCollection",
					features: []
				}
			} },
			layers: [{
				...r,
				id: a,
				source: i
			}]
		}, [a]);
	}
	moveLayer(e, t) {
		let n = (this.logicalToNative.get(e) ?? []).map((e) => this.nativeLayerInstances.get(e)).filter((e) => !!e);
		if (n.length === 0) return;
		let r = this.map.getLayers(), i = t ? this.resolveInsertIndex({ beforeLayerId: t }) : void 0;
		i === void 0 && (i = r.getLength());
		for (let e of n) {
			let t = this.findLayerIndexByInstance(e);
			t !== -1 && (r.removeAt(t), t < i && i--);
		}
		i = Math.max(0, Math.min(i, r.getLength())), n.forEach((e, t) => r.insertAt(i + t, e));
	}
	removeLayer(e) {
		if (this.warpedMapLayers.has(e)) {
			let t = this.warpedMapLayers.get(e);
			this.map.removeLayer(t);
			let n = this.logicalToNative.get(e) || [];
			for (let e of n) this.nativeLayerInstances.delete(e);
			this.warpedMapLayers.delete(e), this.logicalToNative.delete(e);
			return;
		}
		let t = this.logicalToNative.get(e) || [], n = /* @__PURE__ */ new Set();
		for (let e of t) {
			let t = this.nativeLayerToSource.get(e);
			t && n.add(t);
			let r = this.nativeLayerInstances.get(e);
			r && (this.map.removeLayer(r), this.nativeLayerInstances.delete(e)), this.nativeLayerToSource.delete(e), this.compositeSubLayerCache.delete(e);
		}
		this.logicalToNative.delete(e);
		for (let e of n) {
			let t = !1;
			for (let n of this.nativeLayerToSource.values()) if (n === e) {
				t = !0;
				break;
			}
			if (!t) {
				this.geojsonSources.delete(e);
				for (let t of this.geojsonViews.get(e)?.values() ?? []) me(t.keys);
				this.geojsonViews.delete(e);
				for (let [t, n] of this.logicalSourceToNative.entries()) if (n === e) {
					this.logicalSourceToNative.delete(t);
					break;
				}
			}
		}
	}
	getVisibleLayers() {
		return Array.from(this.logicalToNative.keys());
	}
	isLayerVisible(e) {
		return this.logicalToNative.has(e);
	}
	setLayerVisibility(e, t) {
		let n = this.logicalToNative.get(e) ?? [];
		for (let e of n) this.nativeLayerInstances.get(e)?.setVisible(t);
	}
	setLayerOpacity(e, t) {
		let n = this.logicalToNative.get(e) ?? [];
		for (let e of n) {
			if (this.rasterOpacityAuthored.has(e)) {
				this.rasterOpacityFactor.set(e, t), this.applyRasterOpacity(e);
				continue;
			}
			this.nativeLayerInstances.get(e)?.setOpacity(t);
		}
	}
	hasSourceData(e) {
		let t = this.logicalSourceToNative.get(e);
		return t ? this.geojsonSources.has(t) : !1;
	}
	getSourceData(e) {
		let t = this.logicalSourceToNative.get(e);
		if (!t) return null;
		let n = new J();
		for (let [e, r] of this.nativeLayerToSource.entries()) {
			if (r !== t) continue;
			let i = this.nativeLayerInstances.get(e), a = this.featureSourceOf(e, i);
			if (!a || typeof a.getFeatures != "function") continue;
			let o = a.getFeatures().map((e) => JSON.parse(n.writeFeature(e, {
				dataProjection: "EPSG:4326",
				featureProjection: U(this.map)
			})));
			if (o.length === 0 && typeof a.getUrl == "function") {
				let e = a.getUrl();
				if (typeof e == "string") return e;
			}
			return {
				type: "FeatureCollection",
				features: o
			};
		}
		return null;
	}
	getLayerSourceLayers(e) {
		let t = this.logicalToNative.get(e) ?? [], n = /* @__PURE__ */ new Set();
		for (let e of t) {
			let t = this.compositeSubLayerCache.get(e)?.spec?.["source-layer"];
			typeof t == "string" && t && n.add(t);
		}
		return [...n];
	}
	drawsTileFeature(e, t) {
		let n = this.compositeSubLayerCache.get(e)?.spec, r = n ? [n] : this.styleBackedLayerCache.get(e)?.layerConfig.layers;
		if (!r?.length) return !0;
		let { geometry: a, layer: o, ...s } = t.getProperties?.() ?? {}, c = {
			type: "Feature",
			id: t.getId?.(),
			geometry: { type: t.getType?.() ?? t.getGeometry?.()?.getType?.() },
			properties: s
		}, l = this.store.getState().zoomLevel ?? 0;
		return r.some((e) => (!e["source-layer"] || !o || e["source-layer"] === o) && i(e.filter, c, l));
	}
	async queryLayerFeatures(e, t) {
		let n = this.logicalToNative.get(e) ?? [];
		if (n.length === 0) return {
			type: "FeatureCollection",
			features: []
		};
		let r = new J(), i = [], a = [], o = /* @__PURE__ */ new Set();
		for (let e of n) {
			let n = this.nativeLayerInstances.get(e);
			if (!n) continue;
			let s = this.featureSourceOf(e, n);
			if (!s) continue;
			if (typeof s.getFeatures == "function" && !(s instanceof I)) {
				let t = this.nativeLayerToSource.get(e) ?? `layer:${e}`;
				if (o.has(t)) continue;
				o.add(t);
				let n = s.getFeatures();
				for (let e of n) try {
					let t = JSON.parse(r.writeFeature(e, {
						dataProjection: "EPSG:4326",
						featureProjection: U(this.map)
					}));
					i.push(t);
				} catch {}
				continue;
			}
			if (!(s instanceof I)) continue;
			let c = this.map.getView(), l = this.map.getSize() ?? [0, 0], u = c.getProjection().getCode(), d = s.getProjection?.()?.getCode() ?? "EPSG:3857", f = c.calculateExtent(l), p = d === u, m = p ? f : C(f, u, d), h = p ? f : We, g;
			try {
				g = n.getFeaturesInExtent?.(h) ?? [];
			} catch {
				g = [];
			}
			p || (g = g.filter((e) => {
				let t = e.getExtent?.() ?? e.getGeometry?.()?.getExtent?.();
				return t ? he(t, m) : !0;
			}));
			for (let n of g) {
				if (t?.sourceLayer) {
					let e = n.get?.("layer") ?? n.sourceLayer;
					if (e && e !== t.sourceLayer) continue;
				}
				if (this.drawsTileFeature(e, n)) try {
					let e = typeof n.getFlatCoordinates == "function" ? ge(n) : n, t = JSON.parse(r.writeFeature(e, {
						dataProjection: "EPSG:4326",
						featureProjection: d
					}));
					a.push({
						feature: t,
						sourceLayer: n.get?.("layer") ?? n.sourceLayer,
						id: n.getId?.()
					});
				} catch {}
			}
		}
		return a.length && i.push(...ne(a).features), {
			type: "FeatureCollection",
			features: i
		};
	}
	setSourceData(e, t) {
		let n = this.logicalSourceToNative.get(e);
		if (!n) return !1;
		let r = !1, i = /* @__PURE__ */ new Set();
		for (let [e, a] of this.nativeLayerToSource.entries()) {
			if (a !== n) continue;
			let o = this.nativeLayerInstances.get(e), s = this.featureSourceOf(e, o);
			!s || typeof s.clear != "function" || i.has(s) || (i.add(s), s.clear(), s.addFeatures(new J().readFeatures(t, {
				dataProjection: "EPSG:4326",
				featureProjection: U(this.map)
			})), r = !0);
		}
		return r;
	}
	registerInlineLayer(e, t, n) {
		let r = `${e}-inline`;
		this.nativeLayerInstances.set(r, t), this.logicalToNative.set(e, [r]);
	}
	unregisterInlineLayer(e) {
		let t = this.logicalToNative.get(e) ?? [];
		for (let e of t) this.nativeLayerInstances.delete(e);
		this.logicalToNative.delete(e);
	}
	getVisibleWMSLayers() {
		return [];
	}
}, qe = class {
	constructor(e, t, n) {
		this.map = e, this.layerService = t, this.store = n;
	}
	async queryFeatures(e, t = {}) {
		let { pixel: n } = e, r = t.tolerancePx ?? 5, a = [], s = t.layerIds?.length ? new Set(t.layerIds) : null, c = this.store.getState().mapLayers ?? {};
		this.map.forEachFeatureAtPixel(n, (e, t) => {
			let n = t?.__layerId, r = this.resolveRegisteredLayerId(t, n, c);
			if (!r || s && !s.has(r)) return;
			let o = this.resolveLayerTitle(r, c), l = e.getProperties();
			delete l.geometry;
			let u, d, f = -1, p = e.get?.("layer");
			if (p) {
				let t = c[r], n = Array.isArray(t?.sublayers) ? t.sublayers : [], a = this.store.getState().zoomLevel ?? 0, o = e.getGeometry?.()?.getType?.(), s = o?.includes("Polygon") ? new Set(["fill", "fill-extrusion"]) : o?.includes("LineString") ? new Set(["line"]) : o?.includes("Point") ? new Set(["circle", "symbol"]) : null, m = s ? [!0, !1] : [!1];
				outer: for (let e of m) for (let t = n.length - 1; t >= 0; t--) {
					let r = n[t];
					if (r?.["source-layer"] !== p && r?.sourceLayer !== p || e && s && !s.has(r?.type) || r?.layout?.visibility === "none") continue;
					let c = typeof r?.minzoom == "number" ? r.minzoom : 0, m = typeof r?.maxzoom == "number" ? r.maxzoom + 1 : 24;
					if (!(a < c || a >= m) && !(r?.filter && !i(r.filter, {
						type: "Feature",
						geometry: { type: o },
						properties: l
					}, a))) {
						u = String(r.id ?? "").replace(/^style:/, ""), d = r.type, f = t;
						break outer;
					}
				}
			}
			a.push({
				layerId: r,
				...o ? { layerTitle: o } : {},
				properties: l,
				source: "vector",
				...u ? {
					subLayerId: u,
					subLayerType: d
				} : {},
				_subLayerIndex: f
			});
		}, { hitTolerance: r }), a.sort((e, t) => (t._subLayerIndex ?? -1) - (e._subLayerIndex ?? -1));
		let l = /* @__PURE__ */ new Set(), u = [];
		for (let e of a) {
			let t = `${e.layerId}|${e.subLayerId ?? ""}`;
			l.has(t) || (l.add(t), u.push(e));
		}
		if (a.length = 0, a.push(...u.map((e) => {
			let t = { ...e };
			return delete t._subLayerIndex, t;
		})), t.includeWMS) {
			let e = this.map.getView(), t = this.map.getSize() ?? [0, 0], r = e.calculateExtent(t), i = G(this.map, [r[0], r[1]]), c = G(this.map, [r[2], r[3]]), l = {
				west: i[0],
				south: i[1],
				east: c[0],
				north: c[1]
			}, u = this.layerService.getVisibleWMSLayers(), d = await Promise.all(u.filter((e) => !s || s.has(e.layerId)).map((e) => o({
				sourceConfig: e.sourceConfig,
				layerId: e.layerId,
				layerTitle: e.layerTitle,
				bounds: l,
				containerWidth: t[0],
				containerHeight: t[1],
				pixelX: n[0],
				pixelY: n[1]
			})));
			for (let e of d) a.push(...e);
		}
		return a;
	}
	resolveRegisteredLayerId(e, t, n) {
		let r = typeof e.__mapLayerId == "string" ? e.__mapLayerId : t ?? null;
		return r && n[r] ? r : null;
	}
	resolveLayerTitle(e, t) {
		let n = t[e];
		return typeof n?.label == "string" && n.label.length > 0 ? n.label : null;
	}
}, Je = class {
	constructor(e) {
		this.map = e, this.markers = /* @__PURE__ */ new Map();
	}
	add(e, t, n = {}) {
		this.remove(e);
		let r = n.color ?? "#e63946", i = n.draggable ?? !1, a = document.createElement("div");
		a.style.cssText = "cursor:pointer;user-select:none;", a.innerHTML = g(r, n.glyph);
		let o = new Te({
			element: a,
			positioning: "bottom-center",
			stopEvent: !1,
			position: W(this.map, [t[0], t[1]])
		});
		this.map.addOverlay(o);
		let s = {
			overlay: o,
			element: a,
			draggable: i
		};
		i && (s.dragCleanup = this.attachDrag(a, o, n)), this.markers.set(e, s);
	}
	move(e, t) {
		let n = this.markers.get(e);
		n && n.overlay.setPosition(W(this.map, [t[0], t[1]]));
	}
	remove(e) {
		let t = this.markers.get(e);
		t && (t.dragCleanup?.(), this.map.removeOverlay(t.overlay), this.markers.delete(e));
	}
	attachDrag(e, t, n) {
		let r = !1, i = (t) => {
			t.preventDefault(), r = !0, e.setPointerCapture(t.pointerId);
		}, a = (e) => {
			if (!r) return;
			let i = this.map.getTargetElement().getBoundingClientRect(), a = [e.clientX - i.left, e.clientY - i.top], o = this.map.getCoordinateFromPixel(a);
			if (o && (t.setPosition(o), n.onDrag)) {
				let e = G(this.map, o);
				n.onDrag([e[0], e[1]]);
			}
		}, o = () => {
			if (r && (r = !1, n.onDragEnd)) {
				let e = t.getPosition();
				if (e) {
					let t = G(this.map, e);
					n.onDragEnd([t[0], t[1]]);
				}
			}
		};
		return e.addEventListener("pointerdown", i), e.addEventListener("pointermove", a), e.addEventListener("pointerup", o), () => {
			e.removeEventListener("pointerdown", i), e.removeEventListener("pointermove", a), e.removeEventListener("pointerup", o);
		};
	}
}, Ye = new Set([
	"raster",
	"geojson",
	"vector",
	"raster-dem"
]), Xe = new Set([
	"pmtiles",
	"cog",
	"portolan",
	"reproject"
]), Ze = class extends m {
	constructor() {
		super(), this.engineId = "openlayers", this.engineVersion = oe, this.markerService = null, this.layerService = null, this.core = new Ne(this.store, this.events), this.toolService = new Pe(), this.logicalLayerExecutor = new _(), this.queryExecutor = new ee(this.store), this.queryService = this.queryExecutor, this.mapFactory = new Ie(), this.core.onMapReady?.((e) => {
			let t = new Ke(e, this.store);
			this.layerService = t, this.core.setLayerOrderRegistry(t), this.logicalLayerExecutor.bind(t), this.queryExecutor.bind(new qe(e, t, this.store)), this.markerService = new Je(e);
		});
	}
	setTouchCaptureEnabled(e) {
		this.core.setTouchCaptureEnabled(e);
	}
	engineSetProjection(e) {
		return this.core.setProjection(e);
	}
	getProjection() {
		return this.core.getProjection();
	}
	engineSetSourceTiles(e, t) {
		return this.layerService?.setSourceTiles(e, t) ?? !1;
	}
	engineSetSourceParams(e, t) {
		return this.layerService?.setSourceParams(e, t) ?? !1;
	}
	getSourceTiles(e) {
		return this.layerService?.getSourceTiles(e) ?? null;
	}
	getCore() {
		return this.core;
	}
	getLogicalLayerExecutor() {
		return this.logicalLayerExecutor;
	}
	getMarkerService() {
		return this.markerService;
	}
	engineSetBackgroundColor(e) {
		return this.core.onMapReady?.((t) => {
			let n = t?.getTargetElement?.();
			n && (n.style.backgroundColor = e ?? "");
		}), !0;
	}
	getViewProjections() {
		return l.map((e) => e.id);
	}
	drawableSourceTypes() {
		return Ye;
	}
	tileProtocols() {
		return Xe;
	}
};
//#endregion
export { Ze as OpenLayersAdapter };
