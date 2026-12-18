import { r as e } from "./epsg-definitions-DThQNJNo.js";
//#region src/map/cog/cog-crs.ts
var t = new Set([
	"EPSG:3857",
	"EPSG:900913",
	"EPSG:102100",
	"EPSG:102113",
	"EPSG:3785"
]), n = (e) => t.has(e.toUpperCase()), r = (t) => n(t) || e(t) !== void 0;
//#endregion
export { n, r as t };
