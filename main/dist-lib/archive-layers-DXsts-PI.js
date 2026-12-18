import { n as e } from "./esm-Xli-wfMe.js";
import { i as t, o as n, r, t as i } from "./archive-urls-Dm-7xpEF.js";
import { n as a } from "./cog-crs-WLDCnauD.js";
import { i as o, r as s } from "./cog-file-CufU2vJB.js";
import { n as c } from "./esm-DTXnX1Aq.js";
import { t as l } from "./ol-grid-bpyTK5Kd.js";
import u from "ol/layer/Tile";
import { createXYZ as d } from "ol/tilegrid";
import f from "ol/source/DataTile.js";
import p from "ol/TileState.js";
import { MVT as m } from "ol/format.js";
import h from "ol/source/VectorTile.js";
import { createXYZ as g, extentFromProjection as _ } from "ol/tilegrid.js";
import v from "ol/layer/WebGLTile";
import y from "ol/source/GeoTIFF";
import b from "ol/TileState";
import x from "ol/source/DataTile";
import S from "ol/tilegrid/TileGrid";
//#region node_modules/ol-pmtiles/dist/esm/index.js
var C = Object.defineProperty, w = Object.getOwnPropertySymbols, T = Object.prototype.hasOwnProperty, E = Object.prototype.propertyIsEnumerable, D = (e, t, n) => t in e ? C(e, t, {
	enumerable: !0,
	configurable: !0,
	writable: !0,
	value: n
}) : e[t] = n, O = (e, t) => {
	for (var n in t ||= {}) T.call(t, n) && D(e, n, t[n]);
	if (w) for (var n of w(t)) E.call(t, n) && D(e, n, t[n]);
	return e;
}, k = (e, t) => C(e, "name", {
	value: t,
	configurable: !0
}), A = (e, t, n) => new Promise((r, i) => {
	var a = (e) => {
		try {
			s(n.next(e));
		} catch (e) {
			i(e);
		}
	}, o = (e) => {
		try {
			s(n.throw(e));
		} catch (e) {
			i(e);
		}
	}, s = (e) => e.done ? r(e.value) : Promise.resolve(e.value).then(a, o);
	s((n = n.apply(e, t)).next());
}), j = class extends f {
	constructor(e) {
		super(O(O({}, e), { state: "loading" })), this.loadImage = /* @__PURE__ */ k((e) => new Promise((t, n) => {
			let r = new Image();
			r.addEventListener("load", () => t(r)), r.addEventListener("error", () => n(/* @__PURE__ */ Error("load failed"))), r.src = e;
		}), "loadImage");
		let t = new c(e.url);
		t.getHeader().then((n) => {
			let r = e.projection === void 0 ? "EPSG:3857" : e.projection;
			this.tileGrid = e.tileGrid || g({
				extent: _(r),
				maxResolution: e.maxResolution,
				minZoom: n.minZoom,
				maxZoom: n.maxZoom,
				tileSize: e.tileSize
			}), this.setLoader((e, n, r) => A(this, null, function* () {
				let i = yield t.getZxy(e, n, r);
				if (!i) return new Uint8Array();
				let a = URL.createObjectURL(new Blob([i.data])), o = yield this.loadImage(a);
				return URL.revokeObjectURL(a), o;
			})), this.setState("ready");
		});
	}
};
k(j, "PMTilesRasterSource");
var M = j;
k(class extends h {
	constructor(e) {
		super(O(O({}, e), {
			state: "loading",
			url: "pmtiles://{z}/{x}/{y}",
			format: e.format || new m()
		})), this.tileLoadFunction = /* @__PURE__ */ k((e, t) => {
			let n = e, r = /* @__PURE__ */ new RegExp(/pmtiles:\/\/(\d+)\/(\d+)\/(\d+)/), i = t.match(r);
			if (!(i && i.length >= 4)) throw Error("Could not parse tile URL");
			let a = +i[1], o = +i[2], s = +i[3];
			n.setLoader((e, t, r) => {
				this.pmtiles_.getZxy(a, o, s).then((t) => {
					if (t) {
						let i = n.getFormat();
						n.setFeatures(i.readFeatures(t.data, {
							extent: e,
							featureProjection: r
						})), n.setState(p.LOADED);
					} else n.setFeatures([]), n.setState(p.EMPTY);
				}).catch((e) => {
					n.setFeatures([]), n.setState(p.ERROR);
				});
			});
		}, "tileLoadFunction"), this.pmtiles_ = new c(e.url), this.pmtiles_.getHeader().then((t) => {
			let n = e.projection || "EPSG:3857", r = e.extent || _(n);
			this.tileGrid = e.tileGrid || g({
				extent: r,
				maxResolution: e.maxResolution,
				maxZoom: e.maxZoom === void 0 ? t.maxZoom : e.maxZoom,
				minZoom: t.minZoom,
				tileSize: e.tileSize || 512
			}), this.setTileLoadFunction(this.tileLoadFunction), this.setState("ready");
		});
	}
}, "PMTilesVectorSource");
//#endregion
//#region src/map/openlayers-services/archive-layers.ts
var N = /* @__PURE__ */ new Map();
function P(e) {
	let t = i(e), n = N.get(t);
	return n || (n = new c(t), N.set(t, n)), n;
}
async function F(e) {
	let t = P(e), n = await t.getHeader();
	return {
		urlTemplate: "pmtiles://{z}/{x}/{y}",
		minZoom: n.minZoom,
		maxZoom: n.maxZoom,
		tileLoadFunction: (e, n) => {
			let r = e, [i, a, o] = (/pmtiles:\/\/(\d+)\/(\d+)\/(\d+)/.exec(n) ?? []).slice(1).map(Number);
			r.setLoader((e, n, s) => {
				t.getZxy(i, a, o).then((t) => {
					if (!t) {
						r.setFeatures([]), r.setState(b.EMPTY);
						return;
					}
					r.setFeatures(r.getFormat().readFeatures(t.data, {
						extent: e,
						featureProjection: s
					})), r.setState(b.LOADED);
				}).catch(() => {
					r.setFeatures([]), r.setState(b.ERROR);
				});
			});
		}
	};
}
function I(e, t) {
	return new u({
		source: new M({
			url: i(e),
			attributions: t.attribution,
			tileSize: 256
		}),
		minZoom: t.minZoom,
		maxZoom: t.maxZoom,
		opacity: t.opacity
	});
}
function L(t) {
	let n = e({
		colorScheme: t.scheme,
		min: t.min,
		max: t.max,
		isContinuous: t.continuous,
		isReverse: t.reverse
	}), r = ["band", 1];
	if (t.continuous) {
		let e = [];
		for (let r = 0; r <= 16; r++) {
			let i = t.min + (t.max - t.min) * (r / 16);
			e.push(i, [...n(i), 1]);
		}
		return [
			"interpolate",
			["linear"],
			r,
			...e
		];
	}
	let i = n.domain(), a = ["case"];
	for (let e of i) a.push([
		"<",
		r,
		e
	], [...n(e - 2 ** -52 * Math.abs(e || 1)), 1]);
	return a.push([...n(t.max), 1]), a;
}
async function R(e, o) {
	let c = t(e);
	if (c) return z(i(e), c, o);
	let u = n(e);
	if (u) return B(i(e), u, o);
	let d = r(e);
	o.crs && !a(o.crs) && l(o.crs);
	let f = !d && (await s(i(e))).levels[0].image.getBitsPerSample() === 8, p = new y({
		sources: [{
			url: i(e),
			...f ? {
				min: 0,
				max: 255
			} : {}
		}],
		normalize: !d,
		convertToRGB: d ? !1 : "auto"
	});
	return o.attribution && p.setAttributions(o.attribution), new v({
		source: p,
		minZoom: o.minZoom,
		maxZoom: o.maxZoom,
		opacity: o.opacity,
		...d ? { style: { color: [
			"case",
			[
				"==",
				["band", 2],
				0
			],
			[
				0,
				0,
				0,
				0
			],
			L(d)
		] } } : {}
	});
}
async function z(e, t, n) {
	let r = await s(e), i = r.crs && !a(r.crs) ? r.crs : "EPSG:3857";
	l(i);
	let c = [...r.levels].reverse();
	return new v({
		source: new x({
			projection: i,
			attributions: n.attribution,
			interpolate: !1,
			wrapX: !1,
			tileGrid: new S({
				extent: r.bbox,
				origin: [r.bbox[0], r.bbox[3]],
				resolutions: c.map((e) => e.resolution[0]),
				tileSizes: c.map((e) => [256, 256 * (e.resolution[0] ? e.resolution[1] / e.resolution[0] : 1)])
			}),
			tileSize: [256, 256],
			loader: async (e, n, i) => {
				let a = n * 256, s = i * 256, l = await o(r, c[e], [
					a,
					s,
					a + 256,
					s + 256
				], 256, t);
				return new Uint8Array(l?.buffer ?? /* @__PURE__ */ new ArrayBuffer(256 * 256 * 4));
			}
		}),
		minZoom: n.minZoom,
		maxZoom: n.maxZoom,
		opacity: n.opacity
	});
}
async function B(e, t, n) {
	let { mosaicTile: r, mosaicZooms: i, openMosaic: a } = await import("./mosaic-CuuFa-Bg.js"), o = await a(e, t), { maxzoom: s } = await i(o);
	return new v({
		source: new x({
			projection: "EPSG:3857",
			attributions: n.attribution,
			wrapX: !1,
			tileGrid: d({
				maxZoom: s,
				tileSize: 256
			}),
			tileSize: [256, 256],
			loader: async (e, t, n) => new Uint8Array((await r(o, e, t, n))?.buffer ?? /* @__PURE__ */ new ArrayBuffer(256 * 256 * 4))
		}),
		minZoom: n.minZoom,
		maxZoom: n.maxZoom,
		opacity: n.opacity
	});
}
//#endregion
export { R as createCogLayer, I as createPmtilesRasterLayer, F as pmtilesVectorTileInfo };
