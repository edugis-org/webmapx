import { t as e } from "./reproject-source-BNjM45uf.js";
import { t } from "./reproject-client-NjLOoA9c.js";
//#region src/map/cesium-services/reproject-imagery.ts
function n(e) {
	let t = document.createElement("canvas");
	return t.width = 256, t.height = 256, e && (t.getContext("2d")?.drawImage(e, 0, 0), e.close()), t;
}
async function r(r, i, a) {
	let { spec: o, maxzoom: s } = await e(i, a.bounds), c = a.bounds, l = new r.UrlTemplateImageryProvider({
		url: "reproject://tile/{z}/{x}/{y}",
		tilingScheme: new r.WebMercatorTilingScheme(),
		tileWidth: 256,
		tileHeight: 256,
		maximumLevel: s,
		hasAlphaChannel: !0,
		credit: a.attribution ?? "",
		...c ? { rectangle: r.Rectangle.fromDegrees(c[0], c[1], c[2], c[3]) } : {}
	});
	return l.requestImage = (e, r, i) => t(o, i, e, r, 256).then(n), {
		provider: l,
		maxzoom: s
	};
}
//#endregion
export { r as createReprojectImageryProvider };
