import { c as e, d as t, l as n, o as r, s as i, t as a } from "./tool-accent-C4JEhmBa.js";
import { _ as o, c as s, d as c, g as l, h as u, l as d, m as f, t as p, u as ee } from "./portolan-catalog-BteuAcrM.js";
import { r as m, t as h } from "./reproject-url-B0LMh2Ek.js";
//#region src/config/schema-version.ts
var g = 0;
function _(e) {
	return e == null ? "missing" : typeof e != "number" || !Number.isFinite(e) ? "invalid" : e > 0 ? "newer" : e < 0 ? "older" : "current";
}
//#endregion
//#region src/config/validator.ts
var te = new Set(["nominatim"]), v = {
	root: [
		"version",
		"baseUrl",
		"apiKeysFile",
		"project",
		"map",
		"runtimeMap",
		"layerData",
		"catalog",
		"library",
		"state",
		"ui",
		"tools",
		"stories",
		"plugins",
		"_devTools"
	],
	map: [
		"label",
		"center",
		"zoom",
		"minZoom",
		"maxZoom",
		"minPitch",
		"maxPitch",
		"type",
		"style",
		"styleUrl",
		"bearing",
		"pitch",
		"projection",
		"backgroundColor"
	],
	runtimeMap: [
		"minZoom",
		"maxZoom",
		"minPitch",
		"maxPitch",
		"maxBounds"
	],
	layerData: [
		"sources",
		"layers",
		"attributeMetadata"
	],
	catalog: [
		"label",
		"tree",
		"sources",
		"layers"
	],
	treeNode: [
		"label",
		"layerId",
		"selectionMode",
		"selectionGroup",
		"allowNone",
		"stackOrder",
		"checked",
		"expanded",
		"children",
		"separator",
		"type",
		"url",
		"allowedLayers",
		"deniedLayers",
		"tilecacheUrl",
		"load"
	],
	state: [
		"activeBackground",
		"activeLayers",
		"activeExclusiveLayers",
		"terrainEnabled"
	],
	stateLayer: [
		"id",
		"ref",
		"layerId",
		"visible",
		"timeState",
		"paint",
		"layout",
		"metadata",
		"source",
		"type"
	],
	sourceBase: [
		"id",
		"type",
		"attribution"
	],
	sourceRaster: [
		"service",
		"url",
		"tiles",
		"tileSize",
		"minzoom",
		"maxzoom",
		"bounds",
		"scheme",
		"volatile",
		"attribution",
		"layers",
		"format",
		"transparent",
		"version",
		"crs"
	],
	sourceGeojson: [
		"data",
		"attribution",
		"minzoom",
		"maxzoom",
		"bounds",
		"buffer",
		"tolerance",
		"cluster",
		"clusterRadius",
		"clusterMaxZoom",
		"lineMetrics",
		"generateId"
	],
	sourceVector: [
		"url",
		"tiles",
		"bounds",
		"scheme",
		"minzoom",
		"maxzoom",
		"attribution",
		"volatile"
	],
	sourceRasterDem: [
		"tiles",
		"url",
		"tileSize",
		"encoding",
		"maxzoom",
		"attribution"
	],
	layer: [
		"id",
		"type",
		"source",
		"source-layer",
		"sources",
		"layers",
		"url",
		"annotation",
		"fallbackLayerId",
		"singleGroup",
		"title",
		"metadata",
		"minzoom",
		"maxzoom",
		"paint",
		"layout",
		"filter",
		"featureInfoLimit"
	],
	styleLayer: [
		"id",
		"type",
		"source",
		"sourceLayer",
		"source-layer",
		"metadata",
		"minzoom",
		"maxzoom",
		"paint",
		"layout",
		"filter"
	],
	tool: [
		"enabled",
		"label",
		"icon"
	],
	toolInsetMap: [
		"enabled",
		"type",
		"position",
		"label",
		"icon",
		"zoomOffset",
		"baseScale",
		"styleUrl",
		"background"
	],
	toolInsetMapBackground: [
		"service",
		"url",
		"tiles",
		"attribution",
		"tileSize"
	],
	toolSearch: [
		"enabled",
		"type",
		"label",
		"title",
		"icon",
		"endpoint",
		"params",
		"maxResults",
		"defaultZoom",
		"marker",
		"persistOnSelect",
		"provider",
		"attribution"
	]
}, y = [
	"maplibre",
	"openlayers",
	"leaflet",
	"cesium"
], b = [
	"raster",
	"geojson",
	"vector",
	"raster-dem"
], x = [
	"xyz",
	"wms",
	"wmts"
], S = [
	"background",
	"fill",
	"line",
	"circle",
	"symbol",
	"raster",
	"fill-extrusion",
	"heatmap",
	"hillshade"
], C = ["multiple", "single"];
function w(e) {
	let t = [], n = [];
	if (!Z(e)) return t.push({
		severity: "error",
		path: "",
		message: "Configuration must be an object"
	}), {
		valid: !1,
		errors: t,
		warnings: n
	};
	let r = e;
	$(r, v.root, "", n), U(r.version, n), O(r.map, t, n), k(r.runtimeMap, t, n);
	let i = Z(r.runtimeMap) ? r.runtimeMap.maxBounds : void 0, a = Z(r.map) ? r.map.center : void 0;
	if (Array.isArray(i) && i.length === 4 && i.every((e) => typeof e == "number") && Array.isArray(a) && a.length === 2 && a.every((e) => typeof e == "number")) {
		let [e, t, r, o] = i, [s, c] = a;
		(s < e || s > r || c < t || c > o) && n.push({
			severity: "warning",
			path: "map.center",
			message: "\"center\" lies outside \"runtimeMap.maxBounds\" — the map will clamp to the bounds on load"
		});
	}
	let o = /* @__PURE__ */ new Set();
	if (r.layerData !== void 0 && ({layerIds: o} = D(r.layerData, t, n, "layerData")), r.catalog !== void 0) {
		n.push({
			severity: "warning",
			path: "catalog",
			message: "\"catalog\" is deprecated; use \"layerData\" and place tree under layerTree tool config"
		});
		let e = A(r.catalog, t, n);
		r.layerData === void 0 && (o = e.layerIds);
	}
	return r.layerData === void 0 && r.catalog === void 0 && t.push({
		severity: "error",
		path: "layerData",
		message: "Missing required \"layerData\" section"
	}), j(r.state, o, t, n), r.tools !== void 0 && H(r.tools, "tools", o, t, n), r.stories !== void 0 && X(r.stories, o, t, n), W(r.plugins, n), q(r.ui, n), {
		valid: t.length === 0,
		errors: t,
		warnings: n
	};
}
function T(e) {
	if (Array.isArray(e)) return { entries: e };
	if (!Z(e)) return null;
	let t = e, n = Object.keys(t);
	return {
		entries: n.map((e) => {
			let n = t[e];
			return Z(n) ? {
				id: e,
				...n
			} : n;
		}),
		keys: n
	};
}
function E(e, t, n) {
	return n ? `${e}.${n[t]}` : `${e}[${t}]`;
}
function D(e, t, n, r) {
	let i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Set();
	if (!Z(e)) return t.push({
		severity: "error",
		path: r,
		message: `"${r}" must be an object`
	}), {
		sourceIds: i,
		layerIds: a
	};
	let o = e;
	$(o, v.layerData, r, n);
	let s = T(o.sources);
	o.sources === void 0 ? t.push({
		severity: "error",
		path: `${r}.sources`,
		message: "Missing required \"sources\" array"
	}) : s ? M(s.entries, `${r}.sources`, i, t, n, s.keys) : t.push({
		severity: "error",
		path: `${r}.sources`,
		message: "\"sources\" must be an array, or an object keyed by source id"
	});
	let c = T(o.layers);
	return o.layers === void 0 ? t.push({
		severity: "error",
		path: `${r}.layers`,
		message: "Missing required \"layers\" array"
	}) : c ? (P(c.entries, `${r}.layers`, i, a, t, n, c.keys), c.entries.forEach((e, n) => {
		if (!Z(e)) return;
		let i = e, o = E(`${r}.layers`, n, c.keys);
		if (i.fallbackLayerId !== void 0 && typeof i.fallbackLayerId != "string") {
			t.push({
				severity: "error",
				path: `${o}.fallbackLayerId`,
				message: "\"fallbackLayerId\" must be a string"
			});
			return;
		}
		typeof i.fallbackLayerId == "string" && !a.has(i.fallbackLayerId) && t.push({
			severity: "error",
			path: `${o}.fallbackLayerId`,
			message: `Layer "${i.fallbackLayerId}" not found in layers`
		});
	})) : t.push({
		severity: "error",
		path: `${r}.layers`,
		message: "\"layers\" must be an array, or an object keyed by layer id"
	}), {
		sourceIds: i,
		layerIds: a
	};
}
function O(e, t, n) {
	if (e === void 0) {
		t.push({
			severity: "error",
			path: "map",
			message: "Missing required \"map\" section"
		});
		return;
	}
	if (!Z(e)) {
		t.push({
			severity: "error",
			path: "map",
			message: "\"map\" must be an object"
		});
		return;
	}
	let r = e;
	$(r, v.map, "map", n), r.center === void 0 ? t.push({
		severity: "error",
		path: "map.center",
		message: "Missing required \"center\""
	}) : Q(r.center) || t.push({
		severity: "error",
		path: "map.center",
		message: "\"center\" must be [longitude, latitude] array with valid values"
	}), r.zoom === void 0 ? t.push({
		severity: "error",
		path: "map.zoom",
		message: "Missing required \"zoom\""
	}) : (typeof r.zoom != "number" || r.zoom < 0 || r.zoom > 24) && t.push({
		severity: "error",
		path: "map.zoom",
		message: "\"zoom\" must be a number between 0 and 24"
	}), r.type === void 0 ? t.push({
		severity: "error",
		path: "map.type",
		message: "Missing required \"type\""
	}) : y.includes(r.type) || t.push({
		severity: "error",
		path: "map.type",
		message: `"type" must be one of: ${y.join(", ")}`
	}), r.minZoom !== void 0 && (typeof r.minZoom != "number" || r.minZoom < 0 || r.minZoom > 24) ? t.push({
		severity: "error",
		path: "map.minZoom",
		message: "\"minZoom\" must be a number between 0 and 24"
	}) : r.minZoom !== void 0 && n.push({
		severity: "warning",
		path: "map.minZoom",
		message: "\"map.minZoom\" is deprecated; use \"runtimeMap.minZoom\""
	}), r.maxZoom !== void 0 && (typeof r.maxZoom != "number" || r.maxZoom < 0 || r.maxZoom > 24) ? t.push({
		severity: "error",
		path: "map.maxZoom",
		message: "\"maxZoom\" must be a number between 0 and 24"
	}) : r.maxZoom !== void 0 && n.push({
		severity: "warning",
		path: "map.maxZoom",
		message: "\"map.maxZoom\" is deprecated; use \"runtimeMap.maxZoom\""
	}), typeof r.minZoom == "number" && typeof r.maxZoom == "number" && r.minZoom > r.maxZoom && t.push({
		severity: "error",
		path: "map.minZoom",
		message: "\"minZoom\" cannot be greater than \"maxZoom\""
	}), r.minPitch !== void 0 && (typeof r.minPitch != "number" || r.minPitch < 0 || r.minPitch > 85) ? t.push({
		severity: "error",
		path: "map.minPitch",
		message: "\"minPitch\" must be a number between 0 and 85"
	}) : r.minPitch !== void 0 && n.push({
		severity: "warning",
		path: "map.minPitch",
		message: "\"map.minPitch\" is deprecated; use \"runtimeMap.minPitch\""
	}), r.maxPitch !== void 0 && (typeof r.maxPitch != "number" || r.maxPitch < 0 || r.maxPitch > 85) ? t.push({
		severity: "error",
		path: "map.maxPitch",
		message: "\"maxPitch\" must be a number between 0 and 85"
	}) : r.maxPitch !== void 0 && n.push({
		severity: "warning",
		path: "map.maxPitch",
		message: "\"map.maxPitch\" is deprecated; use \"runtimeMap.maxPitch\""
	}), typeof r.minPitch == "number" && typeof r.maxPitch == "number" && r.minPitch > r.maxPitch && t.push({
		severity: "error",
		path: "map.minPitch",
		message: "\"minPitch\" cannot be greater than \"maxPitch\""
	});
}
function k(e, t, n) {
	let r = "runtimeMap";
	if (e === void 0) return;
	if (!Z(e)) {
		t.push({
			severity: "error",
			path: r,
			message: "\"runtimeMap\" must be an object"
		});
		return;
	}
	let i = e;
	if ($(i, v.runtimeMap, r, n), i.minZoom !== void 0 && (typeof i.minZoom != "number" || i.minZoom < 0 || i.minZoom > 24) && t.push({
		severity: "error",
		path: `${r}.minZoom`,
		message: "\"minZoom\" must be a number between 0 and 24"
	}), i.maxZoom !== void 0 && (typeof i.maxZoom != "number" || i.maxZoom < 0 || i.maxZoom > 24) && t.push({
		severity: "error",
		path: `${r}.maxZoom`,
		message: "\"maxZoom\" must be a number between 0 and 24"
	}), typeof i.minZoom == "number" && typeof i.maxZoom == "number" && i.minZoom > i.maxZoom && t.push({
		severity: "error",
		path: `${r}.minZoom`,
		message: "\"minZoom\" cannot be greater than \"maxZoom\""
	}), i.minPitch !== void 0 && (typeof i.minPitch != "number" || i.minPitch < 0 || i.minPitch > 85) && t.push({
		severity: "error",
		path: `${r}.minPitch`,
		message: "\"minPitch\" must be a number between 0 and 85"
	}), i.maxPitch !== void 0 && (typeof i.maxPitch != "number" || i.maxPitch < 0 || i.maxPitch > 85) && t.push({
		severity: "error",
		path: `${r}.maxPitch`,
		message: "\"maxPitch\" must be a number between 0 and 85"
	}), typeof i.minPitch == "number" && typeof i.maxPitch == "number" && i.minPitch > i.maxPitch && t.push({
		severity: "error",
		path: `${r}.minPitch`,
		message: "\"minPitch\" cannot be greater than \"maxPitch\""
	}), i.maxBounds !== void 0) {
		let e = i.maxBounds;
		if (!Array.isArray(e) || e.length !== 4 || e.some((e) => typeof e != "number" || !Number.isFinite(e))) t.push({
			severity: "error",
			path: `${r}.maxBounds`,
			message: "\"maxBounds\" must be [west, south, east, north] — an array of 4 numbers (lon/lat degrees)"
		});
		else {
			let [i, a, o, s] = e;
			i >= o && t.push({
				severity: "error",
				path: `${r}.maxBounds`,
				message: "\"maxBounds\" west must be less than east (antimeridian-crossing boxes are not supported)"
			}), a >= s && t.push({
				severity: "error",
				path: `${r}.maxBounds`,
				message: "\"maxBounds\" south must be less than north"
			}), (a < -90 || s > 90) && t.push({
				severity: "error",
				path: `${r}.maxBounds`,
				message: "\"maxBounds\" latitudes must be within [-90, 90]"
			}), (i < -180 || o > 180) && n.push({
				severity: "warning",
				path: `${r}.maxBounds`,
				message: "\"maxBounds\" longitudes outside [-180, 180]"
			});
		}
	}
}
function A(e, t, n) {
	let r = "catalog", i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Set();
	if (e === void 0) return t.push({
		severity: "error",
		path: r,
		message: "Missing required \"catalog\" section"
	}), {
		sourceIds: i,
		layerIds: a
	};
	if (!Z(e)) return t.push({
		severity: "error",
		path: r,
		message: "\"catalog\" must be an object"
	}), {
		sourceIds: i,
		layerIds: a
	};
	let o = e;
	return $(o, v.catalog, r, n), o.sources === void 0 ? t.push({
		severity: "error",
		path: `${r}.sources`,
		message: "Missing required \"sources\" array"
	}) : Array.isArray(o.sources) ? M(o.sources, `${r}.sources`, i, t, n) : t.push({
		severity: "error",
		path: `${r}.sources`,
		message: "\"sources\" must be an array"
	}), o.layers === void 0 ? t.push({
		severity: "error",
		path: `${r}.layers`,
		message: "Missing required \"layers\" array"
	}) : Array.isArray(o.layers) ? (P(o.layers, `${r}.layers`, i, a, t, n), o.layers.forEach((e, n) => {
		if (!Z(e)) return;
		let i = e, o = `${r}.layers[${n}]`;
		if (i.fallbackLayerId !== void 0 && typeof i.fallbackLayerId != "string") {
			t.push({
				severity: "error",
				path: `${o}.fallbackLayerId`,
				message: "\"fallbackLayerId\" must be a string"
			});
			return;
		}
		typeof i.fallbackLayerId == "string" && !a.has(i.fallbackLayerId) && t.push({
			severity: "error",
			path: `${o}.fallbackLayerId`,
			message: `Layer "${i.fallbackLayerId}" not found in layers`
		});
	})) : t.push({
		severity: "error",
		path: `${r}.layers`,
		message: "\"layers\" must be an array"
	}), o.tree === void 0 ? t.push({
		severity: "error",
		path: `${r}.tree`,
		message: "Missing required \"tree\" array"
	}) : Array.isArray(o.tree) ? I(o.tree, `${r}.tree`, a, t, n) : t.push({
		severity: "error",
		path: `${r}.tree`,
		message: "\"tree\" must be an array"
	}), {
		sourceIds: i,
		layerIds: a
	};
}
function j(e, t, n, r) {
	let i = "state";
	if (e === void 0) return;
	if (!Z(e)) {
		n.push({
			severity: "error",
			path: i,
			message: "\"state\" must be an object"
		});
		return;
	}
	let a = e;
	$(a, v.state, i, r), a.activeBackground !== void 0 && typeof a.activeBackground != "string" && n.push({
		severity: "error",
		path: `${i}.activeBackground`,
		message: "\"activeBackground\" must be a string"
	}), a.activeLayers === void 0 || (Array.isArray(a.activeLayers) ? a.activeLayers.forEach((e, a) => {
		let o = `${i}.activeLayers[${a}]`;
		if (typeof e == "string") {
			t.has(e) || n.push({
				severity: "error",
				path: o,
				message: `Layer "${e}" not found in layers`
			});
			return;
		}
		if (!Z(e)) {
			n.push({
				severity: "error",
				path: o,
				message: "Active layer entry must be a string ref or object"
			});
			return;
		}
		let s = e;
		$(s, v.stateLayer, o, r);
		let c = typeof s.ref == "string" ? s.ref : typeof s.layerId == "string" ? s.layerId : null;
		c && !t.has(c) && n.push({
			severity: "error",
			path: `${o}.ref`,
			message: `Layer "${c}" not found in layers`
		}), s.visible !== void 0 && typeof s.visible != "boolean" && n.push({
			severity: "error",
			path: `${o}.visible`,
			message: "\"visible\" must be a boolean"
		});
	}) : n.push({
		severity: "error",
		path: `${i}.activeLayers`,
		message: "\"activeLayers\" must be an array"
	})), a.activeExclusiveLayers !== void 0 && (Z(a.activeExclusiveLayers) ? Object.entries(a.activeExclusiveLayers).forEach(([e, r]) => {
		let a = `${i}.activeExclusiveLayers.${e}`;
		if (typeof r != "string" || r.length === 0) {
			n.push({
				severity: "error",
				path: a,
				message: "Exclusive group value must be a non-empty layer id string"
			});
			return;
		}
		t.has(r) || n.push({
			severity: "error",
			path: a,
			message: `Layer "${r}" not found in layers`
		});
	}) : n.push({
		severity: "error",
		path: `${i}.activeExclusiveLayers`,
		message: "\"activeExclusiveLayers\" must be an object"
	}));
}
function M(e, t, n, r, i, a) {
	e.forEach((e, o) => {
		let s = E(t, o, a);
		if (!Z(e)) {
			r.push({
				severity: "error",
				path: s,
				message: "Source must be an object"
			});
			return;
		}
		let c = e;
		if (typeof c.id != "string" || c.id.length === 0 ? r.push({
			severity: "error",
			path: `${s}.id`,
			message: "Source must have a non-empty string \"id\""
		}) : (n.has(c.id) && r.push({
			severity: "error",
			path: `${s}.id`,
			message: `Duplicate source ID: "${c.id}"`
		}), n.add(c.id)), !b.includes(c.type)) {
			r.push({
				severity: "error",
				path: `${s}.type`,
				message: `Source "type" must be one of: ${b.join(", ")}`
			});
			return;
		}
		let l = [...v.sourceBase];
		if (c.type === "raster") {
			l.push(...v.sourceRaster);
			let e = typeof c.url == "string" && c.url.length > 0, t = (e) => Array.isArray(e) && e.length > 0 && e.every((e) => typeof e == "string" && e.length > 0), n = t(c.url), a = t(c.tiles);
			!e && !n && !a && r.push({
				severity: "error",
				path: `${s}.url`,
				message: "Raster source requires a non-empty \"url\" (string or string array) or \"tiles\" array"
			}), N(c, s, r, i), c.service !== void 0 && !x.includes(c.service) && r.push({
				severity: "error",
				path: `${s}.service`,
				message: `Raster "service" must be one of: ${x.join(", ")}`
			}), c.tileSize !== void 0 && (typeof c.tileSize != "number" || c.tileSize <= 0) && r.push({
				severity: "error",
				path: `${s}.tileSize`,
				message: "\"tileSize\" must be a positive number"
			}), c.minZoom !== void 0 && r.push({
				severity: "error",
				path: `${s}.minZoom`,
				message: "\"minZoom\" is not supported; use \"minzoom\" (Mapbox/MapLibre style spec)"
			}), c.maxZoom !== void 0 && r.push({
				severity: "error",
				path: `${s}.maxZoom`,
				message: "\"maxZoom\" is not supported; use \"maxzoom\" (Mapbox/MapLibre style spec)"
			});
			let o = c.minzoom, u = c.maxzoom;
			o !== void 0 && (typeof o != "number" || o > 24) && r.push({
				severity: "error",
				path: `${s}.minzoom`,
				message: "\"minzoom\" must be a number not greater than 24"
			}), u !== void 0 && (typeof u != "number" || u < 0 || u > 24) && r.push({
				severity: "error",
				path: `${s}.maxzoom`,
				message: "\"maxzoom\" must be a number between 0 and 24"
			}), typeof o == "number" && typeof u == "number" && o > u && r.push({
				severity: "error",
				path: `${s}.minzoom`,
				message: "\"minzoom\" cannot be greater than \"maxzoom\""
			});
		} else if (c.type === "geojson") l.push(...v.sourceGeojson), c.data === void 0 ? r.push({
			severity: "error",
			path: `${s}.data`,
			message: "GeoJSON source requires \"data\""
		}) : typeof c.data != "string" && !Z(c.data) && r.push({
			severity: "error",
			path: `${s}.data`,
			message: "\"data\" must be a URL string or GeoJSON object"
		});
		else if (c.type === "vector") {
			l.push(...v.sourceVector);
			let e = typeof c.url == "string" && c.url.length > 0, t = Array.isArray(c.tiles) && c.tiles.length > 0;
			!e && !t && r.push({
				severity: "error",
				path: `${s}.url`,
				message: "Vector source requires a \"url\" or \"tiles\""
			});
		} else if (c.type === "raster-dem") {
			l.push(...v.sourceRasterDem);
			let e = Array.isArray(c.tiles) && c.tiles.length > 0 && c.tiles.every((e) => typeof e == "string" && e.length > 0), t = typeof c.url == "string" && c.url.length > 0;
			!e && !t && r.push({
				severity: "error",
				path: `${s}.tiles`,
				message: "Raster-dem source requires a non-empty \"tiles\" string array or a \"url\""
			});
		}
		$(c, l, s, i);
		let u = typeof c.url == "string" && c.url.startsWith("portolan://");
		c.attribution === void 0 && !u && i.push({
			severity: "warning",
			path: s,
			message: "Source is missing \"attribution\""
		});
	});
}
function N(e, t, n, r) {
	let i = [...new Set([e.url, e.tiles].flatMap((e) => Array.isArray(e) ? e : [e]))].filter((e) => h(e));
	if (i.length !== 0) {
		for (let e of i) {
			let r = m(e);
			r ? (!/\{z\}/.test(r.template) || !/\{x\}/.test(r.template) || !/\{y\}/.test(r.template)) && n.push({
				severity: "error",
				path: `${t}.tiles`,
				message: `The tile url inside "${e}" needs {z}, {x} and {y} (in the source grid)`
			}) : n.push({
				severity: "error",
				path: `${t}.tiles`,
				message: `"${e}" must name its tile matrix set: reproject://<tile url>#tms=<TileMatrixSet id or url>[&maxlevel=<id>]`
			});
		}
		i.length > 1 && r.push({
			severity: "warning",
			path: `${t}.tiles`,
			message: "Only the first reproject:// url is used"
		}), e.bounds === void 0 && r.push({
			severity: "warning",
			path: `${t}.bounds`,
			message: "A reproject:// source without \"bounds\" requests tiles for every view, also where it has no data"
		});
	}
}
function P(e, t, n, r, i, a, o) {
	e.forEach((e, s) => {
		let c = E(t, s, o);
		if (!Z(e)) {
			i.push({
				severity: "error",
				path: c,
				message: "Layer must be an object"
			});
			return;
		}
		let l = e;
		$(l, l.type === "style" ? [
			...v.layer,
			"attribution",
			"version"
		] : v.layer, c, a), typeof l.id != "string" || l.id.length === 0 ? i.push({
			severity: "error",
			path: `${c}.id`,
			message: "Layer must have a non-empty string \"id\""
		}) : (r.has(l.id) && i.push({
			severity: "error",
			path: `${c}.id`,
			message: `Duplicate layer ID: "${l.id}"`
		}), r.add(l.id));
		let u = l.type;
		if (u === "allmaps") (typeof l.annotation != "string" || l.annotation.length === 0) && i.push({
			severity: "error",
			path: `${c}.annotation`,
			message: "Allmaps layer must have an \"annotation\" URL"
		});
		else if (u === "style") {
			if (Array.isArray(l.layers) && l.layers.length > 0) {
				let e = Z(l.sources) ? Object.keys(l.sources) : [], t = e.length > 0 ? new Set([...n, ...e]) : n;
				F(l.layers, `${c}.layers`, t, i, a);
			}
		} else typeof u == "string" && S.includes(u) ? typeof l.source != "string" && u !== "background" && a.push({
			severity: "warning",
			path: `${c}.source`,
			message: "Standard layer should have a \"source\""
		}) : u !== void 0 && i.push({
			severity: "error",
			path: `${c}.type`,
			message: `Unknown layer type: "${u}"`
		});
	});
}
function F(e, t, n, r, i) {
	e.forEach((e, a) => {
		let o = `${t}[${a}]`;
		if (!Z(e)) {
			r.push({
				severity: "error",
				path: o,
				message: "Style layer must be an object"
			});
			return;
		}
		let s = e;
		$(s, v.styleLayer, o, i), s.minZoom !== void 0 && r.push({
			severity: "error",
			path: `${o}.minZoom`,
			message: "\"minZoom\" is not supported; use \"minzoom\" (Mapbox/MapLibre style spec)"
		}), s.maxZoom !== void 0 && r.push({
			severity: "error",
			path: `${o}.maxZoom`,
			message: "\"maxZoom\" is not supported; use \"maxzoom\" (Mapbox/MapLibre style spec)"
		}), S.includes(s.type) || r.push({
			severity: "error",
			path: `${o}.type`,
			message: `Style layer "type" must be one of: ${S.join(", ")}`
		}), s.type !== "background" && (typeof s.source != "string" || s.source.length === 0 ? r.push({
			severity: "error",
			path: `${o}.source`,
			message: "Style layer must have a \"source\""
		}) : n.has(s.source) || r.push({
			severity: "error",
			path: `${o}.source`,
			message: `Source "${s.source}" not found in sources`
		}), s.minzoom !== void 0 && (typeof s.minzoom != "number" || s.minzoom > 24) && r.push({
			severity: "error",
			path: `${o}.minzoom`,
			message: "\"minzoom\" must be a number not greater than 24"
		}), s.maxzoom !== void 0 && (typeof s.maxzoom != "number" || s.maxzoom < 0 || s.maxzoom > 24) && r.push({
			severity: "error",
			path: `${o}.maxzoom`,
			message: "\"maxzoom\" must be a number between 0 and 24"
		}));
	});
}
function I(e, t, n, r, i) {
	e.forEach((e, a) => {
		V(e, `${t}[${a}]`, n, r, i);
	});
}
var L = [
	"getcapabilities",
	"capabilities",
	"portolan"
], R = [
	"url",
	"allowedLayers",
	"deniedLayers",
	"tilecacheUrl",
	"load"
];
function z(e) {
	return typeof e == "string" || Array.isArray(e) && e.every((e) => typeof e == "string");
}
function B(e, t, n, r) {
	if (e.type === void 0) return R.filter((t) => e[t] !== void 0).forEach((e) => {
		r.push({
			severity: "warning",
			path: `${t}.${e}`,
			message: `"${e}" only applies to a node with "type": ${e === "load" ? "\"portolan\"" : e === "tilecacheUrl" ? "\"getcapabilities\"" : "\"getcapabilities\" or \"portolan\""}`
		});
	}), !1;
	if (!L.includes(e.type)) return n.push({
		severity: "error",
		path: `${t}.type`,
		message: `Tree node "type" must be one of: ${L.join(", ")}`
	}), !1;
	let i = e.type === "portolan";
	(typeof e.url != "string" || e.url.length === 0) && n.push({
		severity: "error",
		path: `${t}.url`,
		message: i ? "A portolan node needs the \"url\" of a catalog.json (of a library, or of a folder in it)" : "A getcapabilities node needs a WMS GetCapabilities \"url\""
	}), i && e.load !== void 0 && !p.includes(e.load) && n.push({
		severity: "error",
		path: `${t}.load`,
		message: `"load" must be one of: ${p.join(", ")}`
	});
	let a = i ? "tilecacheUrl" : "load";
	return e[a] !== void 0 && r.push({
		severity: "warning",
		path: `${t}.${a}`,
		message: `"${a}" does nothing on a ${e.type} node`
	}), [
		"allowedLayers",
		"deniedLayers",
		"tilecacheUrl"
	].forEach((r) => {
		e[r] !== void 0 && !z(e[r]) && n.push({
			severity: "error",
			path: `${t}.${r}`,
			message: `"${r}" must be a string (comma-separated) or an array of strings`
		});
	}), (e.layerId !== void 0 || e.children !== void 0) && r.push({
		severity: "warning",
		path: t,
		message: `A ${e.type} node takes its layers from "url"; "layerId" and "children" are ignored`
	}), !0;
}
function V(e, t, n, r, i) {
	if (!Z(e)) {
		r.push({
			severity: "error",
			path: t,
			message: "Tree node must be an object"
		});
		return;
	}
	let a = e;
	if ($(a, v.treeNode, t, i), a.separator === !0) {
		(typeof a.label != "string" || a.label.length === 0) && r.push({
			severity: "error",
			path: `${t}.label`,
			message: "Separator node must have a non-empty \"label\""
		});
		return;
	}
	let o = B(a, t, r, i);
	!(typeof a.layerId == "string" && a.layerId.length > 0) && !o && (typeof a.label != "string" || a.label.length === 0) && r.push({
		severity: "error",
		path: `${t}.label`,
		message: "Tree node must have a non-empty \"label\""
	});
	let s = a.layerId !== void 0, c = a.children !== void 0;
	s && c && i.push({
		severity: "warning",
		path: t,
		message: "Tree node has both \"layerId\" and \"children\" - consider separating leaf and group nodes"
	}), s && (typeof a.layerId == "string" ? n.has(a.layerId) || r.push({
		severity: "error",
		path: `${t}.layerId`,
		message: `Layer "${a.layerId}" not found in layers`
	}) : r.push({
		severity: "error",
		path: `${t}.layerId`,
		message: "\"layerId\" must be a string"
	})), c && (Array.isArray(a.children) ? a.children.forEach((e, a) => {
		V(e, `${t}.children[${a}]`, n, r, i);
	}) : r.push({
		severity: "error",
		path: `${t}.children`,
		message: "\"children\" must be an array"
	})), a.checked !== void 0 && typeof a.checked != "boolean" && r.push({
		severity: "error",
		path: `${t}.checked`,
		message: "\"checked\" must be a boolean"
	}), a.expanded !== void 0 && typeof a.expanded != "boolean" && r.push({
		severity: "error",
		path: `${t}.expanded`,
		message: "\"expanded\" must be a boolean"
	}), a.selectionMode !== void 0 && !C.includes(a.selectionMode) && r.push({
		severity: "error",
		path: `${t}.selectionMode`,
		message: `"selectionMode" must be one of: ${C.join(", ")}`
	}), a.selectionGroup !== void 0 && typeof a.selectionGroup != "string" && r.push({
		severity: "error",
		path: `${t}.selectionGroup`,
		message: "\"selectionGroup\" must be a string"
	}), a.allowNone !== void 0 && typeof a.allowNone != "boolean" && r.push({
		severity: "error",
		path: `${t}.allowNone`,
		message: "\"allowNone\" must be a boolean"
	}), a.stackOrder !== void 0 && (typeof a.stackOrder != "number" || !Number.isFinite(a.stackOrder)) && r.push({
		severity: "error",
		path: `${t}.stackOrder`,
		message: "\"stackOrder\" must be a finite number"
	}), a.selectionMode === "single" && !c && i.push({
		severity: "warning",
		path: `${t}.selectionMode`,
		message: "\"selectionMode: single\" is typically used on group nodes with children"
	}), a.allowNone !== void 0 && a.selectionMode !== "single" && i.push({
		severity: "warning",
		path: `${t}.allowNone`,
		message: "\"allowNone\" only applies when \"selectionMode\" is \"single\""
	});
}
function H(e, t, n, r, i) {
	if (!Z(e)) {
		i.push({
			severity: "warning",
			path: t,
			message: "\"tools\" should be an object"
		});
		return;
	}
	Object.entries(e).forEach(([e, a]) => {
		let o = `${t}.${e}`;
		if (!Z(a)) {
			i.push({
				severity: "warning",
				path: o,
				message: "Tool config should be an object"
			});
			return;
		}
		let s = a;
		if (s.enabled === void 0 ? i.push({
			severity: "warning",
			path: o,
			message: "Tool config is missing \"enabled\" property"
		}) : typeof s.enabled != "boolean" && i.push({
			severity: "warning",
			path: `${o}.enabled`,
			message: "\"enabled\" should be a boolean"
		}), J(s, o, i), s.type === "toolbar" ? (s.labels !== void 0 && typeof s.labels != "boolean" && i.push({
			severity: "warning",
			path: `${o}.labels`,
			message: "\"labels\" should be true or false"
		}), K(s.items, `${o}.items`, i)) : G(e, o, "section", i), Array.isArray(s.items) && s.items.forEach((e, t) => {
			if (!Z(e)) return;
			let a = `${o}.items[${t}]`, s = e;
			if (J(s, a, i), s.type === "layerTree") {
				if (s.catalog !== void 0 && i.push({
					severity: "warning",
					path: `${a}.catalog`,
					message: "\"catalog\" reference is deprecated; embed \"tree\" in this layerTree tool item"
				}), s.tree === void 0) {
					i.push({
						severity: "warning",
						path: `${a}.tree`,
						message: "LayerTree tool item should define a \"tree\" array"
					});
					return;
				}
				if (!Array.isArray(s.tree)) {
					r.push({
						severity: "error",
						path: `${a}.tree`,
						message: "\"tree\" must be an array"
					});
					return;
				}
				I(s.tree, `${a}.tree`, n, r, i);
			}
		}), e === "search" && ($(s, v.toolSearch, o, i), s.provider !== void 0 && (typeof s.provider == "string" ? te.has(s.provider.toLowerCase()) || i.push({
			severity: "warning",
			path: `${o}.provider`,
			message: `Unknown search provider "${s.provider}"`
		}) : i.push({
			severity: "warning",
			path: `${o}.provider`,
			message: "\"provider\" should be a string"
		})), s.attribution !== void 0 && typeof s.attribution != "string" && i.push({
			severity: "warning",
			path: `${o}.attribution`,
			message: "\"attribution\" should be a string"
		})), e === "insetMap" && ($(s, v.toolInsetMap, o, i), s.zoomOffset !== void 0 && (typeof s.zoomOffset != "number" || !Number.isFinite(s.zoomOffset)) && i.push({
			severity: "warning",
			path: `${o}.zoomOffset`,
			message: "\"zoomOffset\" should be a finite number"
		}), s.baseScale !== void 0 && (typeof s.baseScale != "number" || !Number.isFinite(s.baseScale) || s.baseScale <= 0) && i.push({
			severity: "warning",
			path: `${o}.baseScale`,
			message: "\"baseScale\" should be a positive finite number"
		}), s.styleUrl !== void 0 && typeof s.styleUrl != "string" && i.push({
			severity: "warning",
			path: `${o}.styleUrl`,
			message: "\"styleUrl\" should be a string"
		}), s.background !== void 0)) if (!Z(s.background)) i.push({
			severity: "warning",
			path: `${o}.background`,
			message: "\"background\" should be an object"
		});
		else {
			let e = s.background;
			$(e, v.toolInsetMapBackground, `${o}.background`, i), e.service !== "xyz" && i.push({
				severity: "warning",
				path: `${o}.background.service`,
				message: "Only \"xyz\" background service is currently supported"
			});
			let t = typeof e.url == "string" && e.url.length > 0, n = Array.isArray(e.tiles) && e.tiles.length > 0 && e.tiles.every((e) => typeof e == "string" && e.length > 0);
			!t && !n && i.push({
				severity: "warning",
				path: `${o}.background`,
				message: "Provide either \"url\" or non-empty string array \"tiles\""
			}), e.url !== void 0 && (typeof e.url != "string" || e.url.length === 0) && i.push({
				severity: "warning",
				path: `${o}.background.url`,
				message: "\"url\" should be a non-empty string when provided"
			}), e.tiles !== void 0 && !n && i.push({
				severity: "warning",
				path: `${o}.background.tiles`,
				message: "\"tiles\" should be a non-empty string array when provided"
			}), e.attribution !== void 0 && typeof e.attribution != "string" && i.push({
				severity: "warning",
				path: `${o}.background.attribution`,
				message: "\"attribution\" should be a string"
			}), e.tileSize !== void 0 && (typeof e.tileSize != "number" || !Number.isFinite(e.tileSize) || e.tileSize <= 0) && i.push({
				severity: "warning",
				path: `${o}.background.tileSize`,
				message: "\"tileSize\" should be a positive finite number"
			});
		}
	});
}
function U(e, t) {
	let n = _(e);
	if (n === "invalid") {
		t.push({
			severity: "warning",
			path: "version",
			message: `"version" should be a number; found ${typeof e}`
		});
		return;
	}
	n === "newer" && t.push({
		severity: "warning",
		path: "version",
		message: `This config declares schema version ${String(e)}, but this build of webmapx reads version 0 — anything newer will be ignored, and the map may be missing features the config asks for`
	});
}
function W(e, t) {
	if (e !== void 0) {
		if (!Array.isArray(e)) {
			t.push({
				severity: "warning",
				path: "plugins",
				message: "\"plugins\" should be an array of module URLs"
			});
			return;
		}
		if (e.forEach((e, n) => {
			(typeof e != "string" || !e.trim()) && t.push({
				severity: "warning",
				path: `plugins[${n}]`,
				message: "A plugin should be a non-empty module URL"
			});
		}), e.length !== 0) for (let e of t) e.message.startsWith("Unknown tool \"") && (e.message += " (or it comes from a plugin that has not been loaded)");
	}
}
function G(i, a, o, s) {
	let c = t(i), l = n[c] !== void 0, u = r[c] !== void 0, d = !l && !u && e.has(c);
	if (!(l || d) && !(o === "section" && u)) {
		if (o === "item" && u) {
			s.push({
				severity: "warning",
				path: a,
				message: `"${i}" is a standalone map control, so it needs its own "tools" section rather than a toolbar item — it will not appear`
			});
			return;
		}
		s.push({
			severity: "warning",
			path: a,
			message: `Unknown tool "${i}" — either a typo, or a tool this version of webmapx does not have; it will be skipped`
		});
	}
}
function K(e, n, r) {
	Array.isArray(e) && e.forEach((e, o) => {
		if (!Z(e)) return;
		let s = `${n}[${o}]`, c = e, l = c.type;
		if (l === void 0) {
			r.push({
				severity: "warning",
				path: `${s}.type`,
				message: "Toolbar item is missing \"type\", which is what decides the tool it builds — it will be skipped"
			});
			return;
		}
		if (typeof l != "string") {
			r.push({
				severity: "warning",
				path: `${s}.type`,
				message: "\"type\" should be a string"
			});
			return;
		}
		if (c.color !== void 0 && (typeof c.color != "string" || c.color.trim() === "") && r.push({
			severity: "warning",
			path: `${s}.color`,
			message: `"color" should be a palette name (${a.join(", ")}) or a CSS colour — the default colour is used instead`
		}), i.has(t(l))) {
			K(c.items, `${s}.items`, r);
			return;
		}
		G(l, `${s}.type`, "item", r);
	});
}
function q(e, t) {
	if (e === void 0) return;
	if (!Z(e)) {
		t.push({
			severity: "warning",
			path: "ui",
			message: "\"ui\" should be an object, e.g. { \"style\": \"classroom\", \"theme\": \"auto\" }"
		});
		return;
	}
	let n = e;
	$(n, [
		"style",
		"theme",
		"palette",
		"font"
	], "ui", t), n.palette !== void 0 && !u(n.palette) && t.push({
		severity: "warning",
		path: "ui.palette",
		message: `Unknown palette ${JSON.stringify(n.palette)}; expected one of ${d.join(", ")} — "default" is used instead`
	}), n.font !== void 0 && !f(n.font) && t.push({
		severity: "warning",
		path: "ui.font",
		message: `Unknown font ${JSON.stringify(n.font)}; expected one of ${s.join(", ")} — the style's own font is used instead`
	}), n.style !== void 0 && !l(n.style) && t.push({
		severity: "warning",
		path: "ui.style",
		message: `Unknown style ${JSON.stringify(n.style)}; expected one of ${ee.join(", ")} — "atlas" is used instead`
	}), n.theme !== void 0 && !o(n.theme) && t.push({
		severity: "warning",
		path: "ui.theme",
		message: `Unknown theme ${JSON.stringify(n.theme)}; expected one of ${c.join(", ")} — "auto" is used instead`
	});
}
function J(e, t, n) {
	e.label !== void 0 && typeof e.label != "string" && n.push({
		severity: "warning",
		path: `${t}.label`,
		message: "\"label\" should be a string"
	}), e.title !== void 0 && typeof e.title != "string" && n.push({
		severity: "warning",
		path: `${t}.title`,
		message: "\"title\" should be a string"
	}), Y(e.icon, `${t}.icon`, n);
}
function Y(e, t, n) {
	if (e === void 0) return;
	if (typeof e == "string") {
		e.trim().length === 0 && n.push({
			severity: "warning",
			path: t,
			message: "\"icon\" should not be an empty string"
		});
		return;
	}
	if (!Z(e)) {
		n.push({
			severity: "warning",
			path: t,
			message: "\"icon\" should be a string or an object with \"name\", \"library\", or \"src\""
		});
		return;
	}
	let r = e;
	r.name !== void 0 && typeof r.name != "string" && n.push({
		severity: "warning",
		path: `${t}.name`,
		message: "\"name\" should be a string"
	}), r.library !== void 0 && typeof r.library != "string" && n.push({
		severity: "warning",
		path: `${t}.library`,
		message: "\"library\" should be a string"
	}), r.src !== void 0 && typeof r.src != "string" && n.push({
		severity: "warning",
		path: `${t}.src`,
		message: "\"src\" should be a string"
	}), r.name === void 0 && r.src === void 0 && n.push({
		severity: "warning",
		path: t,
		message: "\"icon\" object should define either \"name\" or \"src\""
	});
}
function X(e, t, n, r) {
	let i = "stories";
	if (!Z(e)) {
		n.push({
			severity: "error",
			path: i,
			message: "\"stories\" must be an object"
		});
		return;
	}
	if (!Array.isArray(e.stories)) {
		n.push({
			severity: "error",
			path: `${i}.stories`,
			message: "\"stories.stories\" must be an array"
		});
		return;
	}
	e.stories.forEach((e, a) => {
		let o = `${i}.stories[${a}]`;
		if (!Z(e)) {
			n.push({
				severity: "error",
				path: o,
				message: "Story entry must be an object"
			});
			return;
		}
		if ((typeof e.name != "string" || e.name.length === 0) && n.push({
			severity: "error",
			path: `${o}.name`,
			message: "\"name\" must be a non-empty string"
		}), !Array.isArray(e.chapters)) {
			n.push({
				severity: "error",
				path: `${o}.chapters`,
				message: "\"chapters\" must be an array"
			});
			return;
		}
		e.chapters.forEach((e, i) => {
			let a = `${o}.chapters[${i}]`;
			if (!Z(e)) {
				n.push({
					severity: "error",
					path: a,
					message: "Chapter entry must be an object"
				});
				return;
			}
			if ((typeof e.id != "string" || e.id.length === 0) && n.push({
				severity: "error",
				path: `${a}.id`,
				message: "\"id\" must be a non-empty string"
			}), !Array.isArray(e.steps)) {
				n.push({
					severity: "error",
					path: `${a}.steps`,
					message: "\"steps\" must be an array"
				});
				return;
			}
			e.steps.forEach((e, i) => {
				let o = `${a}.steps[${i}]`;
				if (!Z(e)) {
					n.push({
						severity: "error",
						path: o,
						message: "Step entry must be an object"
					});
					return;
				}
				e.html !== void 0 && e.htmlUrl !== void 0 && r.push({
					severity: "warning",
					path: o,
					message: "\"html\" and \"htmlUrl\" are both set; \"htmlUrl\" takes precedence"
				});
				let s = e.state;
				if (!Z(s)) {
					n.push({
						severity: "error",
						path: `${o}.state`,
						message: "\"state\" must be an object"
					});
					return;
				}
				Array.isArray(s.layers) ? s.layers.forEach((e) => {
					typeof e == "string" && !t.has(e) && r.push({
						severity: "warning",
						path: `${o}.state.layers`,
						message: `Layer "${e}" not found in layers`
					});
				}) : n.push({
					severity: "error",
					path: `${o}.state.layers`,
					message: "\"state.layers\" must be an array of layer ids"
				});
				let c = s.view;
				(!Z(c) || !Q(c.center) || typeof c.zoom != "number") && n.push({
					severity: "error",
					path: `${o}.state.view`,
					message: "\"state.view\" must be { center: [lng, lat], zoom, bearing?, pitch? }"
				});
			});
		});
	});
}
function Z(e) {
	return typeof e == "object" && !!e && !Array.isArray(e);
}
function Q(e) {
	if (!Array.isArray(e) || e.length !== 2) return !1;
	let [t, n] = e;
	return typeof t == "number" && typeof n == "number" && t >= -180 && t <= 180 && n >= -90 && n <= 90;
}
function $(e, t, n, r) {
	Object.keys(e).forEach((e) => {
		t.includes(e) || r.push({
			severity: "warning",
			path: n ? `${n}.${e}` : e,
			message: `Unknown key "${e}"`
		});
	});
}
//#endregion
export { g as n, _ as r, w as t };
