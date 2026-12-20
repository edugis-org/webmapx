import { r as e } from "./cog-file-CufU2vJB.js";
import { a as t, i as n, n as r, o as i, r as a, t as o } from "./src-DiSGOl4u.js";
import { i as s, t as c } from "./reproject-tile-D2fGqmYF.js";
//#region src/map/cog/mosaic.ts
var l = 96, u = /* @__PURE__ */ new Map();
function d(e, t) {
	let n = `${e}#${t}`, r = u.get(n);
	return r || (r = f(e, t), u.set(n, r), r.catch(() => u.delete(n))), r;
}
async function f(e, s) {
	let c = n(await a({ url: e })), l = await t(c), u = i(l).children.map((e) => e.element.name);
	if (!u.includes("assets") || !u.includes("bbox")) throw Error("the list of sheets has no assets or bbox column");
	return p(await r({
		file: c,
		metadata: l,
		compressors: o,
		columns: [
			"id",
			"title",
			"bbox",
			"assets"
		].filter((e) => u.includes(e))
	}), e, s);
}
function p(e, t, n) {
	let r = e.flatMap((e) => {
		let r = e.assets?.[n]?.href, i = e.bbox, a = i && [
			i.xmin,
			i.ymin,
			i.xmax,
			i.ymax
		].map(Number);
		if (typeof r != "string" || !a?.every(Number.isFinite) || a[0] >= a[2] || a[1] >= a[3]) return [];
		let o = URL.canParse(r, t) ? new URL(r, t).href : "";
		return /^https?:/.test(o) ? [{
			title: String(e.title ?? e.id ?? ""),
			url: o,
			bbox: a
		}] : [];
	});
	if (!r.length) throw Error("the list names no sheets");
	if (m(r)) throw Error("the files lie on top of each other, not side by side");
	let i = r.map((e) => e.bbox[2] - e.bbox[0]).sort((e, t) => e - t), a = i[i.length >> 1], o = (e, t) => r.reduce((n, r) => t(n, r.bbox[e]), r[0].bbox[e]);
	return {
		sheets: r,
		bounds: [
			o(0, Math.min),
			o(1, Math.min),
			o(2, Math.max),
			o(3, Math.max)
		],
		switchZoom: Math.max(0, Math.ceil(2 * Math.log2(l * 360 / (512 * a))) / 2)
	};
}
function m(e) {
	let t = e.filter((t, n) => n % Math.ceil(e.length / 50) === 0);
	return t.filter((t) => {
		let [n, r] = [(t.bbox[0] + t.bbox[2]) / 2, (t.bbox[1] + t.bbox[3]) / 2];
		return e.some((e) => e !== t && h(e, n, r));
	}).length > t.length / 2;
}
var h = ({ bbox: e }, t, n) => t >= e[0] && t <= e[2] && n >= e[1] && n <= e[3], g = (e, t, n) => e.sheets.filter((e) => h(e, t, n));
async function _(t) {
	let n = Math.round(t.switchZoom + 1), { maxzoom: r } = c(await e(t.sheets[0].url));
	return {
		minzoom: n,
		maxzoom: Math.max(n, r)
	};
}
async function v(t, n, r, i) {
	let a = 2 ** n, o = (e) => Math.atan(Math.sinh(Math.PI * (1 - 2 * e / a))) * 180 / Math.PI, [c, l, u, d] = [
		r / a * 360 - 180,
		(r + 1) / a * 360 - 180,
		o(i),
		o(i + 1)
	], f = t.sheets.filter(({ bbox: e }) => e[0] < l && e[2] > c && e[1] < u && e[3] > d), p = await Promise.allSettled(f.map(async (t) => s(await e(t.url), void 0, n, r, i))), m = p.find((e) => e.status === "rejected");
	if (m && p.every((e) => e.status === "rejected")) throw m.reason;
	m && console.warn("[webmapx] a map sheet could not be read", m.reason);
	let h = p.flatMap((e) => e.status === "fulfilled" && e.value ? [e.value] : []);
	if (h.length < 2) return h[0] ?? null;
	let [g, ..._] = h;
	for (let e of _) for (let t = 0; t < g.length; t += 4) e[t + 3] > g[t + 3] && g.set(e.subarray(t, t + 4), t);
	return g;
}
//#endregion
export { g as a, d as i, v as n, _ as r, p as t };
