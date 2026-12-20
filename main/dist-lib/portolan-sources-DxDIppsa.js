import { a as e, n as t } from "./raster-colormap-7R_66S71.js";
import { a as n, s as r } from "./archive-urls-Dm-7xpEF.js";
var i = ["application/vnd.mapbox.style+json", "application/json"], a = "application/vnd.pmtiles", o = "application/vnd.apache.parquet", s = "image/tiff", c = /^(pmtiles|geoparquet|cog|portolan):\/\//, l = (e) => typeof e == "object" && !!e && !Array.isArray(e), u = (e) => typeof e == "string" && e.length > 0 ? e : void 0;
function d(e) {
	return l(e) && e.type === "Collection" && l(e.assets);
}
function f(e) {
	return l(e) && e.type === "Feature" && l(e.assets);
}
function p(e, t) {
	let n = l(e.properties) ? e.properties : {};
	return {
		...Object.fromEntries([
			"license",
			"providers",
			"attribution"
		].flatMap((e) => t?.[e] === void 0 ? [] : [[e, t[e]]])),
		...n,
		...l(e.renders) ? { renders: e.renders } : {},
		type: "Collection",
		id: e.id,
		title: u(n.title) ?? e.id,
		...Array.isArray(e.bbox) ? { extent: { spatial: { bbox: [e.bbox] } } } : {},
		assets: e.assets,
		links: e.links
	};
}
function m(e, t) {
	let n = c.exec(e)?.[0];
	if (n) return `${n}${m(e.slice(n.length), t)}`;
	try {
		return new URL(e, t).toString().replace(/%7B([\w-]+)%7D/gi, "{$1}");
	} catch {
		return e;
	}
}
function h(e, t) {
	let n = u(e);
	if (!n) return;
	let r = m(n, t);
	return /^https?:\/\//i.test(r) ? r : void 0;
}
function g(e) {
	return Array.isArray(e.roles) ? e.roles.filter((e) => typeof e == "string") : [];
}
function _(e) {
	return (u(e.type) ?? "").split(";")[0].trim().toLowerCase();
}
function v(e) {
	return (u(e.type) ?? "").toLowerCase();
}
function y(e, t) {
	let n = l(e.assets) ? e.assets : {}, r = [];
	for (let [e, a] of Object.entries(n)) {
		if (!l(a) || !g(a).includes("style")) continue;
		let n = _(a);
		if (n && !i.includes(n)) continue;
		let o = h(a.href, t);
		o && r.push({
			key: e,
			title: u(a.title) ?? e.replace(/^styles\//, ""),
			href: o,
			isDefault: g(a).includes("default")
		});
	}
	let a = e["portolan:styles"] ?? (l(e.properties) ? e.properties["portolan:styles"] : void 0);
	if (Array.isArray(a)) {
		let e = new Set(r.flatMap((e) => [e.key, e.href]));
		for (let i of a) {
			let a = typeof i == "string" && l(n[i]) ? n[i] : void 0, o = a ? h(a.href, t) : l(i) ? h(i.href, t) : void 0, s = typeof i == "string" ? i : l(i) ? u(i.name) ?? o : void 0;
			!o || !s || e.has(s) || e.has(o) || e.has(`styles/${s}`) || (e.add(s).add(o), r.push({
				key: s,
				title: u(a?.title) ?? s,
				href: o,
				isDefault: !1
			}));
		}
	}
	let o = r.findIndex((e) => e.isDefault);
	return o > 0 && r.unshift(...r.splice(o, 1)), o < 0 && r.length > 0 && (r[0] = {
		...r[0],
		isDefault: !0
	}), r;
}
function b(e) {
	let t = l(e.extent) ? e.extent : void 0, n = t && l(t.spatial) ? t.spatial : void 0, r = Array.isArray(n?.bbox) ? n.bbox[0] : void 0;
	if (!(!Array.isArray(r) || !r.every((e) => typeof e == "number" && Number.isFinite(e)))) {
		if (r.length === 4) return r;
		if (r.length === 6) return [
			r[0],
			r[1],
			r[3],
			r[4]
		];
	}
}
function x(e) {
	let t = u(e.attribution), n = (Array.isArray(e.providers) ? e.providers.filter(l) : []).filter((e) => g(e).some((e) => e === "producer" || e === "licensor")).map((e) => u(e.name)).filter((e) => !!e), r = t ?? (n.length > 0 ? [...new Set(n)].join(" / ") : void 0), i = u(e.license), a = i && i !== "other" && i !== "proprietary" ? i : void 0;
	return r ? a ? `© ${r}, ${a}` : `© ${r}` : a;
}
function S(e, t) {
	return u(e["table:primary_geometry"]) ? !0 : t.some((e) => /^geometry\b/i.test(e.type ?? ""));
}
var C = (e) => g(e).includes("data") && _(e) === s && v(e).includes("geotiff");
function w(e, t) {
	let n = t.filter(([, e]) => C(e)), r = t.find(([, e]) => g(e).includes("data"));
	if (n.length < 2 || n[0] !== r || !l(e.renders)) return;
	let i = Object.values(e.renders).flatMap((e) => l(e) && Array.isArray(e.assets) ? [e.assets[0]] : [])[0];
	return n.find(([e]) => e === i);
}
function T(e, t) {
	let n = Array.isArray(e.links) ? e.links.filter(l).filter((e) => e.rel === "item") : [];
	return n.length > 200 ? [] : n.flatMap((e) => {
		let n = h(e.href, t);
		if (!n) return [];
		let r = decodeURIComponent(new URL(n).pathname.split("/").pop() ?? "").replace(/\.json$/, "");
		return [{
			title: u(e.title) ?? r,
			url: n
		}];
	});
}
function E(n, r, i, a, o) {
	let s = t(n, r, i);
	for (let [e, i] of a) {
		let a = e !== r && C(i) ? h(i.href, o) : void 0;
		if (!a) continue;
		let c = u(i["proj:code"]) ?? u(n["proj:code"]);
		for (let r of t(n, e, i)) s.some((e) => e.key === r.key) || s.push({
			...r,
			isDefault: !1,
			file: {
				href: a,
				...c ? { crs: c } : {}
			}
		});
	}
	let c = u(i["proj:code"]) ?? u(n["proj:code"]), d = u(n["pg:look"]), f = {
		...c ? { crs: c } : {},
		renders: s
	}, p = l(n["pg:renders"]) && Object.values(n["pg:renders"]).some((e) => l(e) && e.default === !0);
	if (d && d !== "values" && !p) return {
		...f,
		renders: s.map((e) => ({
			...e,
			isDefault: !1
		})),
		look: d === "image" ? "image" : "hillshade"
	};
	if (s.length) return {
		...f,
		renders: s.map((e, t) => ({
			...e,
			isDefault: t === 0
		})),
		look: "image"
	};
	let m = Array.isArray(i.bands) ? i.bands.filter(l) : [], g = u(m[0]?.data_type) ?? u(i.data_type);
	if (m.length !== 1 || !g || /^u?int8$/.test(g)) return {
		...f,
		look: "image"
	};
	let _ = l(m[0].statistics) ? m[0].statistics : {}, v = e("gray", _.minimum, _.maximum);
	return v ? {
		...f,
		renders: [{
			key: "values",
			title: "Values",
			isDefault: !0,
			render: {
				...v,
				stored: !0
			}
		}],
		look: "image"
	} : {
		...f,
		look: "hillshade"
	};
}
function D(e, t, n) {
	let r = t.find(([, e]) => g(e).includes("collection-mirror") && _(e) === o), i = r && h(r[1].href, n);
	if (!i) return;
	let a = (e) => !l(e) || _(e) !== s || !g(e).includes("data") ? !1 : (Array.isArray(e.bands) ? e.bands.filter(l) : []).map((e) => e["eo:common_name"] ?? e.name).slice(0, 3).join() === "red,green,blue", c = Object.entries(l(e.item_assets) ? e.item_assets : {}).filter(([, e]) => a(e)), d = (c.find(([, e]) => g(e).includes("visual")) ?? c[0])?.[0] ?? (e["pg:kind"] === "mosaic" ? "data" : void 0);
	if (!d) return;
	let f = t.find(([, e]) => g(e).includes("overview") && _(e) === s)?.[1], p = f && h(f.href, n), m = u(f?.["proj:code"]);
	return {
		list: i,
		asset: d,
		...p && m ? { overview: {
			href: p,
			crs: m
		} } : {}
	};
}
function O(e, t) {
	let n = l(e.assets) ? e.assets : {}, r = Object.entries(n).filter((e) => l(e[1])), i = (e) => r.find(([, t]) => g(t).includes(e)), c = Array.isArray(e["table:columns"]) ? e["table:columns"].filter(l).flatMap((e) => {
		let t = u(e.name);
		return t ? [{
			name: t,
			type: u(e.type),
			description: u(e.description)
		}] : [];
	}) : [], d = i("data")?.[1], f = [
		e["table:row_count"],
		d?.["table:row_count"],
		d?.["pg:featureCount"]
	].find((e) => typeof e == "number"), p, m = r.find(([, e]) => g(e).includes("visual") && _(e) === a), C = m ? h(m[1].href, t) : void 0;
	if (C) {
		let n = Array.isArray(e.links) ? e.links.filter(l) : [], r = n.find((e) => e.rel === "pmtiles" && h(e.href, t) === C) ?? n.find((e) => e.rel === "pmtiles");
		p = {
			href: C,
			layers: Array.isArray(r?.["pmtiles:layers"]) ? r["pmtiles:layers"].filter((e) => typeof e == "string") : []
		};
	}
	let O, k = w(e, r) ?? i("data"), A = k ? h(k[1].href, t) : void 0;
	if (k && A) {
		let t = _(k[1]), n = t === o ? S(e, c) ? "geoparquet" : "parquet" : t === s && v(k[1]).includes("geotiff") ? "cog" : "other", r = typeof k[1]["file:size"] == "number" ? k[1]["file:size"] : void 0;
		O = {
			href: A,
			format: n,
			...r === void 0 ? {} : { size: r }
		};
	}
	let j = p ? void 0 : D(e, r, t), M = "none", N;
	p ? M = "tiles" : O?.format === "geoparquet" ? (f === void 0 ? (O.size ?? Infinity) <= 26214400 : f <= 5e4) ? M = "geoparquet" : N = `too large to draw without map tiles (${f === void 0 ? "size unknown" : `${f} rows`}); the collection has no PMTiles "visual" asset` : O?.format === "cog" ? M = "raster" : j ? M = "mosaic" : N = O?.format === "parquet" ? "a table without geometry" : k && /zarr/.test(`${_(k[1])} ${O?.href ?? ""}`) ? "Zarr is not supported" : "no drawable asset";
	let P = M === "none" ? T(e, t) : [], F = i("thumbnail"), I = F ? h(F[1].href, t) : void 0, L = u(e.id) ?? t;
	return {
		url: t,
		id: L,
		title: u(e.title) ?? L,
		...u(e.description) ? { description: u(e.description) } : {},
		...u(e.license) ? { license: u(e.license) } : {},
		...x(e) ? { attribution: x(e) } : {},
		...b(e) ? { bbox: b(e) } : {},
		styles: y(e, t),
		...p ? { visual: p } : {},
		...O ? { data: O } : {},
		...I ? { thumbnail: I } : {},
		columns: c,
		...f === void 0 ? {} : { rowCount: f },
		...j ? { mosaic: j } : {},
		...M === "raster" && k ? { raster: E(e, k[0], k[1], r, t) } : {},
		renderPath: M,
		...P.length ? { items: P } : {},
		...N ? { notDrawable: N } : {}
	};
}
function k(e, t) {
	let n = e.raster?.renders ?? [];
	return n.find((e) => e.key === t) ?? n.find((e) => e.isDefault);
}
function A(e, t) {
	if (e.renderPath !== "raster" || !e.raster || !e.data) return null;
	let r = k(e, t), i = !r && e.raster.look === "hillshade", { href: a, crs: o } = r?.file ?? {
		href: e.data.href,
		crs: e.raster.crs
	};
	return {
		type: i ? "raster-dem" : "raster",
		url: r ? n(a, r.render) : `cog://${a}${i ? "#dem" : ""}`,
		...i ? { encoding: "mapbox" } : {},
		...o ? { crs: o } : {},
		...e.attribution ? { attribution: e.attribution } : {}
	};
}
function j(e, t) {
	let n = A(e, t);
	if (!n) return null;
	let r = k(e, t), i = r && r.render.type !== "interpolate";
	return {
		version: 8,
		sources: { data: n },
		layers: [{
			id: "data",
			type: n.type === "raster-dem" ? "hillshade" : "raster",
			source: "data",
			...i ? { paint: { "raster-resampling": "nearest" } } : {}
		}]
	};
}
function M(e) {
	return e.mosaic ? {
		type: "raster",
		url: r(e.mosaic.list, e.mosaic.asset),
		...e.attribution ? { attribution: e.attribution } : {}
	} : null;
}
function N(e, t) {
	let n = M(e);
	if (!n || !e.mosaic) return null;
	let r = e.attribution ? { attribution: e.attribution } : {}, i = e.mosaic.overview ? null : F(e), a = { sheets: n }, o = [];
	return e.mosaic.overview ? (a.overview = {
		type: "raster",
		url: `cog://${e.mosaic.overview.href}`,
		crs: e.mosaic.overview.crs,
		...r
	}, o.push({
		id: "overview",
		type: "raster",
		source: "overview"
	})) : i && (a.outlines = i, o.push({
		id: "outlines",
		type: "fill",
		source: "outlines",
		maxzoom: t,
		metadata: { label: "Map sheets (zoom in to see the images)" },
		paint: {
			"fill-color": "#444444",
			"fill-opacity": .15,
			"fill-outline-color": "#444444"
		}
	})), o.push({
		id: "sheets",
		type: "raster",
		source: "sheets",
		minzoom: t
	}), {
		version: 8,
		sources: a,
		layers: o
	};
}
function P(e) {
	return e.replace(c, "").split(/[?#]/)[0];
}
function F(e) {
	let t = e.attribution ? { attribution: e.attribution } : {};
	return e.renderPath === "tiles" && e.visual ? {
		type: "vector",
		url: `pmtiles://${e.visual.href}`,
		...t
	} : e.renderPath === "geoparquet" && e.data ? {
		type: "geojson",
		data: `geoparquet://${e.data.href}`,
		...t
	} : null;
}
function I(e, t, n) {
	let r = F(n);
	if (!r) return null;
	let i = new Set([n.visual?.href, n.data?.href].filter((e) => !!e).map(P)), a = l(e.sources) ? e.sources : {}, o = {};
	for (let [e, n] of Object.entries(a)) {
		if (!l(n)) continue;
		let a = u(n.url) ?? u(n.data) ?? (Array.isArray(n.tiles) ? u(n.tiles[0]) : void 0), s = a ? m(a, t) : void 0;
		if (!s || i.has(P(s))) {
			o[e] = { ...r };
			continue;
		}
		let c = { ...n };
		u(n.url) && (c.url = m(n.url, t)), u(n.data) && (c.data = m(n.data, t)), Array.isArray(n.tiles) && (c.tiles = n.tiles.map((e) => typeof e == "string" ? m(e, t) : e)), o[e] = c;
	}
	let s = Array.isArray(e.layers) ? e.layers.filter(l) : [], c = new Set(Object.entries(o).filter(([, e]) => l(e) && e.type === "geojson").map(([e]) => e)), d = s.map((e) => {
		if (typeof e.source == "string" && c.has(e.source) && "source-layer" in e) {
			let { "source-layer": t, ...n } = e;
			return n;
		}
		return e;
	});
	return {
		...e,
		sources: o,
		layers: d,
		...u(e.glyphs) ? { glyphs: m(e.glyphs, t) } : {},
		...u(e.sprite) ? { sprite: m(e.sprite, t) } : {}
	};
}
function L(e) {
	let t = F(e);
	if (!t) return null;
	let n = t.type === "vector" ? e.visual?.layers.length ? e.visual.layers : [e.id.split("/").pop()] : [void 0], r = [
		["fill", ["Polygon", "MultiPolygon"]],
		["line", ["LineString", "MultiLineString"]],
		["circle", ["Point", "MultiPoint"]]
	], i = n.flatMap((e) => r.map(([t, n]) => ({
		id: `${e ?? "data"}-${t}`,
		type: t,
		source: "data",
		...e ? { "source-layer": e } : {},
		filter: [
			"in",
			["geometry-type"],
			["literal", n]
		]
	})));
	return {
		version: 8,
		sources: { data: t },
		layers: i
	};
}
function R(e, t) {
	return {
		...e.description ? { abstract: e.description } : {},
		...e.bbox ? { bounds: e.bbox } : {},
		...e.rowCount === void 0 ? {} : { featureCount: e.rowCount },
		portolan: {
			collectionUrl: e.url,
			...t ? { style: t.key } : {},
			styles: (e.raster?.renders ?? e.styles).map(({ key: e, title: t, isDefault: n }) => ({
				key: e,
				title: t,
				isDefault: n
			})),
			...e.data ? {
				data: e.data.href,
				dataFormat: e.data.format
			} : {},
			...e.visual ? { visual: e.visual.href } : {},
			...e.thumbnail ? { thumbnail: e.thumbnail } : {},
			...e.license ? { license: e.license } : {},
			columns: e.columns
		}
	};
}
//#endregion
//#region src/map/portolan-sources.ts
var z = "portolan://";
function B(e) {
	if (!e.startsWith("portolan://")) return null;
	let t = e.slice(11), n = t.indexOf("#"), r = n >= 0 ? t.slice(0, n) : t, i = n >= 0 ? decodeURIComponent(t.slice(n + 1)) : void 0;
	return /^https?:\/\//i.test(r) ? {
		collectionUrl: r,
		...i ? { styleKey: i } : {}
	} : null;
}
var V = /* @__PURE__ */ new Map();
async function H(e, t) {
	let n = (Array.isArray(e.links) ? e.links : []).find((e) => e?.rel === "collection" && typeof e.href == "string")?.href;
	try {
		let e = n && new URL(n, t);
		return e && /^https?:$/.test(e.protocol) && e.href !== t ? (await U(e.href)).collection : void 0;
	} catch {
		return;
	}
}
function U(e) {
	let t = V.get(e);
	return t || (t = (async () => {
		let t = await fetch(e);
		if (!t.ok) throw Error(`HTTP ${t.status} reading ${e}`);
		let n = await t.json(), r = f(n) ? p(n, await H(n, e)) : n;
		if (!d(r)) throw Error(`${e} is not a STAC Collection`);
		return {
			collection: r,
			info: O(r, e)
		};
	})(), V.set(e, t), t.catch(() => {
		V.get(e) === t && V.delete(e);
	})), t;
}
async function W(e) {
	let t = Object.entries(e).filter(([, e]) => e && typeof e.url == "string" && e.url.startsWith("portolan://"));
	await Promise.all(t.map(async ([t, n]) => {
		let r = { ...n }, i = B(r.url);
		if (!i) {
			console.warn(`[webmapx] ${r.url}: portolan:// needs an absolute http(s) collection URL`);
			return;
		}
		let a;
		try {
			({info: a} = await U(i.collectionUrl));
		} catch (e) {
			console.warn(`[webmapx] Portolan collection ${i.collectionUrl} could not be read: ${e.message}`);
			return;
		}
		let o = typeof r.attribution == "string" && r.attribution ? r.attribution : a.attribution;
		if (r.portolanCollection = i.collectionUrl, a.renderPath === "tiles" && a.visual) r.type = "vector", r.url = `pmtiles://${a.visual.href}`;
		else if (a.mosaic && (a.renderPath === "mosaic" || r.type === "raster")) Object.assign(r, M(a));
		else if (a.renderPath === "geoparquet" && a.data) r.type = "geojson", delete r.url, r.data = `geoparquet://${a.data.href}`;
		else if (a.renderPath === "raster") Object.assign(r, A(a, i.styleKey));
		else {
			console.warn(`[webmapx] Portolan collection ${i.collectionUrl} cannot be drawn: ${a.notDrawable ?? "unknown reason"}`);
			return;
		}
		o && (r.attribution = o), e[t] = r;
	}));
}
//#endregion
export { I as a, d as c, R as d, j as f, W as i, M as l, U as n, k as o, O as p, B as r, L as s, z as t, N as u };
