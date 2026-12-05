/**
 * OGC Two Dimensional Tile Matrix Set 2.0 (OGC 17-083r4), read into the shape
 * every engine needs to address a source grid: CRS, origin, resolutions, tile
 * size and the id each level is requested by.
 *
 * A TileMatrixSet is used rather than a home-grown grid description because it
 * is the standard every tile server already publishes in (WMTS capabilities,
 * OGC API Tiles), so a config can point at the publisher's own document.
 *
 * Deliberately *not* assumed: that two grids in one CRS are the same grid.
 * ArcGIS publishes RD tiles at 96 dpi (level 0 = 3251.2065 m/px) where OGC's
 * NetherlandsRDNewQuad uses the standard 0.28 mm pixel (3440.64 m/px), and
 * topotijdreis's topographic maps put their origin at (-30515500, 31112400)
 * while its aerial photos use (-285401.92, 903401.92). Each needs its own TMS.
 *
 * Pure code: no DOM, no engine, so the config validator can use it as well.
 */

export interface SourceTileGrid {
    /** `EPSG:<code>` */
    crs: string;
    /** Top-left corner per level, easting/northing, in CRS units. */
    origins: [number, number][];
    /** CRS units per pixel per level, coarsest first. */
    resolutions: number[];
    tileSizes: [number, number][];
    /** The tile matrix id each level is requested by — what `{z}` becomes. */
    matrixIds: string[];
}

interface TileMatrixJson {
    id?: unknown;
    cellSize?: unknown;
    scaleDenominator?: unknown;
    pointOfOrigin?: unknown;
    cornerOfOrigin?: unknown;
    tileWidth?: unknown;
    tileHeight?: unknown;
}

/** 0.28 mm: the standardised rendering pixel that relates scaleDenominator to cellSize. */
const STANDARD_PIXEL_METRES = 0.00028;

const NETHERLANDS_RD_NEW_QUAD = {
    id: 'NetherlandsRDNewQuad',
    crs: 'http://www.opengis.net/def/crs/EPSG/0/28992',
    tileMatrices: Array.from({ length: 17 }, (_, level) => ({
        id: String(level),
        cellSize: 3440.64 / 2 ** level,
        cornerOfOrigin: 'topLeft',
        pointOfOrigin: [-285401.92, 903401.92],
        tileWidth: 256,
        tileHeight: 256,
    })),
};

/** TileMatrixSets known by id, so a config need not ship a copy of a registered one. */
const WELL_KNOWN: Record<string, unknown> = {
    NetherlandsRDNewQuad: NETHERLANDS_RD_NEW_QUAD,
};

export function wellKnownTileMatrixSet(id: string): SourceTileGrid | null {
    const doc = WELL_KNOWN[id];
    return doc ? parseTileMatrixSet(doc) : null;
}

/** `EPSG:<code>` for the CRS forms TMS documents use: URI, URN, CURIE, or `{ uri }`. */
export function epsgCodeOf(crs: unknown): string | null {
    const value = typeof crs === 'object' && crs !== null ? (crs as { uri?: unknown }).uri : crs;
    if (typeof value !== 'string') return null;
    const match = /EPSG(?:\/\d+(?:\.\d+)?\/|:{1,2}(?:\d+(?:\.\d+)?:)?)(\d+)\]?$/i.exec(value.trim());
    return match ? `EPSG:${match[1]}` : null;
}

/**
 * The grid a TMS JSON document describes. Throws, naming the problem, for a
 * document no engine could address correctly — a wrong grid draws plausible
 * tiles in the wrong place, which is worse than drawing none.
 */
