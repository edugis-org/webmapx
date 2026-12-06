import { r as e } from "./reproject-url-B0LMh2Ek.js";
import { t } from "./lib-CStxbLgN.js";
import { t as n } from "./epsg-definitions-DZvXR1Xj.js";
import { r, t as i } from "./tile-matrix-set-D16lLojq.js";
import { get as a, transformExtent as o } from "ol/proj";
import { register as s } from "ol/proj/proj4";
import c from "ol/layer/Tile";
import l from "ol/source/XYZ";
import u from "ol/tilegrid/TileGrid";
//#region src/map/reproject/ol-grid.ts
function d(e) {
	if (a(e)) return;
	let r = n[e.replace(/^EPSG:/i, "")];
	if (!r) throw Error(`reproject: no proj4 definition for ${e}`);
	t.defs(e, r), s(t);
}
function f(e, t) {
	let n = t ? o(t, "EPSG:4326", e.crs) : void 0, r = e.origins.every((t) => t[0] === e.origins[0][0] && t[1] === e.origins[0][1]), i = e.tileSizes.every((t) => t[0] === e.tileSizes[0][0] && t[1] === e.tileSizes[0][1]);
	return new u({
		...r ? { origin: e.origins[0] } : { origins: e.origins },
		resolutions: e.resolutions,
		...i ? { tileSize: e.tileSizes[0] } : { tileSizes: e.tileSizes },
		...n ? { extent: n } : {}
	});
}
function p(e, t, n, r, i) {
	return e.replace(/\{z\}/g, t.matrixIds[n]).replace(/\{x\}/g, String(r)).replace(/\{y\}/g, String(i));
}
//#endregion
//#region src/map/openlayers-services/reproject-layer.ts
async function m(t, n) {
	let a = e(t);
	if (!a) throw Error(`reproject: not a valid reproject:// url (it needs #tms=…): ${t}`);
	let o = r(await i(a.tms), a.maxLevel);
	return d(o.crs), new c({
		source: new l({
			projection: o.crs,
			tileGrid: f(o, n.bounds),
			tileUrlFunction: ([e, t, n]) => p(a.template, o, e, t, n),
			crossOrigin: "anonymous",
			attributions: n.attribution
		}),
		minZoom: n.minZoom,
		maxZoom: n.maxZoom,
		opacity: n.opacity ?? 1
	});
}
//#endregion
export { m as createReprojectLayer };
