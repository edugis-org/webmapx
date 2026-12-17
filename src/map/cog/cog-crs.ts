import { epsgDefinition } from '../../utils/epsg-definitions';

/** Codes under which files and catalogs name Web Mercator. */
const WEB_MERCATOR_CODES: ReadonlySet<string> = new Set(['EPSG:3857', 'EPSG:900913', 'EPSG:102100', 'EPSG:102113', 'EPSG:3785']);

export const isWebMercator = (crs: string): boolean => WEB_MERCATOR_CODES.has(crs.toUpperCase());

/** Whether a COG in this CRS can be placed on the map at all. */
export const isKnownCrs = (crs: string): boolean => isWebMercator(crs) || epsgDefinition(crs) !== undefined;
