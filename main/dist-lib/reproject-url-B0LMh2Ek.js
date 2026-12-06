//#region src/map/reproject/reproject-url.ts
var e = "reproject://";
function t(e) {
	return typeof e == "string" && e.startsWith("reproject://");
}
function n(e) {
	if (typeof e != "string" || !t(e)) return null;
	let n = e.slice(12), r = n.indexOf("#");
	if (r < 0) return null;
	let i = n.slice(0, r), a = new URLSearchParams(n.slice(r + 1)), o = a.get("tms");
	if (!i || !o) return null;
	let s = a.get("maxlevel") ?? void 0;
	return {
		template: i,
		tms: o,
		...s !== void 0 && s !== "" ? { maxLevel: s } : {}
	};
}
function r(t) {
	let n = new URLSearchParams({ tms: t.tms });
	t.maxLevel !== void 0 && n.set("maxlevel", t.maxLevel);
	let r = n.toString().replace(/%2F/gi, "/").replace(/%3A/gi, ":");
	return `${e}${t.template}#${r}`;
}
function i(e) {
	return /[/.]/.test(e) || /^[a-z][a-z0-9+.-]*:/i.test(e);
}
function a(e, t) {
	let a = n(e);
	return a ? r({
		...a,
		template: t(a.template),
		tms: i(a.tms) ? t(a.tms) : a.tms
	}) : e;
}
//#endregion
export { a as n, n as r, t };
