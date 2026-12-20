import { t as e } from "./reproject-source-BNjM45uf.js";
import { t } from "./reproject-client-NjLOoA9c.js";
import * as n from "leaflet";
//#region src/map/leaflet-services/reproject-layer.ts
var r = n.GridLayer.extend({ createTile(e, n) {
	let r = this.getTileSize(), i = document.createElement("canvas");
	i.width = r.x, i.height = r.y;
	let a = new AbortController();
	return i._webmapxAbort = a, t(this._reprojectSpec, e.z, e.x, e.y, 256, a.signal).then((e) => {
		e && (i.getContext("2d")?.drawImage(e, 0, 0, r.x, r.y), e.close()), n(void 0, i);
	}).catch((e) => {
		e?.name !== "AbortError" && n(e, i);
	}), i;
} });
async function i(t, i) {
	let { spec: a, maxzoom: o } = await e(t, i.bounds), s = i.bounds, c = new r({
		tileSize: 256,
		maxNativeZoom: o,
		...s ? { bounds: n.latLngBounds([s[1], s[0]], [s[3], s[2]]) } : {},
		...typeof i.minZoom == "number" ? { minZoom: i.minZoom } : {},
		...i.attribution ? { attribution: i.attribution } : {},
		...i.pane ? { pane: i.pane } : {}
	});
	return c._reprojectSpec = a, c.on("tileunload", (e) => {
		e.tile._webmapxAbort?.abort();
	}), c;
}
//#endregion
export { i as createReprojectGridLayer };
