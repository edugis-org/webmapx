import { t as e } from "./lib-CStxbLgN.js";
import { t } from "./epsg-definitions-DThQNJNo.js";
import { a as n, i as r, n as i, r as a, t as o } from "./src-DiSGOl4u.js";
//#region src/utils/geoparquet.ts
function s(e) {
	let t = e.key_value_metadata?.find(({ key: e }) => e === "geo")?.value;
	if (!t) return null;
	try {
		return JSON.parse(t);
	} catch {
		return null;
	}
}
function c(e) {
	let t = s(e);
	if (!t?.columns) throw Error("Parquet file has no GeoParquet \"geo\" metadata");
	let n = t.primary_column && t.columns[t.primary_column] ? t.primary_column : Object.keys(t.columns)[0], r = t.columns[n];
	if (!r) throw Error("GeoParquet metadata names no geometry column");
	if (r.encoding !== "WKB") throw Error(`GeoParquet geometry encoding "${r.encoding}" is not supported (only WKB)`);
	let i;
	if (r.crs === void 0) i = "OGC:CRS84";
	else if (r.crs === null) i = null;
	else {
		let e = r.crs.id;
		i = e?.authority && e.code !== void 0 ? `${e.authority}:${e.code}` : null;
	}
	return {
		geometryColumn: n,
		crs: i,
		rowCount: Number(e.num_rows)
	};
}
function l(e) {
	return e === null || e === "OGC:CRS84" || e === "EPSG:4326";
}
function u(n) {
	let r = /^EPSG:(\d+)$/i.exec(n)?.[1], i = r && (t[r] ?? (e.defs(`EPSG:${r}`) ? `EPSG:${r}` : void 0));
	if (!i) throw Error(`GeoParquet CRS ${n} is not known here, cannot reproject to WGS84`);
	let a = e(i, "EPSG:4326");
	return (e) => a.forward(e);
}
function d(e, t) {
	if (e.type === "GeometryCollection") {
		e.geometries.forEach((e) => d(e, t));
		return;
	}
	let n = (e) => {
		if (typeof e[0] == "number") {
			let [n, r] = t(e);
			e[0] = n, e[1] = r;
			return;
		}
		for (let t of e) n(t);
	};
	n(e.coordinates);
}
function f(e) {
	if (typeof e == "bigint") return e >= BigInt(-(2 ** 53 - 1)) && e <= BigInt(2 ** 53 - 1) ? Number(e) : e.toString();
	if (e instanceof Date) return e.toISOString();
	if (!(e instanceof Uint8Array)) return Array.isArray(e) ? e.map(f) : e && typeof e == "object" ? Object.fromEntries(Object.entries(e).map(([e, t]) => [e, f(t)])) : e;
}
async function p(e) {
	let t = e instanceof ArrayBuffer ? e : r(e), a = await n(t), { geometryColumn: s, crs: p } = c(a), m = l(p) ? null : u(p), h = await i({
		file: t,
		metadata: a,
		compressors: o
	}), g = [];
	for (let e of h) {
		let t = e[s];
		if (!t) continue;
		m && d(t, m);
		let n = {};
		for (let [t, r] of Object.entries(e)) {
			if (t === s) continue;
			let e = f(r);
			e !== void 0 && (n[t] = e);
		}
		g.push({
			type: "Feature",
			geometry: t,
			properties: n
		});
	}
	return {
		type: "FeatureCollection",
		features: g
	};
}
async function m(e) {
	return p(await a({ url: e }));
}
//#endregion
export { p as geoParquetToGeoJSON, m as geoParquetUrlToGeoJSON };
