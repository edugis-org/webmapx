import { t as e } from "./raster-colormap-7R_66S71.js";
//#region src/map/archive-urls.ts
function t(e) {
	if (typeof e != "string") return null;
	let t = /^(pmtiles|cog):\/\//.exec(e);
	return t ? t[1] : null;
}
function n(e) {
	let t = e.replace(/^(pmtiles|cog):\/\//, ""), n = t.indexOf("#");
	return n >= 0 ? t.slice(0, n) : t;
}
var r = "#mosaic:";
function i(e, t) {
	return `cog://${e}${r}${encodeURIComponent(t)}`;
}
function a(e) {
	if (t(e) !== "cog") return null;
	let n = e.indexOf(r);
	return n < 0 ? null : decodeURIComponent(e.slice(n + 8)) || null;
}
function o(e) {
	let t = /#color:([^,]+),([^,]+),([^,]+)(?:,([c-]*))?$/.exec(e);
	if (!t) return null;
	let n = Number(t[2]), r = Number(t[3]);
	if (!Number.isFinite(n) || !Number.isFinite(r)) return null;
	let i = t[4] ?? "";
	return {
		scheme: t[1],
		min: n,
		max: r,
		continuous: i.includes("c"),
		reverse: i.includes("-")
	};
}
var s = "#colormap:";
function c(e, t) {
	return `cog://${e}${s}${encodeURIComponent(JSON.stringify(t))}`;
}
function l(n) {
	if (t(n) !== "cog") return null;
	let r = n.indexOf(s);
	if (r < 0) return null;
	try {
		return e(JSON.parse(decodeURIComponent(n.slice(r + 10)))) ?? null;
	} catch {
		return null;
	}
}
//#endregion
export { c as a, l as i, t as n, a as o, o as r, i as s, n as t };
