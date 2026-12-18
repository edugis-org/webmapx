import { r as e } from "./reproject-url-B0LMh2Ek.js";
import { r as t, t as n } from "./tile-matrix-set-D16lLojq.js";
import { n as r, r as i, t as a } from "./ol-grid-bpyTK5Kd.js";
import o from "ol/layer/Tile";
import s from "ol/source/XYZ";
//#region src/map/openlayers-services/reproject-layer.ts
async function c(c, l) {
	let u = e(c);
	if (!u) throw Error(`reproject: not a valid reproject:// url (it needs #tms=…): ${c}`);
	let d = t(await n(u.tms), u.maxLevel);
	return a(d.crs), new o({
		source: new s({
			projection: d.crs,
			tileGrid: r(d, l.bounds),
			tileUrlFunction: ([e, t, n]) => i(u.template, d, e, t, n),
			crossOrigin: "anonymous",
			attributions: l.attribution
		}),
		minZoom: l.minZoom,
		maxZoom: l.maxZoom,
		opacity: l.opacity ?? 1
	});
}
//#endregion
export { c as createReprojectLayer };
