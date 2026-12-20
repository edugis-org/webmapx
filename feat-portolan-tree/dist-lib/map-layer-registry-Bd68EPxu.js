import { i as e, n as t, o as n, t as r } from "./archive-urls-Dm-7xpEF.js";
//#region src/map/map-layer-registry.ts
function i(i, a) {
	let o = a?.metadata && typeof a.metadata == "object" ? { ...a.metadata } : {}, s = typeof o.mapLayerId == "string" ? o.mapLayerId : typeof a?.id == "string" ? a.id : null;
	if (!s) return;
	if (delete o.mapLayerId, (typeof o.label != "string" || o.label.length === 0) && (typeof a?.title == "string" && a.title.length > 0 ? o.label = a.title : o.label = s), typeof a?.source == "string" && typeof o.sourceId != "string" && (o.sourceId = a.source), typeof a?.type == "string" && typeof o.layerType != "string" && (o.layerType = a.type), typeof a?.["source-layer"] == "string" && typeof o.sourceLayer != "string" && (o.sourceLayer = a["source-layer"]), a?.paint && typeof a.paint == "object" && !o.paint && (o.paint = a.paint), a?.layout && typeof a.layout == "object" && !o.layout && (o.layout = a.layout), typeof a?.minzoom == "number" && typeof o.minzoom != "number" && (o.minzoom = a.minzoom), typeof a?.maxzoom == "number" && typeof o.maxzoom != "number" && (o.maxzoom = a.maxzoom), a?.sources && typeof a.sources == "object") for (let [e, t] of Object.entries(a.sources)) {
		let n = t;
		if (n?.type === "geojson" && n?.data && typeof n.data == "object") {
			o.sourceData ||= n.data, typeof o.sourceId != "string" && (o.sourceId = `${s}:${e}`);
			break;
		}
	}
	if (!o.cogUrl && a?.sources && typeof a.sources == "object") for (let i of Object.values(a.sources)) {
		let a = i?.url, s = Array.isArray(a) ? a[0] : a;
		if (t(s) !== "cog") continue;
		let c = n(s);
		if (o.cogUrl && !c) continue;
		o.cogUrl = r(s), c && (o.cogMosaic = c);
		let l = e(s);
		l && !o.colormap && (o.colormap = l);
	}
	if (typeof o.attribution != "string" && a?.sources && typeof a.sources == "object") for (let e of Object.values(a.sources)) {
		let t = e;
		if (typeof t?.attribution == "string" && t.attribution) {
			o.attribution = t.attribution;
			break;
		}
	}
	if (a?.type === "style" && Array.isArray(a.layers) && a.layers.length > 0) {
		let e = a.layers.find((e) => e?.type && e.type !== "background") ?? a.layers[0];
		e?.type && (o.layerType = e.type), e?.paint && typeof e.paint == "object" && !o.paint && (o.paint = e.paint), o.sublayers ||= a.layers;
	}
	let c = i.getState().mapLayers ?? {}, l = c[s] ?? {}, u = s in c;
	i.dispatch({ mapLayers: {
		...c,
		[s]: {
			...l,
			...o,
			hideFromLegend: u ? l.hideFromLegend : o.hideFromLegend,
			label: typeof l.label == "string" && l.label.length > 0 ? l.label : o.label,
			legendRole: l.legendRole ?? o.legendRole,
			sourceId: l.sourceId ?? o.sourceId,
			layerType: o.layerType ?? l.layerType,
			sourceLayer: o.sourceLayer ?? l.sourceLayer,
			sublayers: o.sublayers ?? l.sublayers,
			sourceData: o.sourceData ?? l.sourceData,
			attribution: o.attribution ?? l.attribution,
			minzoom: o.minzoom ?? l.minzoom,
			maxzoom: o.maxzoom ?? l.maxzoom
		}
	} }, "MAP");
}
function a(e, t, n) {
	let r = e.getState().mapLayers ?? {};
	if (!(t in r)) return;
	let i = Object.keys(r).filter((e) => e !== t), a = i.length;
	if (n) {
		let e = i.indexOf(n);
		e !== -1 && (a = e);
	}
	i.splice(a, 0, t);
	let o = {};
	for (let e of i) o[e] = r[e];
	e.dispatch({ mapLayers: o }, "MAP");
}
function o(e, t) {
	let n = e.getState().mapLayers ?? {};
	if (!(t in n)) return;
	let { [t]: r, ...i } = n;
	e.dispatch({ mapLayers: i }, "MAP");
}
//#endregion
export { a as n, o as r, i as t };
