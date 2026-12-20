//#region src/utils/appearance.ts
var e = [
	"atlas",
	"folio",
	"console",
	"classroom",
	"glass",
	"pebble",
	"studio",
	"island",
	"ink"
], t = [
	"auto",
	"light",
	"dark"
], n = [
	"default",
	"ocean",
	"forest",
	"coral",
	"violet",
	"graphite"
], r = [
	"style",
	"system",
	"inter",
	"poppins",
	"nunito",
	"atkinson",
	"lexend",
	"merriweather",
	"condensed",
	"mono"
], i = {
	style: "atlas",
	theme: "auto",
	palette: "default",
	font: "style"
}, a = "webmapx-style", o = "webmapx-theme", s = "webmapx-appearance-chosen", c = "webmapx-appearance-change", l = {
	light: "atlas",
	dark: "atlas",
	compact: "console",
	glossy: "atlas"
};
function u(t) {
	return typeof t == "string" && e.includes(t);
}
function d(e) {
	return typeof e == "string" && t.includes(e);
}
function f(e) {
	return typeof e == "string" && n.includes(e);
}
function p(e) {
	return typeof e == "string" && r.includes(e);
}
var m = {}, h = null;
function g() {
	try {
		return typeof localStorage > "u" ? null : localStorage;
	} catch {
		return null;
	}
}
function _() {
	let e = g();
	if (!e || e.getItem(s) !== "1") return {};
	let t = e.getItem(a), n = e.getItem(o);
	return {
		...u(t) ? { style: t } : t && l[t] ? { style: l[t] } : {},
		...d(n) ? { theme: n } : {}
	};
}
function v() {
	return {
		...i,
		...m,
		..._()
	};
}
function y(e) {
	return e === "auto" ? typeof matchMedia == "function" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" : e;
}
function b() {
	let e = v();
	if (typeof document > "u") return e;
	let t = document.documentElement, n = y(e.theme);
	return t.setAttribute("data-style", e.style), t.setAttribute("data-theme", n), x(t, "data-palette", e.palette === "default" ? null : e.palette), x(t, "data-font", e.font === "style" ? null : e.font), t.classList.toggle("sl-theme-dark", n === "dark"), t.style.colorScheme = n, S(), document.dispatchEvent(new CustomEvent(c, { detail: {
		...e,
		resolvedTheme: n
	} })), e;
}
function x(e, t, n) {
	n === null ? e.removeAttribute(t) : e.setAttribute(t, n);
}
function S() {
	h || typeof matchMedia != "function" || (h = matchMedia("(prefers-color-scheme: dark)"), h.addEventListener("change", () => {
		v().theme === "auto" && b();
	}));
}
function C(e) {
	let t = e && typeof e == "object" ? e : {};
	m = {
		...u(t.style) ? { style: t.style } : {},
		...d(t.theme) ? { theme: t.theme } : {},
		...f(t.palette) ? { palette: t.palette } : {},
		...p(t.font) ? { font: t.font } : {}
	}, b();
}
function w(e) {
	let t = g(), n = {
		...v(),
		...e
	};
	try {
		t?.setItem(a, n.style), t?.setItem(o, n.theme), t?.setItem(s, "1");
	} catch {}
	return t || (m = {
		...m,
		...e
	}), b();
}
//#endregion
//#region src/utils/portolan-catalog.ts
var T = [
	"auto",
	"all",
	"on-expand"
], E = 8, D = "pg:index", O = (e) => typeof e == "object" && !!e && !Array.isArray(e), k = (e) => typeof e == "string" && e.length > 0 ? e : void 0;
function A(e, t) {
	if (k(e)) try {
		let n = new URL(e, t);
		return n.hash = "", /^https?:$/.test(n.protocol) ? n.href : void 0;
	} catch {
		return;
	}
}
var j = (e) => new URL(".", e).href, M = (e) => decodeURIComponent(j(e).split("/").slice(-2, -1)[0] ?? "");
function N(e) {
	return (Array.isArray(e) ? e : (e ?? "").split(",")).map((e) => e.trim().replace(/^\.?\/+|\/+$/g, "")).filter(Boolean);
}
function P(e) {
	return {
		base: j(e.url),
		allowed: N(e.allowedLayers),
		denied: N(e.deniedLayers)
	};
}
function F(e, t) {
	let n = j(e);
	return n.startsWith(t) ? n.slice(t.length).split("/").filter(Boolean).map(decodeURIComponent) : null;
}
function I(e, t) {
	if (!e.includes("/")) return t.includes(e);
	let n = e.split("/");
	return n.length <= t.length && n.every((e, n) => e === t[n]);
}
function L(e, t) {
	let n = F(e, t.base) ?? [M(e)];
	return t.denied.some((e) => I(e, n)) ? !1 : t.allowed.length === 0 || t.allowed.some((e) => I(e, n));
}
function R(e, t) {
	let n = F(e, t.base) ?? [M(e)];
	return t.denied.some((e) => I(e, n)) ? !1 : t.allowed.length === 0 ? !0 : t.allowed.some((e) => {
		if (I(e, n) || !e.includes("/")) return !0;
		let t = e.split("/");
		return n.every((e, n) => e === t[n]);
	});
}
function z(e, t) {
	let n = A(t, e.url);
	if (!n || n !== t) return !1;
	if (n === e.url) return !0;
	let r = P(e);
	return n.startsWith(r.base) && L(n, r);
}
function B(e, t) {
	let n = F(e.url, t.base) ?? [M(e.url)], r = n[n.length - 1], i = t.allowed.findIndex((e) => e === n.join("/") || e === r);
	return i < 0 ? Infinity : i;
}
function V(e, t) {
	let n = e.map((e) => ({
		e,
		at: B(e, t)
	}));
	return n.sort((e, t) => e.at === t.at ? e.e.type === t.e.type ? e.e.title.localeCompare(t.e.title, void 0, {
		numeric: !0,
		sensitivity: "base"
	}) : e.e.type === "folder" ? -1 : 1 : e.at < t.at ? -1 : 1), n.map((e) => e.e);
}
var H = (e) => Array.isArray(e.links) ? e.links.filter(O) : [], U = (e, t, n) => A(H(e).find((e) => e.rel === t)?.href, n);
function W(e) {
	return k(e["pg:kind"]);
}
async function G(e, t, n, r) {
	return V((await Promise.all(H(e).filter((e) => e.rel === "child").map(async (e) => {
		let i = A(e.href, t);
		if (!i) return null;
		let a = k(e.title), o = new URL(i).pathname.split("/").pop(), s = o === "collection.json", c = a, l = k(e["pg:kind"]);
		if (!s && o !== "catalog.json") {
			let e = await n(i).catch(() => null);
			if (!O(e)) return null;
			s = e.type === "Collection", c ??= k(e.title), l ??= W(e);
		}
		return c ??= M(i), s ? L(i, r) ? {
			type: "layer",
			title: c,
			url: i,
			...l ? { kind: l } : {}
		} : null : R(i, r) ? {
			type: "folder",
			title: c,
			url: i
		} : null;
	}))).filter((e) => e !== null), r);
}
function K(e, t, n, r) {
	if (!O(e) || e.type !== D || !Array.isArray(e.layers)) return null;
	let i = j(n), a = i === j(t), o = /* @__PURE__ */ new Map(), s = a;
	for (let n of Array.isArray(e.folders) ? e.folders.filter(O) : []) {
		let e = A(n.href, t);
		if (!e) continue;
		let r = j(e);
		if (r === i && (s = !0), !r.startsWith(i) || r === i) continue;
		let a = Array.isArray(n.path) ? n.path : [];
		o.set(r, {
			type: "folder",
			title: k(a[a.length - 1]) ?? M(e),
			url: e,
			children: []
		});
	}
	let c = [], l = (e) => {
		for (let t = j(new URL("..", e).href); t.startsWith(i) && t !== i; t = new URL("..", t).href) {
			let e = o.get(t);
			if (e) return e.children;
		}
		return c;
	};
	for (let n of e.layers.filter(O)) {
		let e = A(n.href, t), a = k(n.kind);
		if (!e || a === "service" || n.format === "item") continue;
		let o = j(e);
		o.startsWith(i) && (s = !0, L(e, r) && l(o).push({
			type: "layer",
			title: k(n.title) ?? M(e),
			url: e,
			...a ? { kind: a } : {}
		}));
	}
	if (!s) return null;
	for (let [e, t] of o) l(e).push(t);
	return q(c, r);
}
function q(e, t) {
	return V(e.flatMap((e) => {
		if (e.type === "layer" || !e.children) return [e];
		let n = q(e.children, t);
		return n.length ? [{
			...e,
			children: n
		}] : [];
	}), t);
}
async function J(e, t, n, r) {
	let i = /* @__PURE__ */ new Set(), a = e.filter((e) => e.type === "folder");
	for (; a.length && i.size < r;) {
		let e = a.splice(0, Math.min(E, r - i.size)).filter((e) => !i.has(e.url) && !!i.add(e.url)), o = await Promise.all(e.map(async (e) => {
			let r = await t(e.url).catch(() => null);
			return O(r) ? (e.children = await G(r, e.url, t, n), e.children.filter((e) => e.type === "folder")) : [];
		}));
		a = [...a, ...o.flat()];
	}
	return q(e, n);
}
async function Y(e, t, n = {}) {
	let r = n.load ?? "auto", i = n.filter ?? P({ url: e }), a = await t(e);
	if (!O(a) || a.type !== "Catalog" && a.type !== "Collection") throw Error("not a Portolan catalog");
	let o = k(a.title) ?? k(a.id), s = (e) => ({
		...o ? { title: o } : {},
		children: e
	});
	if (a.type === "Collection") {
		let t = W(a);
		return s([{
			type: "layer",
			title: o ?? M(e),
			url: e,
			...t ? { kind: t } : {}
		}]);
	}
	if (r !== "on-expand") try {
		let n = U(a, D, e), r = U(a, "root", e);
		if (!n && r && r !== e) {
			let e = await t(r);
			O(e) && (n = U(e, D, r));
		}
		let o = n ? K(await t(n), n, e, i) : null;
		if (o) return s(o);
	} catch {}
	let c = await G(a, e, t, i);
	return s(r === "all" ? await J(c, t, i, n.maxCatalogs ?? 200) : c);
}
function X(e, t) {
	return e.filter((e) => L(e.url, t)).map((e) => ({
		type: "layer",
		...e
	}));
}
function Z(e) {
	if (e === "table") return "table without a map";
}
//#endregion
export { d as _, P as a, r as c, t as d, w as f, u as g, f as h, Z as i, n as l, p as m, X as n, Y as o, v as p, z as r, c as s, T as t, e as u, y as v, C as y };
