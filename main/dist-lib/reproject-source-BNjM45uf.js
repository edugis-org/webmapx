import { r as e } from "./reproject-url-B0LMh2Ek.js";
import { t } from "./epsg-definitions-DZvXR1Xj.js";
import { n, r, t as i } from "./tile-matrix-set-D16lLojq.js";
var a = /* @__PURE__ */ new Map();
function o(o, s) {
	let c = JSON.stringify([o, s ?? null]), l = a.get(c);
	return l || (l = (async () => {
		let a = e(o);
		if (!a) throw Error(`reproject: not a valid reproject:// url (it needs #tms=…): ${o}`);
		let l = r(await i(a.tms), a.maxLevel);
		if (!t[l.crs.replace(/^EPSG:/i, "")]) throw Error(`reproject: no proj4 definition for ${l.crs}`);
		let u = s ? (s[1] + s[3]) / 2 : 0;
		return {
			spec: {
				key: c,
				template: a.template,
				grid: l,
				...s ? { bounds: s } : {}
			},
			maxzoom: n(l, u, 256),
			...s ? { bounds: s } : {}
		};
	})(), a.set(c, l), l.catch(() => a.delete(c))), l;
}
//#endregion
export { o as t };
