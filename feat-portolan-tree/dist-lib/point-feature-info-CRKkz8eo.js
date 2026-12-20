//#region src/utils/point-feature-info.ts
var e = /\{(latitude|longitude)\}/;
function t(t) {
	return e.test(t);
}
function n(e) {
	return ((e + 180) % 360 + 360) % 360 - 180;
}
function r(e, [t, r]) {
	return e.replace(/\{latitude\}/g, r.toFixed(5)).replace(/\{longitude\}/g, n(t).toFixed(5));
}
function i(e, t = "", n = {}) {
	if (typeof e == "object" && e && !Array.isArray(e)) for (let [r, a] of Object.entries(e)) i(a, t ? `${t}.${r}` : r, n);
	else t && (n[t] = Array.isArray(e) && e.every((e) => typeof e != "object" || !e) ? e.join(", ") : e);
	return n;
}
async function a(e, t = fetch) {
	let n = /* @__PURE__ */ new Map(), a = (e) => {
		let r = n.get(e);
		return r || (r = t(e).then((e) => e.ok ? e.json() : null).then((e) => typeof e == "object" && e ? i(e) : null).catch(() => null), n.set(e, r)), r;
	};
	return (await Promise.all(e.map(async (e) => {
		let t = await a(r(e.url, e.lngLat));
		return !t || Object.keys(t).length === 0 ? null : {
			layerId: e.layerId,
			layerTitle: e.layerTitle,
			properties: t,
			geometry: {
				type: "Point",
				coordinates: [e.lngLat[0], e.lngLat[1]]
			},
			source: "point"
		};
	}))).filter((e) => e !== null);
}
//#endregion
export { t as n, n as r, a as t };
