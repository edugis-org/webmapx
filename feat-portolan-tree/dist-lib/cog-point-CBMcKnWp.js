import { r as e } from "./raster-colormap-7R_66S71.js";
import { r as t } from "./point-feature-info-CRKkz8eo.js";
import { n } from "./cog-crs-WLDCnauD.js";
import { n as r, r as i, s as a } from "./cog-file-CufU2vJB.js";
import { r as o } from "./reproject-tile-D2fGqmYF.js";
import { a as s, i as c } from "./mosaic-qCy5pqG1.js";
//#region src/map/cog/cog-point.ts
var l = 20037508.342789244;
async function u(e, n, r, i) {
	let a = await c(e, n);
	if (i < a.switchZoom) return null;
	for (let e of s(a, t(r[0]), r[1])) {
		let t = await d(e.url, r, i);
		if (t) return {
			...e.title ? { sheet: e.title } : {},
			...t
		};
	}
	return null;
}
async function d(s, [c, u], d, f) {
	let p = await i(s), { toSource: m, fromLngLat: h } = o(p.crs && !n(p.crs) ? p.crs : "EPSG:3857"), g = h([t(c), u]);
	if (!g.every(Number.isFinite)) return null;
	let _ = 2 * l / (256 * 2 ** Math.round(d + 1)), [v, y] = o("EPSG:3857").fromLngLat([t(c), u]), [b, x] = [m([v, y]), m([v + _, y - _])], S = r(p, Math.hypot(x[0] - b[0], x[1] - b[1]) / Math.SQRT2), [C, , , w] = p.bbox, T = await a(p, S, Math.floor((g[0] - C) / S.resolution[0]), Math.floor((w - g[1]) / S.resolution[1]), f);
	if (!T) return null;
	if (!f) return T.length === 1 ? { value: T[0] } : Object.fromEntries(T.map((e, t) => [`band ${t + 1}`, e]));
	let E = e(f, T[0]);
	return {
		...E ? { class: E } : {},
		value: T[0]
	};
}
//#endregion
export { d as cogValueAt, u as mosaicValueAt };
