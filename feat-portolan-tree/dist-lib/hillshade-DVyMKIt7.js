import { t as e } from "./geotiff-w4FnSjbI.js";
import t from "ol/layer/WebGLTile";
import n from "ol/source/DataTile";
import { asArray as r } from "ol/color";
//#region src/map/openlayers-services/hillshade.ts
var i = 40075016.68557849;
function a(e) {
	return Math.log2(i / (256 * e));
}
function o(e, t) {
	let n = e < 2 ? .4 : e < 4.5 ? .35 : .3;
	return t / 2 ** ((e < 15 ? (e - 15) * n : 0) + 28.2562 - e);
}
function s(e, t, n) {
	let { size: r, values: i } = e, a = r + 2, s = o(t, r), c = 2 ** t, l = new Uint8Array(r * r * 4);
	for (let e = 0; e < r; e++) {
		let t = (n + (e + .5) / r) / c, o = Math.atan(Math.sinh(Math.PI * (1 - 2 * t))), u = s / Math.cos(o);
		for (let t = 0; t < r; t++) {
			let n = (n, r, o) => {
				let s = i[(e + 1 + r) * a + t + 1 + n];
				return Number.isNaN(s) ? o : s;
			}, o = i[(e + 1) * a + t + 1], s = (e * r + t) * 4;
			if (Number.isNaN(o)) continue;
			let c = n(-1, -1, o), d = n(0, -1, o), f = n(1, -1, o), p = n(-1, 0, o), m = n(1, 0, o), h = n(-1, 1, o), g = n(0, 1, o), _ = n(1, 1, o), v = (f + m + m + _ - (c + p + p + h)) * u, y = (h + g + g + _ - (c + d + d + f)) * u;
			l[s] = Math.round(Math.min(Math.max(v / 8 + .5, 0), 1) * 255), l[s + 1] = Math.round(Math.min(Math.max(y / 8 + .5, 0), 1) * 255), l[s + 3] = 255;
		}
	}
	return l;
}
function c(e, t) {
	let n;
	try {
		n = r(e ?? t);
	} catch {
		n = r(t);
	}
	let i = n[3] ?? 1;
	return [
		n[0] / 255 * i,
		n[1] / 255 * i,
		n[2] / 255 * i,
		i
	];
}
function l(e) {
	let t = (e) => [
		"-",
		[
			"*",
			8,
			["band", e]
		],
		4
	], n = t(1), r = t(2), i = ["atan", [
		"*",
		.625,
		["sqrt", [
			"+",
			[
				"*",
				n,
				n
			],
			[
				"*",
				r,
				r
			]
		]]
	]], a = [
		"case",
		[
			"!=",
			n,
			0
		],
		[
			"atan",
			r,
			[
				"-",
				0,
				n
			]
		],
		[
			">",
			r,
			0
		],
		Math.PI / 2,
		-Math.PI / 2
	], o = e.exaggeration, s = 1.875 - o * 1.75, l = Math.PI / 2, u = o === .5 ? i : [
		"*",
		[
			"/",
			[
				"-",
				[
					"^",
					s,
					i
				],
				1
			],
			s ** +l - 1
		],
		l
	], d = Math.min(Math.max(o * 2, 0), 1), f = [
		"-",
		1,
		["cos", u]
	], p = ["abs", [
		"-",
		[
			"%",
			[
				"+",
				[
					"/",
					[
						"+",
						a,
						["var", "azimuth"]
					],
					Math.PI
				],
				.5
			],
			2
		],
		1
	]], m = [
		"*",
		["sin", u],
		d
	], h = c(e.shadowColor, "#000000"), g = c(e.highlightColor, "#ffffff"), _ = c(e.accentColor, "#000000"), v = (e) => [
		"*",
		[
			"+",
			h[e],
			[
				"*",
				g[e] - h[e],
				p
			]
		],
		m
	], y = (e) => [
		"+",
		[
			"*",
			f,
			d * _[e],
			[
				"-",
				1,
				v(3)
			]
		],
		v(e)
	], b = y(3), x = (e) => [
		"*",
		255,
		[
			"/",
			y(e),
			[
				"clamp",
				b,
				1e-6,
				1
			]
		]
	];
	return [
		"case",
		[
			"==",
			["band", 4],
			0
		],
		[
			0,
			0,
			0,
			0
		],
		[
			"color",
			x(0),
			x(1),
			x(2),
			b
		]
	];
}
function u(e, r) {
	let { tileSize: i, maxZoom: a } = e, o = new n({
		tileSize: i,
		maxZoom: a,
		wrapX: !0,
		interpolate: !0,
		attributions: r.attribution,
		zDirection: (e, t, n) => e - Math.sqrt(t * n),
		loader: async (t, n, r, { signal: a }) => {
			let o = await e.load(t, n, r, a);
			if (!o) return new Uint8Array(i * i * 4);
			let c = s(o, t, r);
			return o.size === i ? c : d(c, o.size, i);
		}
	}), c = r.illuminationDirection * Math.PI / 180 + Math.PI, u = new t({
		source: o,
		minZoom: r.minZoom,
		maxZoom: r.maxZoom,
		cacheSize: 128,
		style: {
			variables: { azimuth: c },
			color: l(r)
		}
	});
	if (r.illuminationAnchor !== "map") {
		let e = 0;
		u.on("prerender", (t) => {
			let n = t.frameState?.viewState.rotation ?? 0;
			n !== e && (e = n, u.updateStyleVariables({ azimuth: c - e }));
		});
	}
	return u;
}
function d(e, t, n) {
	let r = new Uint8Array(n * n * 4);
	for (let i = 0; i < n; i++) for (let a = 0; a < n; a++) {
		let o = (Math.floor(i * t / n) * t + Math.floor(a * t / n)) * 4;
		r.set(e.subarray(o, o + 4), (i * n + a) * 4);
	}
	return r;
}
function f(e, t, n, r) {
	return e === "terrarium" ? t * 256 + n + r / 256 - 32768 : -1e4 + .1 * (t * 65536 + n * 256 + r);
}
var p = 64;
function m(e, t) {
	let n = t.encoding ?? "mapbox", r = /* @__PURE__ */ new Map();
	function i(t, i, a) {
		let o = 2 ** t;
		if (a < 0 || a >= o) return Promise.resolve(null);
		i = (i % o + o) % o;
		let s = `${t}/${i}/${a}`, c = r.get(s);
		return c ? r.delete(s) : c = h(e[(i + a) % e.length].replace("{z}", String(t)).replace("{x}", String(i)).replace("{y}", String(a)), n).catch(() => null), r.set(s, c), r.size > p && r.delete(r.keys().next().value), c;
	}
	return u({
		tileSize: t.tileSize ?? 512,
		maxZoom: t.sourceMaxZoom ?? 22,
		async load(e, t, n) {
			let [r, a, o, s, c] = await Promise.all([
				i(e, t, n),
				i(e, t, n - 1),
				i(e, t, n + 1),
				i(e, t - 1, n),
				i(e, t + 1, n)
			]);
			if (!r) return null;
			let { size: l, values: u } = r, d = (e) => e && e.size === l ? e.values : null, [f, p, m, h] = [
				d(a),
				d(o),
				d(s),
				d(c)
			], g = l + 2, _ = new Float32Array(g * g);
			for (let e = -1; e <= l; e++) for (let t = -1; t <= l; t++) {
				let n = Math.min(Math.max(e, 0), l - 1), r = Math.min(Math.max(t, 0), l - 1), i = u[n * l + r];
				e === -1 && t === r && f ? i = f[(l - 1) * l + r] : e === l && t === r && p ? i = p[r] : t === -1 && e === n && m ? i = m[n * l + l - 1] : t === l && e === n && h && (i = h[n * l]), _[(e + 1) * g + t + 1] = i;
			}
			return {
				size: l,
				values: _
			};
		}
	}, t);
}
async function h(e, t) {
	let n = await fetch(e);
	if (!n.ok) return null;
	let r = await createImageBitmap(await n.blob()), i = r.width, a = new OffscreenCanvas(i, i).getContext("2d", { willReadFrequently: !0 });
	a.drawImage(r, 0, 0), r.close();
	let o = a.getImageData(0, 0, i, i).data, s = new Float32Array(i * i);
	for (let e = 0; e < s.length; e++) {
		let n = e * 4;
		s[e] = o[n + 3] === 0 ? NaN : f(t, o[n], o[n + 1], o[n + 2]);
	}
	return {
		size: i,
		values: s
	};
}
var g = new Set([
	3857,
	900913,
	3785,
	102100,
	102113
]);
function _(e) {
	let t = e.geoKeys ?? {};
	return g.has(t.ProjectedCSTypeGeoKey);
}
async function v(t, n) {
	let r = await e(t), o = await r.getImage();
	if (!_(o)) throw Error(`COG elevation model ${t} is not in EPSG:3857, which a cog:// hillshade requires`);
	let [s, c, l, d] = o.getBoundingBox(), f = o.getGDALNoData(), p = Math.abs(o.getResolution()[0]);
	return u({
		tileSize: 256,
		maxZoom: Math.max(0, Math.round(a(p))),
		async load(e, t, n, a) {
			let o = i / 2 ** e, u = o / 256, p = -40075016.68557849 / 2 + t * o - u, m = i / 2 - n * o + u, h = p + o + 2 * u, g = m - o - 2 * u, _ = [
				Math.max(p, s),
				Math.max(g, c),
				Math.min(h, l),
				Math.min(m, d)
			], v = Math.round((_[2] - _[0]) / u), y = Math.round((_[3] - _[1]) / u);
			if (v <= 0 || y <= 0) return null;
			let b = (await r.readRasters({
				bbox: _,
				width: v,
				height: y,
				samples: [0],
				resampleMethod: "nearest",
				signal: a
			}))[0], x = new Float32Array(258 * 258).fill(NaN), S = Math.round((_[0] - p) / u), C = Math.round((m - _[3]) / u);
			for (let e = 0; e < y && C + e < 258; e++) for (let t = 0; t < v && S + t < 258; t++) {
				let n = b[e * v + t];
				x[(C + e) * 258 + S + t] = n === f || !Number.isFinite(n) ? NaN : n;
			}
			return {
				size: 256,
				values: x
			};
		}
	}, n);
}
//#endregion
export { v as createCogHillshadeLayer, m as createTileHillshadeLayer };
