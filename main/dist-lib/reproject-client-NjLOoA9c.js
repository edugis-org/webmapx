//#region src/map/reproject/reproject-client.ts
var e = Math.max(1, Math.min(4, Math.floor((globalThis.navigator?.hardwareConcurrency ?? 4) / 2))), t = null, n = /* @__PURE__ */ new Map(), r = 1;
function i() {
	return t ||= Array.from({ length: e }, () => {
		let e = new Worker(new URL(
			/* @vite-ignore */
			"" + new URL("assets/reproject.worker-BAxrBAUO.js", import.meta.url).href,
			"" + import.meta.url
		), { type: "module" });
		return e.onmessage = (e) => {
			let t = n.get(e.data.id);
			t && (n.delete(e.data.id), e.data.error === void 0 ? t.resolve(e.data.bitmap ?? null) : t.reject(Error(e.data.error)));
		}, e.onerror = (t) => {
			for (let [r, i] of n) i.worker === e && (n.delete(r), i.reject(/* @__PURE__ */ Error(`reproject worker failed: ${t.message}`)));
		}, e;
	}), t;
}
function a(e, t, a, o, s, c) {
	let l = i(), u = l[((a >> 1) * 31 + (o >> 1) + t * 17) % l.length], d = r++;
	return new Promise((r, i) => {
		if (c?.aborted) {
			i(new DOMException("Tile request aborted", "AbortError"));
			return;
		}
		n.set(d, {
			worker: u,
			resolve: r,
			reject: i
		}), c?.addEventListener("abort", () => {
			n.delete(d) && (u.postMessage({
				type: "cancel",
				id: d
			}), i(new DOMException("Tile request aborted", "AbortError")));
		}, { once: !0 }), u.postMessage({
			type: "tile",
			id: d,
			spec: e,
			z: t,
			x: a,
			y: o,
			tileSize: s
		});
	});
}
//#endregion
export { a as t };
