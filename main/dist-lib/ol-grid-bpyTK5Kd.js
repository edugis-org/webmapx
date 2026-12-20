import { t as e } from "./lib-CStxbLgN.js";
import { r as t } from "./epsg-definitions-DThQNJNo.js";
import { get as n, transformExtent as r } from "ol/proj";
import { register as i } from "ol/proj/proj4";
import a from "ol/tilegrid/TileGrid";
//#region src/map/reproject/ol-grid.ts
function o(r) {
	if (n(r)) return;
	let a = t(r);
	if (!a) throw Error(`reproject: no proj4 definition for ${r}`);
	e.defs(r, a), i(e);
}
function s(e, t) {
	let n = t ? r(t, "EPSG:4326", e.crs) : void 0, i = e.origins.every((t) => t[0] === e.origins[0][0] && t[1] === e.origins[0][1]), o = e.tileSizes.every((t) => t[0] === e.tileSizes[0][0] && t[1] === e.tileSizes[0][1]);
	return new a({
		...i ? { origin: e.origins[0] } : { origins: e.origins },
		resolutions: e.resolutions,
		...o ? { tileSize: e.tileSizes[0] } : { tileSizes: e.tileSizes },
		...n ? { extent: n } : {}
	});
}
function c(e, t, n, r, i) {
	return e.replace(/\{z\}/g, t.matrixIds[n]).replace(/\{x\}/g, String(r)).replace(/\{y\}/g, String(i));
}
//#endregion
export { s as n, c as r, o as t };
