//#region src/utils/raster-colormap.ts
var e = (e) => typeof e == "object" && !!e && !Array.isArray(e), t = (e) => typeof e == "number" && Number.isFinite(e), n = -34e37;
function r(e) {
	if (typeof e != "string") return;
	let t = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(e.trim())?.[1];
	if (!t) return;
	let [n, r, i, a = 255] = ((t.length === 3 ? [...t].map((e) => e + e).join("") : t).match(/../g) ?? []).map((e) => parseInt(e, 16));
	return [
		n,
		r,
		i,
		a
	];
}
function i(e) {
	if (Array.isArray(e)) {
		if (e.length < 3 || !e.every(t)) return;
		let n = e.slice(0, 4).map((e) => Math.round(Math.min(255, Math.max(0, e))));
		return `#${(n[3] === 255 ? n.slice(0, 3) : n).map((e) => e.toString(16).padStart(2, "0")).join("")}`;
	}
	return r(e) ? e.trim() : void 0;
}
function a(n) {
	if (!e(n) || ![
		"interpolate",
		"step",
		"match"
	].includes(n.type) || !Array.isArray(n.stops)) return;
	let r = /* @__PURE__ */ new Set(), a = [];
	for (let o of n.stops) {
		if (!e(o) || !t(o.value) || r.has(o.value)) continue;
		let n = i(o.color);
		n && (r.add(o.value), a.push({
			value: o.value,
			color: n,
			...typeof o.title == "string" && o.title.trim() ? { title: o.title.trim() } : {}
		}));
	}
	return a.sort((e, t) => e.value - t.value), a.length ? {
		type: n.type,
		stops: a.slice(0, 256)
	} : void 0;
}
function o(n) {
	let r = a(n);
	if (!(!r || !e(n))) return {
		...r,
		...Number.isInteger(n.band) && n.band > 1 ? { band: n.band } : {},
		...t(n.nodata) ? { nodata: n.nodata } : {},
		...n.stored === !0 ? { stored: !0 } : {}
	};
}
var s = [
	0,
	0,
	0,
	0
];
function c(e) {
	let t = e.stops.map((e) => e.value), n = e.stops.map((e) => r(e.color) ?? s);
	if (e.type === "match") {
		let e = new Map(t.map((e, t) => [e, n[t]])), r = new Map(t.map((e, t) => [Math.fround(e), n[t]]));
		return (t) => e.get(t) ?? r.get(t) ?? s;
	}
	let i = (e) => {
		let n = 0, r = t.length;
		for (; n < r;) {
			let i = n + r >> 1;
			t[i] <= e ? n = i + 1 : r = i;
		}
		return n - 1;
	};
	return e.type === "step" ? (e) => Number.isNaN(e) ? s : n[i(e)] ?? s : (e) => {
		if (Number.isNaN(e)) return s;
		let r = i(e);
		if (r < 0) return n[0];
		if (r === t.length - 1) return n[r];
		let a = (e - t[r]) / (t[r + 1] - t[r]);
		return n[r].map((e, t) => e + (n[r + 1][t] - e) * a);
	};
}
var l = (e) => String(Number(e.toPrecision(7)));
function u(e, t) {
	let r = e.stops[t], i = e.stops[t + 1]?.value;
	return r.title ?? (e.type === "step" ? i === void 0 ? r.value <= n ? "" : `≥ ${l(r.value)}` : r.value <= n ? `< ${l(i)}` : `${l(r.value)} – ${l(i)}` : l(r.value));
}
function d(e) {
	return e.stops.flatMap((t, n) => {
		let i = (r(t.color)?.[3] ?? 0) > 0;
		return !t.title && !i ? [] : [{
			label: u(e, n),
			color: t.color
		}];
	});
}
function f(e, t) {
	if (e.type === "interpolate") return;
	let n = e.type === "match" ? e.stops.findIndex((e) => e.value === t || Math.fround(e.value) === Math.fround(t)) : e.stops.filter((e) => e.value <= t).length - 1, i = e.stops[n];
	if (!(!i || !i.title && (e.type === "match" || !r(i.color)?.[3]))) return u(e, n) || void 0;
}
var p = {
	viridis: "440154 482878 3e4989 31688e 26828e 1f9e89 35b779 6ece58 b5de2b fde725",
	plasma: "0d0887 46039f 7201a8 9c179e bd3786 d8576b ed7953 fb9f3a fdca26 f0f921",
	inferno: "000004 1b0c41 4a0c6b 781c6d a52c60 cf4446 ed6925 fb9b06 f7d13d fcffa4",
	magma: "000004 180f3d 440f76 721f81 9e2f7f cd4071 f1605d fd9668 feca8d fcfdbf",
	cividis: "00224e 123570 3b496c 575d6d 707173 8a8678 a59c74 c3b369 e1cc55 fee838",
	gray: "000000 ffffff",
	blues: "f7fbff deebf7 c6dbef 9ecae1 6baed6 4292c6 2171b5 08519c 08306b",
	greens: "f7fcf5 e5f5e0 c7e9c0 a1d99b 74c476 41ab5d 238b45 006d2c 00441b",
	reds: "fff5f0 fee0d2 fcbba1 fc9272 fb6a4a ef3b2c cb181d a50f15 67000d",
	oranges: "fff5eb fee6ce fdd0a2 fdae6b fd8d3c f16913 d94801 a63603 7f2704",
	purples: "fcfbfd efedf5 dadaeb bcbddc 9e9ac8 807dba 6a51a3 54278f 3f007d",
	ylgn: "ffffe5 f7fcb9 d9f0a3 addd8e 78c679 41ab5d 238443 006837 004529",
	ylorbr: "ffffe5 fff7bc fee391 fec44f fe9929 ec7014 cc4c02 993404 662506",
	piyg: "8e0152 c51b7d de77ae f1b6da fde0ef f7f7f7 e6f5d0 b8e186 7fbc41 4d9221 276419",
	brbg: "543005 8c510a bf812d dfc27d f6e8c3 f5f5f5 c7eae5 80cdc1 35978f 01665e 003c30",
	ylgnbu: "ffffd9 edf8b1 c7e9b4 7fcdbb 41b6c4 1d91c0 225ea8 253494 081d58",
	ylorrd: "ffffcc ffeda0 fed976 feb24c fd8d3c fc4e2a e31a1c bd0026 800026",
	rdylgn: "a50026 d73027 f46d43 fdae61 fee08b ffffbf d9ef8b a6d96a 66bd63 1a9850 006837",
	rdylbu: "a50026 d73027 f46d43 fdae61 fee090 ffffbf e0f3f8 abd9e9 74add1 4575b4 313695",
	rdbu: "67001f b2182b d6604d f4a582 fddbc7 f7f7f7 d1e5f0 92c5de 4393c3 2166ac 053061",
	spectral: "9e0142 d53e4f f46d43 fdae61 fee08b ffffbf e6f598 abdda4 66c2a5 3288bd 5e4fa2"
};
function m(e, n, r) {
	if (!t(n) || !t(r) || n === r) return;
	let i = (e ?? "gray").toLowerCase(), o = i.endsWith("_r"), s = (p[o ? i.slice(0, -2) : i] ?? p.gray).split(" ").map((e) => `#${e}`);
	return o && s.reverse(), a({
		type: "interpolate",
		stops: s.map((e, t) => ({
			value: n + (r - n) * t / (s.length - 1),
			color: e
		}))
	});
}
var h = (e) => {
	let n = Array.isArray(e) && Array.isArray(e[0]) ? e[0] : e;
	return Array.isArray(n) && n.length === 2 && n.every(t) ? n : void 0;
};
function g(t) {
	if (t.expression !== void 0) return;
	let n = Array.isArray(t.bidx) ? t.bidx : [1];
	if (n.length !== 1) return;
	let r;
	if (e(t.colormap)) r = a({
		type: "match",
		stops: Object.entries(t.colormap).map(([e, t]) => ({
			value: Number(e),
			color: t
		}))
	});
	else if (Array.isArray(t.colormap)) {
		let e = [], n = t.colormap.filter((e) => Array.isArray(e) && !!h(e[0])).sort((e, t) => e[0][0] - t[0][0]);
		n.forEach(([[t, r], i], a) => {
			e.push({
				value: t,
				color: i
			}), n[a + 1]?.[0][0] !== r && e.push({
				value: r,
				color: "#00000000"
			});
		}), r = a({
			type: "step",
			stops: e
		});
	} else {
		let e = h(t.rescale);
		r = e && m(typeof t.colormap_name == "string" ? t.colormap_name : void 0, e[0], e[1]);
	}
	return r && o({
		...r,
		band: n[0],
		nodata: t.nodata,
		stored: !0
	});
}
var _ = (e, t) => !Array.isArray(e.assets) || e.assets.includes(t);
function v(t, n, r) {
	let i = (t, r) => Object.entries(e(t) ? t : {}).flatMap(([t, i]) => {
		let a = e(i) && _(i, n) ? r(i) : void 0;
		return a ? [{
			key: t,
			title: typeof i.title == "string" && i.title ? i.title : t,
			isDefault: i.default === !0,
			render: a
		}] : [];
	}), a = i(t["pg:renders"], (e) => o(e.colormap));
	if (a.length) return a.sort((e, t) => Number(t.isDefault) - Number(e.isDefault));
	let s = i(t.renders, g), c = Array.isArray(r.bands) && e(r.bands[0]) ? r.bands[0] : {}, l = r["classification:classes"] ?? c["classification:classes"], u = Array.isArray(l) ? o({
		type: "match",
		stops: l.filter(e).filter((e) => e.nodata !== !0 && typeof e.color_hint == "string").map((e) => ({
			value: e.value,
			color: `#${e.color_hint}`,
			title: e.title ?? e.description ?? e.name
		})),
		stored: !0
	}) : void 0;
	return [...u ? [{
		key: "classes",
		title: "Classes",
		isDefault: !0,
		render: u
	}] : [], ...s].map((e, t) => ({
		...e,
		isDefault: t === 0
	}));
}
//#endregion
export { m as a, d as i, v as n, c as o, f as r, o as t };
