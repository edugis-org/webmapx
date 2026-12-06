/**
 * `reproject://<tile url template>#tms=<tile matrix set>&maxlevel=<id>` — raster
 * tiles published in another CRS than the map's, reprojected on the client.
 *
 * The same convention as `pmtiles://` and `cog://`: the wrapper says how the
 * address inside it is to be read. Here that is "a tile template in the grid of
 * this OGC TileMatrixSet": `{z}`, `{x}` and `{y}` inside the wrapper are the
 * *source* grid's tile matrix id, column and row, not Web Mercator ones.
 *
 * - `tms` names an OGC TileMatrixSet 2.0 — a well-known id
 *   (`NetherlandsRDNewQuad`) or the URL of a TMS JSON document, relative to the
 *   config like every other path in it.
 * - `maxlevel` is the id of the deepest tile matrix the server really holds.
 *   ArcGIS caches routinely advertise levels they never built (Luchtfoto_2006
 *   lists 17, holds 14), and an engine asked to go past the last real level
 *   fetches 404s and draws nothing; with it, the engine upscales that level.
 *
 * The data extent is not part of the url: it is the source's own `bounds`
 * (lon/lat), as for any MapLibre raster source, and it is what keeps a map
 * zoomed in elsewhere from sending a single request.
 */

export const REPROJECT_PREFIX = 'reproject://';

export interface ReprojectTarget {
    /** The source's own tile template; `{z}/{x}/{y}` address the source grid. */
    template: string;
    /** A well-known TileMatrixSet id or the URL of a TMS JSON document. */
    tms: string;
    /** Id of the deepest tile matrix with tiles; absent means the TMS's last. */
    maxLevel?: string;
}

export function isReprojectUrl(url: unknown): boolean {
    return typeof url === 'string' && url.startsWith(REPROJECT_PREFIX);
}

/** The parts of a `reproject://` url; null when it is not one or names no `tms`. */
export function parseReprojectUrl(url: unknown): ReprojectTarget | null {
    if (typeof url !== 'string' || !isReprojectUrl(url)) return null;
    const inner = url.slice(REPROJECT_PREFIX.length);
    const hash = inner.indexOf('#');
    if (hash < 0) return null;
    const template = inner.slice(0, hash);
    const params = new URLSearchParams(inner.slice(hash + 1));
    const tms = params.get('tms');
    if (!template || !tms) return null;
    const maxLevel = params.get('maxlevel') ?? undefined;
    return { template, tms, ...(maxLevel !== undefined && maxLevel !== '' ? { maxLevel } : {}) };
}

export function formatReprojectUrl(target: ReprojectTarget): string {
    const params = new URLSearchParams({ tms: target.tms });
    if (target.maxLevel !== undefined) params.set('maxlevel', target.maxLevel);
    // URLSearchParams escapes '/' and ':'; a TMS path reads better unescaped and needs no escaping in a fragment.
    const fragment = params.toString().replace(/%2F/gi, '/').replace(/%3A/gi, ':');
    return `${REPROJECT_PREFIX}${target.template}#${fragment}`;
}

/** A `tms` value that is a document address rather than a well-known id. */
export function isTileMatrixSetUrl(tms: string): boolean {
    return /[/.]/.test(tms) || /^[a-z][a-z0-9+.-]*:/i.test(tms);
}

/**
 * Applies `resolve` to both addresses inside a `reproject://` url — the tile
 * template and a TMS given as a path — so a config can name them relative to
 * itself. Anything else, including a url that does not parse, is returned as-is.
 */
export function mapReprojectUrlAddresses(url: string, resolve: (address: string) => string): string {
    const target = parseReprojectUrl(url);
    if (!target) return url;
    return formatReprojectUrl({
        ...target,
        template: resolve(target.template),
        tms: isTileMatrixSetUrl(target.tms) ? resolve(target.tms) : target.tms,
    });
}
