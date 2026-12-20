//#region src/utils/reduced-motion.ts
function e() {
	return typeof window < "u" && typeof window.matchMedia == "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function t(t) {
	return t?.animate === !1 ? !0 : !t?.essential && e();
}
//#endregion
export { t };
