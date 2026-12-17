/** Codes under which files and catalogs name Web Mercator. */
const WEB_MERCATOR_CODES: ReadonlySet<string> = new Set(['EPSG:3857', 'EPSG:900913', 'EPSG:102100', 'EPSG:102113', 'EPSG:3785']);

export const isWebMercator = (crs: string): boolean => WEB_MERCATOR_CODES.has(crs.toUpperCase());