export function parseTileMatrixSet(doc: unknown): SourceTileGrid {
    if (typeof doc !== 'object' || doc === null) throw new Error('TileMatrixSet is not a JSON object');
    const tms = doc as { crs?: unknown; supportedCRS?: unknown; orderedAxes?: unknown; tileMatrices?: unknown; tileMatrix?: unknown };
    const crs = epsgCodeOf(tms.crs ?? tms.supportedCRS);
    if (!crs) throw new Error(`TileMatrixSet has no EPSG crs: ${JSON.stringify(tms.crs ?? tms.supportedCRS)}`);

    // pointOfOrigin follows orderedAxes; northing first must be swapped into the
    // easting/northing every engine uses. Without orderedAxes, easting first.
    const axes = Array.isArray(tms.orderedAxes) ? tms.orderedAxes : [];
    const northingFirst = typeof axes[0] === 'string' && /^(lat|y|n)/i.test(axes[0]) && !/^x$/i.test(axes[0]);

    const matrices = (Array.isArray(tms.tileMatrices) ? tms.tileMatrices : Array.isArray(tms.tileMatrix) ? tms.tileMatrix : []) as TileMatrixJson[];
    if (matrices.length === 0) throw new Error('TileMatrixSet has no tileMatrices');

    const levels = matrices.map((m, index) => {
        const id = typeof m.id === 'string' || typeof m.id === 'number' ? String(m.id) : String(index);
        const cellSize = typeof m.cellSize === 'number'
            ? m.cellSize
            : typeof m.scaleDenominator === 'number' ? m.scaleDenominator * STANDARD_PIXEL_METRES : NaN;
        if (!(cellSize > 0)) throw new Error(`TileMatrix ${id} has no cellSize or scaleDenominator`);
        if (m.cornerOfOrigin !== undefined && m.cornerOfOrigin !== 'topLeft') {
            throw new Error(`TileMatrix ${id}: cornerOfOrigin "${String(m.cornerOfOrigin)}" is not supported, only topLeft`);
        }
        const point = m.pointOfOrigin;
        if (!Array.isArray(point) || point.length < 2 || !point.every((v) => typeof v === 'number')) {
            throw new Error(`TileMatrix ${id} has no pointOfOrigin`);
        }
        const origin: [number, number] = northingFirst ? [point[1], point[0]] : [point[0], point[1]];
        const width = typeof m.tileWidth === 'number' ? m.tileWidth : 256;
        const height = typeof m.tileHeight === 'number' ? m.tileHeight : width;
        return { id, cellSize, origin, size: [width, height] as [number, number] };
    });
    levels.sort((a, b) => b.cellSize - a.cellSize);

    return {
        crs,
        origins: levels.map((l) => l.origin),
        resolutions: levels.map((l) => l.cellSize),
        tileSizes: levels.map((l) => l.size),
        matrixIds: levels.map((l) => l.id),
    };
}

/**
 * The grid cut at `maxLevel`, the deepest tile matrix the server really holds.
 * Beyond the last level of a grid every engine stops asking and upscales.
 */
export function truncateTileGrid(grid: SourceTileGrid, maxLevel: string | undefined): SourceTileGrid {
    if (maxLevel === undefined) return grid;
    const index = grid.matrixIds.indexOf(maxLevel);
    if (index < 0) throw new Error(`maxlevel "${maxLevel}" is not a tile matrix of this set (${grid.matrixIds.join(', ')})`);
    return {
        crs: grid.crs,
        origins: grid.origins.slice(0, index + 1),
        resolutions: grid.resolutions.slice(0, index + 1),
        tileSizes: grid.tileSizes.slice(0, index + 1),
        matrixIds: grid.matrixIds.slice(0, index + 1),
    };
}

const EARTH_CIRCUMFERENCE_METRES = 40075016.686;
const METRES_PER_DEGREE = EARTH_CIRCUMFERENCE_METRES / 360;

/**
 * The Web Mercator zoom at which a map shows the grid's finest level at full
 * detail, measured at `latitude` — the `maxzoom` a Mercator engine needs so it
 * stops requesting there and upscales instead.
 *
 * Rounded up: a level short and the finest source tiles are drawn shrunk, never
 * seen at their own resolution. `degrees` for a geographic CRS, whose cell size
 * is in degrees rather than metres.
 */
export function mercatorMaxZoom(grid: SourceTileGrid, latitude: number, tileSize = 256, units: 'metres' | 'degrees' = 'metres'): number {
    const finest = grid.resolutions[grid.resolutions.length - 1];
    const groundPerPixel = units === 'degrees' ? finest * METRES_PER_DEGREE : finest;
    const zoom = Math.log2(EARTH_CIRCUMFERENCE_METRES * Math.cos((latitude * Math.PI) / 180) / (tileSize * groundPerPixel));
    // The epsilon keeps an exact match (a grid that *is* Mercator) from rounding up a level.
    return Math.max(0, Math.min(24, Math.ceil(zoom - 1e-6)));
}

const cache = new Map<string, Promise<SourceTileGrid>>();

/**
 * The grid a `tms` value names: a well-known id, or a TMS JSON document read once
 * per page. A failed read is not remembered, so a slow server at one moment does
 * not leave the layer unusable for the rest of the session.
 */
export function loadTileMatrixSet(tms: string, fetchImpl: typeof fetch = fetch): Promise<SourceTileGrid> {
    const known = wellKnownTileMatrixSet(tms);
    if (known) return Promise.resolve(known);
    let promise = cache.get(tms);
    if (!promise) {
        promise = (async () => {
            const response = await fetchImpl(tms);
            if (!response.ok) throw new Error(`TileMatrixSet ${tms}: HTTP ${response.status}`);
            return parseTileMatrixSet(await response.json());
        })();
        cache.set(tms, promise);
        promise.catch(() => cache.delete(tms));
    }
    return promise;
}
