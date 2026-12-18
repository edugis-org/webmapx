import { t as e } from "./lib-CStxbLgN.js";
import { r as t } from "./epsg-definitions-DThQNJNo.js";
import { n } from "./cog-crs-WLDCnauD.js";
import { a as r, i, n as a, o, t as s } from "./cog-file-CufU2vJB.js";
//#region src/map/cog/reproject-tile.ts
var c = 20037508.342789244, l = /* @__PURE__ */ new Map();
function u(r) {
	let i = l.get(r);
	if (!i) {
		let a = n(r) ? "EPSG:3857" : t(r);
		if (!a) throw Error(`cog: no definition for ${r}`);
		let o = e("EPSG:3857", a), s = e("EPSG:4326", a);
		i = {
			toSource: (e) => o.forward(e),
			toLngLat: (e) => s.inverse(e),
			fromLngLat: (e) => s.forward(e)
		}, l.set(r, i);
	}
	return i;
}
async function d(e, t, n, i, l, d = 256, p = n < 4 ? 64 : 16) {
	let { toSource: m } = u(e.crs ?? "EPSG:3857"), h = 2 * c / 2 ** n, g = -20037508.342789244 + i * h, _ = c - l * h, v = p + 1, y = new Float64Array(v * v), b = new Float64Array(v * v), [x, S, C, w] = [
		Infinity,
		Infinity,
		-Infinity,
		-Infinity
	];
	for (let e = 0; e < v; e++) for (let t = 0; t < v; t++) {
		let [n, r] = m([g + t / p * h, _ - e / p * h]);
		y[e * v + t] = n, b[e * v + t] = r, n < x && (x = n), n > C && (C = n), r < S && (S = r), r > w && (w = r);
	}
	if (![
		x,
		S,
		C,
		w
	].every(Number.isFinite)) return null;
	let T = a(e, Math.hypot(y[v * v - 1] - y[0], b[v * v - 1] - b[0]) / (d * Math.SQRT2)), [E, D] = T.resolution, [O, , , k] = e.bbox, A = s(T, [
		(x - O) / E - 1,
		(k - w) / D - 1,
		(C - O) / E + 1,
		(k - S) / D + 1
	]);
	if (!A) return null;
	let j = t ? await o(e, T, A, t) : null, M = t ? null : await r(e, T, A), N = new Uint8ClampedArray(d * d * 4), P = A[2] - A[0], F = A[3] - A[1], I = d / p;
	for (let e = 0; e < d; e++) {
		let t = (e + .5) / I, n = Math.min(p - 1, Math.floor(t)), r = t - n;
		for (let t = 0; t < d; t++) {
			let i = (t + .5) / I, a = Math.min(p - 1, Math.floor(i)), o = i - a, s = n * v + a, c = (e) => (e[s] * (1 - o) + e[s + 1] * o) * (1 - r) + (e[s + v] * (1 - o) + e[s + v + 1] * o) * r, l = (c(y) - O) / E - A[0], u = (k - c(b)) / D - A[1], m = Math.floor(l), h = Math.floor(u);
			m < 0 || m >= P || h < 0 || h >= F || (j ? j(h * P + m, N, (e * d + t) * 4) : f(M, P, F, l, u, N, (e * d + t) * 4));
		}
	}
	return N;
}
function f(e, t, n, r, i, a, o) {
	let s = Math.max(0, Math.min(t - 1, r - .5)), c = Math.max(0, Math.min(n - 1, i - .5)), l = Math.floor(s), u = Math.floor(c), d = l + 1 < t ? 4 : 0, f = u + 1 < n ? t * 4 : 0, p = (u * t + l) * 4, m = s - l, h = c - u;
	if (e[p + 3] !== 255 || e[p + d + 3] !== 255 || e[p + f + 3] !== 255 || e[p + d + f + 3] !== 255) {
		let n = (Math.floor(i) * t + Math.floor(r)) * 4;
		for (let t = 0; t < 4; t++) a[o + t] = e[n + t];
		return;
	}
	for (let t = 0; t < 3; t++) a[o + t] = (e[p + t] * (1 - m) + e[p + d + t] * m) * (1 - h) + (e[p + f + t] * (1 - m) + e[p + d + f + t] * m) * h;
	a[o + 3] = 255;
}
async function p(e, t, r, o, s) {
	if (!t || e.crs && !n(e.crs)) return d(e, t, r, o, s);
	let [l, , , u] = e.bbox, f = 2 * c / 2 ** r, p = -20037508.342789244 + o * f, m = c - s * f, h = a(e, f / 256), [g, _] = h.resolution;
	return i(e, h, [
		(p - l) / g,
		(u - m) / _,
		(p + f - l) / g,
		(u - m + f) / _
	], 256, t);
}
function m(e) {
	let [t, n, r, i] = e.bbox, { toLngLat: a } = u(e.crs ?? "EPSG:3857"), o = [
		0,
		.25,
		.5,
		.75,
		1
	].flatMap((e) => {
		let o = t + e * (r - t), s = n + e * (i - n);
		return [
			a([o, n]),
			a([o, i]),
			a([t, s]),
			a([r, s])
		];
	}), s = (e, t) => Math.max(-t, Math.min(t, e)), c = o.map((e) => s(e[0], 180)), l = o.map((e) => s(e[1], 85.0511)), d = (n + i) / 2, f = Math.abs(a([(t + r) / 2 + e.levels[0].resolution[0], d])[0] - a([(t + r) / 2, d])[0]);
	return {
		bounds: [
			Math.min(...c),
			Math.min(...l),
			Math.max(...c),
			Math.max(...l)
		],
		maxzoom: Math.max(0, Math.min(22, Math.round(Math.log2(360 / (256 * f)))))
	};
}
//#endregion
export { p as i, d as n, u as r, m as t };
