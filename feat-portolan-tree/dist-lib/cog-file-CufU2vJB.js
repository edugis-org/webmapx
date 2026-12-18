import { o as e } from "./raster-colormap-7R_66S71.js";
import { i as t, n, r, t as i } from "./geotiff-w4FnSjbI.js";
//#region src/map/cog/zstd.ts
r(5e4, async () => {
	let { decompress: e } = await import("./esm-CSrxQCf4.js"), n = (await t({ Compression: 1 })).constructor;
	return class extends n {
		decodeBlock(t) {
			let n = e(new Uint8Array(t));
			return (n.byteLength === n.buffer.byteLength ? n : n.slice()).buffer;
		}
	};
});
//#endregion
//#region src/map/cog/cog-file.ts
var a = 32767, o = /* @__PURE__ */ new Map(), s = null;
function c() {
	return typeof Worker > "u" ? {} : (s ??= new n(Math.min(8, navigator.hardwareConcurrency || 2), () => new Worker(new URL(
		/* @vite-ignore */
		"" + new URL("assets/cog-decode.worker-0zyzdUes.js", import.meta.url).href,
		"" + import.meta.url
	), { type: "module" })), { pool: s });
}
function l(e) {
	let t = o.get(e);
	return t || (t = u(e), o.set(e, t), t.catch(() => o.delete(e))), t;
}
async function u(e) {
	let t = await i(e), n = await t.getImage(), r = n.getBoundingBox(), o = [], s = await t.getImageCount();
	for (let e = 0; e < s; e++) {
		let n = await t.getImage(e);
		if ((n.fileDirectory.NewSubfileType ?? 0) & 4) continue;
		let i = n.getWidth(), a = n.getHeight();
		o.push({
			image: n,
			width: i,
			height: a,
			resolution: [(r[2] - r[0]) / i, (r[3] - r[1]) / a]
		});
	}
	let c = n.getGeoKeys(), l = c?.ProjectedCSTypeGeoKey ?? c?.GeographicTypeGeoKey, u = n.getGDALNoData(), d = Array.from(n.fileDirectory.ExtraSamples ?? []), f = d.findIndex((e) => e === 1 || e === 2);
	return {
		crs: l && l !== a ? `EPSG:${l}` : null,
		bbox: r,
		levels: o,
		...u == null ? {} : { nodata: u },
		...f >= 0 ? { alpha: n.getSamplesPerPixel() - d.length + f } : {}
	};
}
function d(e, t) {
	let n = e.levels.filter((e) => e.resolution[0] <= t * Math.SQRT2);
	return n.reduce((e, t) => t.resolution[0] > e.resolution[0] ? t : e, n[0] ?? e.levels[0]);
}
function f(e, [t, n, r, i]) {
	let a = [
		Math.max(0, Math.floor(t)),
		Math.max(0, Math.floor(n)),
		Math.min(e.width, Math.ceil(r)),
		Math.min(e.height, Math.ceil(i))
	];
	return a[0] < a[2] && a[1] < a[3] ? a : null;
}
function p(e, t) {
	let n = e.levels[0].image.getGDALMetadata(t);
	return [Number(n?.SCALE ?? 1), Number(n?.OFFSET ?? 0)];
}
var m = (e, t) => e.nodata === void 0 && e.alpha !== t ? e.alpha : void 0;
async function h(e, t, n, r, i) {
	if (n < 0 || r < 0 || n >= t.width || r >= t.height) return null;
	let a = e.levels[0].image.getSamplesPerPixel(), o = i ? [(i.band ?? 1) - 1] : Array.from({ length: a }, (e, t) => t).filter((t) => t !== e.alpha), s = m(e, o[0]), c = await t.image.readRasters({
		window: [
			n,
			r,
			n + 1,
			r + 1
		],
		samples: s === void 0 ? o : [...o, s]
	}), l = o.map((e, t) => c[t][0]);
	return s !== void 0 && c[o.length][0] === 0 || l.every((t) => Number.isNaN(t) || t === e.nodata || t === i?.nodata) ? null : l.map((t, n) => {
		let [r, a] = i?.stored ? [1, 0] : p(e, o[n]);
		return Number.isInteger(t) && r === 1 && a === 0 ? t : Number((t * r + a).toPrecision(7));
	});
}
async function g(t, n, r, i) {
	let a = t.levels[0].image, o = (i.band ?? 1) - 1;
	if (o >= a.getSamplesPerPixel()) throw Error(`the file has no band ${o + 1}`);
	let [s, l] = i.stored ? [1, 0] : p(t, o), u = e(i), d = m(t, o), [f, h] = await n.image.readRasters({
		window: r,
		samples: d === void 0 ? [o] : [o, d],
		...c()
	});
	return (e, n, r) => {
		let a = f[e];
		if (a === t.nodata || a === i.nodata || h?.[e] === 0) return;
		let o = u(a * s + l);
		for (let e = 0; e < 4; e++) n[r + e] = o[e];
	};
}
async function _(e, t, n) {
	let r = e.levels[0].image, i = r.fileDirectory.PhotometricInterpretation === 2, a = i && e.alpha !== void 0, o = a ? r.getSamplesPerPixel() : 3, s = i ? void 0 : e.nodata !== void 0 && r.getSamplesPerPixel() === 1 ? 0 : e.alpha, [l, u] = await Promise.all([t.image.readRGB({
		window: n,
		enableAlpha: a,
		interleave: !0,
		...c()
	}), s === void 0 ? null : t.image.readRasters({
		window: n,
		samples: [s],
		...c()
	})]), d = r.getBitsPerSample(), f = i && d > 8 && r.getSampleFormat() === 1 ? 255 / (2 ** d - 1) : 1, p = (n[2] - n[0]) * (n[3] - n[1]), m = new Uint8ClampedArray(p * 4);
	for (let t = 0; t < p; t++) {
		let n = t * o, [r, c, d] = [
			l[n],
			l[n + 1],
			l[n + 2]
		];
		i && e.nodata !== void 0 && r === e.nodata && c === e.nodata && d === e.nodata || u && (s === e.alpha ? u[0][t] === 0 : u[0][t] === e.nodata) || (m[t * 4] = r * f, m[t * 4 + 1] = c * f, m[t * 4 + 2] = d * f, m[t * 4 + 3] = a && e.nodata === void 0 ? l[n + e.alpha] * f : 255);
	}
	return m;
}
async function v(e, t, n, r, i) {
	let a = f(t, n);
	if (!a) return null;
	let o = await g(e, t, a, i), [s, c, l, u] = n, d = new Uint8ClampedArray(r * r * 4);
	for (let e = 0; e < r; e++) {
		let t = Math.floor(c + (e + .5) * (u - c) / r);
		if (!(t < a[1] || t >= a[3])) for (let n = 0; n < r; n++) {
			let i = Math.floor(s + (n + .5) * (l - s) / r);
			i < a[0] || i >= a[2] || o((t - a[1]) * (a[2] - a[0]) + (i - a[0]), d, (e * r + n) * 4);
		}
	}
	return d;
}
//#endregion
export { _ as a, v as i, d as n, g as o, l as r, h as s, f as t };
