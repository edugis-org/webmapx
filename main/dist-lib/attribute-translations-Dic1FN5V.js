//#region src/utils/attribute-translations.ts
function e(e, t) {
	let n = (typeof e == "string" ? t?.[e] : e)?.translations, r = /* @__PURE__ */ new Map();
	if (!Array.isArray(n)) return r;
	for (let e of n) {
		let t = e?.name;
		if (typeof t != "string" || t.length === 0) continue;
		let n = e;
		r.set(t, {
			label: typeof n.translation == "string" && n.translation.length > 0 ? n.translation : t,
			unit: typeof n.unit == "string" ? n.unit : "",
			...typeof n.maxvalue == "number" ? { maxvalue: n.maxvalue } : {},
			...Array.isArray(n.valuemap) ? { valuemap: n.valuemap } : {}
		});
	}
	return r;
}
function t(e, t) {
	let n = t?.get(e)?.label;
	return n && n !== e ? `${n} (${e})` : e;
}
//#endregion
export { e as n, t };
