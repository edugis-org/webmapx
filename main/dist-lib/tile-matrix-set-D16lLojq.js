//#region src/map/reproject/tile-matrix-set.ts
var e = 28e-5, t = { NetherlandsRDNewQuad: {
	id: "NetherlandsRDNewQuad",
	crs: "http://www.opengis.net/def/crs/EPSG/0/28992",
	tileMatrices: Array.from({ length: 17 }, (e, t) => ({
		id: String(t),
		cellSize: 3440.64 / 2 ** t,
		cornerOfOrigin: "topLeft",
		pointOfOrigin: [-285401.92, 903401.92],
		tileWidth: 256,
		tileHeight: 256
	}))
} };
function n(e) {
	let n = t[e];
	return n ? i(n) : null;
}
function r(e) {
	let t = typeof e == "object" && e ? e.uri : e;
	if (typeof t != "string") return null;
	let n = /EPSG(?:\/\d+(?:\.\d+)?\/|:{1,2}(?:\d+(?:\.\d+)?:)?)(\d+)\]?$/i.exec(t.trim());
	return n ? `EPSG:${n[1]}` : null;
}
function i(t) {
	if (typeof t != "object" || !t) throw Error("TileMatrixSet is not a JSON object");
	let n = t, i = r(n.crs ?? n.supportedCRS);
	if (!i) throw Error(`TileMatrixSet has no EPSG crs: ${JSON.stringify(n.crs ?? n.supportedCRS)}`);
	let a = Array.isArray(n.orderedAxes) ? n.orderedAxes : [], o = typeof a[0] == "string" && /^(lat|y|n)/i.test(a[0]) && !/^x$/i.test(a[0]), s = Array.isArray(n.tileMatrices) ? n.tileMatrices : Array.isArray(n.tileMatrix) ? n.tileMatrix : [];
	if (s.length === 0) throw Error("TileMatrixSet has no tileMatrices");
	let c = s.map((t, n) => {
		let r = typeof t.id == "string" || typeof t.id == "number" ? String(t.id) : String(n), i = typeof t.cellSize == "number" ? t.cellSize : typeof t.scaleDenominator == "number" ? t.scaleDenominator * e : NaN;
		if (!(i > 0)) throw Error(`TileMatrix ${r} has no cellSize or scaleDenominator`);
		if (t.cornerOfOrigin !== void 0 && t.cornerOfOrigin !== "topLeft") throw Error(`TileMatrix ${r}: cornerOfOrigin "${String(t.cornerOfOrigin)}" is not supported, only topLeft`);
		let a = t.pointOfOrigin;
		if (!Array.isArray(a) || a.length < 2 || !a.every((e) => typeof e == "number")) throw Error(`TileMatrix ${r} has no pointOfOrigin`);
		let s = o ? [a[1], a[0]] : [a[0], a[1]], c = typeof t.tileWidth == "number" ? t.tileWidth : 256;
		return {
			id: r,
			cellSize: i,
			origin: s,
			size: [c, typeof t.tileHeight == "number" ? t.tileHeight : c]
		};
	});
	return c.sort((e, t) => t.cellSize - e.cellSize), {
		crs: i,
		origins: c.map((e) => e.origin),
		resolutions: c.map((e) => e.cellSize),
		tileSizes: c.map((e) => e.size),
		matrixIds: c.map((e) => e.id)
	};
}
function a(e, t) {
	if (t === void 0) return e;
	let n = e.matrixIds.indexOf(t);
	if (n < 0) throw Error(`maxlevel "${t}" is not a tile matrix of this set (${e.matrixIds.join(", ")})`);
	return {
		crs: e.crs,
		origins: e.origins.slice(0, n + 1),
		resolutions: e.resolutions.slice(0, n + 1),
		tileSizes: e.tileSizes.slice(0, n + 1),
		matrixIds: e.matrixIds.slice(0, n + 1)
	};
}
var o = 40075016.686, s = o / 360;
function c(e, t, n = 256, r = "metres") {
	let i = e.resolutions[e.resolutions.length - 1], a = r === "degrees" ? i * s : i, c = Math.log2(o * Math.cos(t * Math.PI / 180) / (n * a));
	return Math.max(0, Math.min(24, Math.ceil(c - 1e-6)));
}
var l = /* @__PURE__ */ new Map();
function u(e, t = fetch) {
	let r = n(e);
	if (r) return Promise.resolve(r);
	let a = l.get(e);
	return a || (a = (async () => {
		let n = await t(e);
		if (!n.ok) throw Error(`TileMatrixSet ${e}: HTTP ${n.status}`);
		return i(await n.json());
	})(), l.set(e, a), a.catch(() => l.delete(e))), a;
}
//#endregion
export { c as n, a as r, u as t };
