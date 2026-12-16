// src/map/vector-tile-features.ts
//
// Engine-independent assembly of vector-tile features into a GeoJSON
// FeatureCollection.
//
// Every engine extracts vector-tile features differently (MapLibre hands back
// `MapGeoJSONFeature` with the canonical tile coords attached, OpenLayers hands
// back `RenderFeature`s from the layer renderer with no tile reference), but
// what has to happen *after* extraction is identical: undo world wrapping,
// drop duplicate copies, clip away MVT over-extension and re-join features that
// a tile border cut in half. That post-processing lives here, so an engine
// adapter only has to produce `TileFeatureRecord`s.

import Flatbush from 'flatbush';
import turfUnion from '@turf/union';
import turfBbox from '@turf/bbox';

/** How far apart two tile-border pieces may sit and still count as touching, in degrees. */
const EDGE_EPSILON = 1e-6;

/**
 * One feature as read from an engine, in lon/lat.
 *
 * `tile` is the *canonical* tile the feature came from (wrap already stripped);
 * engines that cannot report it leave it out, which disables tile-bbox clipping
 * and border merging for that feature but keeps deduplication working.
 */
export interface TileFeatureRecord {
    feature: GeoJSON.Feature;
    tile?: { z: number; x: number; y: number };
    sourceLayer?: string;
    /** Feature id, when the tile carried one. */
    id?: string | number;
}

/** Compute tile geographic bbox [west, south, east, north]. Standard Web Mercator tile math. */
export function tileToBbox(x: number, y: number, z: number): [number, number, number, number] {
    const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
    const s = Math.PI - (2 * Math.PI * (y + 1)) / Math.pow(2, z);
    const w = (x / Math.pow(2, z)) * 360 - 180;
    const e = ((x + 1) / Math.pow(2, z)) * 360 - 180;
    const lat = (a: number) => (Math.atan(Math.sinh(a)) * 180) / Math.PI;
    return [w, lat(s), e, lat(n)];
}

/** Clip a polygon ring to a bbox using Sutherland-Hodgman. Returns null if degenerate. */
function clipRingToBbox(ring: number[][], minX: number, minY: number, maxX: number, maxY: number): number[][] | null {
    const inside = (p: number[], e: number) => [p[0] >= minX, p[0] <= maxX, p[1] >= minY, p[1] <= maxY][e];
    const intersect = (a: number[], b: number[], e: number): number[] => {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        if (e === 0) { const t = (minX - a[0]) / dx; return [minX, a[1] + t * dy]; }
        if (e === 1) { const t = (maxX - a[0]) / dx; return [maxX, a[1] + t * dy]; }
        if (e === 2) { const t = (minY - a[1]) / dy; return [a[0] + t * dx, minY]; }
        const t = (maxY - a[1]) / dy; return [a[0] + t * dx, maxY];
    };
    let out = ring;
    for (let e = 0; e < 4; e++) {
        if (!out.length) return null;
        const inp = out; out = [];
        for (let i = 0; i < inp.length; i++) {
            const cur = inp[i], prev = inp[(i + inp.length - 1) % inp.length];
            const ci = inside(cur, e), pi = inside(prev, e);
            if (ci) { if (!pi) out.push(intersect(prev, cur, e)); out.push(cur); }
            else if (pi) out.push(intersect(prev, cur, e));
        }
    }
    if (out.length < 3) return null;
    if (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1]) out.push(out[0]);
    return out;
}

export function clipGeomToBbox(geom: GeoJSON.Geometry, minX: number, minY: number, maxX: number, maxY: number): GeoJSON.Geometry | null {
    if (geom.type === 'Polygon') {
        const rings = geom.coordinates.map(r => clipRingToBbox(r as number[][], minX, minY, maxX, maxY)).filter(Boolean) as number[][][];
        return rings.length ? { type: 'Polygon', coordinates: rings } : null;
    }
    if (geom.type === 'MultiPolygon') {
        const polys = geom.coordinates
            .map(p => p.map(r => clipRingToBbox(r as number[][], minX, minY, maxX, maxY)).filter(Boolean) as number[][][])
            .filter(p => p.length);
        return polys.length ? { type: 'MultiPolygon', coordinates: polys } : null;
    }
    return geom; // points/lines: no bbox clip needed
}

function propertiesEqual(a: Record<string, unknown> | null, b: Record<string, unknown> | null): boolean {
    if (a === b) return true;
    if (!a && !b) return true;
    const ak = Object.keys(a ?? {}), bk = Object.keys(b ?? {});
    if (ak.length !== bk.length) return false;
    for (const k of ak) if ((a as Record<string, unknown>)[k] !== (b as Record<string, unknown>)[k]) return false;
    return true;
}

function shiftCoords(coords: any, delta: number): any {
    if (typeof coords[0] === 'number') return [coords[0] + delta, coords[1], ...coords.slice(2)];
    return (coords as any[]).map(c => shiftCoords(c, delta));
}

/**
 * Move a geometry back into [-180, 180] when a world copy placed it outside.
 *
 * Shifting is by whole multiples of 360 chosen from the geometry's own centre,
 * so a geometry is never torn apart: one that genuinely straddles the
 * antimeridian keeps its coordinates continuous, it just lands on the copy
 * nearest the prime meridian.
 */
export function normalizeGeometryWrap(geom: GeoJSON.Geometry): GeoJSON.Geometry {
    if (geom.type === 'GeometryCollection') {
        return { type: 'GeometryCollection', geometries: geom.geometries.map(normalizeGeometryWrap) };
    }
    const [w, , e] = turfBbox({ type: 'Feature', properties: null, geometry: geom } as GeoJSON.Feature);
    if (!Number.isFinite(w) || !Number.isFinite(e)) return geom;
    // Only a geometry lying *entirely* outside the normal range is a world
    // copy. One that merely crosses the antimeridian keeps its coordinates
    // running past ±180, which is what makes it continuous.
    if (w <= 180 && e >= -180) return geom;
    const worlds = Math.round(((w + e) / 2) / 360);
    if (worlds === 0) return geom;
    return { ...geom, coordinates: shiftCoords((geom as any).coordinates, -worlds * 360) } as GeoJSON.Geometry;
}

/**
 * The points of a tile that are its own. A tile carries a margin of its neighbours' points, so a
 * point near an edge arrives once per tile; only the tile it lies in keeps it. Null: none are.
 */
function ownPoints(geom: GeoJSON.Point | GeoJSON.MultiPoint, [w, s, e, n]: [number, number, number, number]): GeoJSON.Point | GeoJSON.MultiPoint | null {
    const hair = 1e-9; // below one step of the tile grid at any zoom
    // An edge belongs to the tile east or south of it, except at the end of the world.
    const own = ([x, y]: number[]): boolean => x >= w - hair && (x < e - hair || e >= 180)
        && y <= n + hair && (y > s + hair || s < -85);
    if (geom.type === 'Point') return own(geom.coordinates) ? geom : null;
    const coordinates = geom.coordinates.filter(own);
    return coordinates.length ? { type: 'MultiPoint', coordinates } : null;
}

type GeometryKind = 'point' | 'line' | 'polygon' | 'other';

function kindOf(geom: GeoJSON.Geometry): GeometryKind {
    if (geom.type.endsWith('Point')) return 'point';
    if (geom.type.endsWith('LineString')) return 'line';
    return geom.type.endsWith('Polygon') ? 'polygon' : 'other';
}

/** One feature as it arrived from one tile, with what is known about its identity. */
interface TilePiece {
    index: number;
    tileKey: string;
    id?: string | number;
    touchesBorder: boolean;
    kind: GeometryKind;
}

/**
 * Which pieces are one feature that the tile grid cut up: lists of positions within `pieces`,
 * one list per feature. Counting needs no more than this; `joinGroup` makes the geometry.
 *
 * The pieces are grouped first and joined once per group, rather than being
 * merged a pair at a time, because a feature crossing more than two tiles is
 * the normal case and not an exotic one: Russia arrives from an eight-tile
 * world in five pieces, the United States in four, Canada in three. Pairwise
 * merging cannot assemble those. It merges the first pair, and then looks for
 * the third piece using the bounding box the *first* piece had before it grew,
 * so a piece two tiles along is never found, and every survivor keeps the whole
 * feature's attributes. Measured against the demo layer's own tiles, the
 * cartogram tool was handed a world of 9.88 billion people, Russia's 144
 * million counted five times over, and drew a Russia 360 degrees wide.
 *
 * Grouping runs on two signals, because neither covers the other:
 *
 * 1. **Touching.** Two pieces that meet along a tile edge are the same feature
 *    cut in half. Strict: same source layer, identical properties, boxes that
 *    meet, and both touching an edge — a feature lying wholly inside its tile
 *    was never cut. Transitive, through a union-find, so pieces arriving in any
 *    order still end up in one group.
 * 2. **Identity.** Alaska, Hawaii and the mainland touch nothing, but they are
 *    one feature all the same, and a tile server hands them over once per tile
 *    with the population of the United States on each. A feature id settles it
 *    outright where one exists. Where it does not — and this layer's server
 *    sends none — identical properties stand in, guarded by the one signal that
 *    tells "one feature, cut up" from "two features that look alike": pieces of
 *    one feature appear *once per tile*, so a signature with two pieces in the
 *    same tile is two features and is left alone. That guard is what keeps a
 *    layer of same-attribute buildings from fusing into one shape.
 */
function groupTilePieces(
    features: GeoJSON.Feature[],
    pieces: TilePiece[],
    sourceLayerOf: string[],
): number[][] {
    // Union-find over the pieces, by position within `pieces`.
    const parent = pieces.map((_, i) => i);
    const find = (i: number): number => {
        while (parent[i] !== i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        return i;
    };
    const join = (a: number, b: number): void => {
        const ra = find(a), rb = find(b);
        if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
    };

    // --- 1. pieces that touch along a tile edge -----------------------------
    // Points are never cut in half: each belongs to one tile (`ownPoints`).
    const border = pieces.map((p, i) => (p.touchesBorder && p.kind !== 'point' ? i : -1)).filter(i => i >= 0);
    if (border.length > 1) {
        const bboxes = border.map(i => turfBbox(features[pieces[i].index]));
        const index = new Flatbush(bboxes.length);
        for (const [w, s, e, n] of bboxes) index.add(w, s, e, n);
        index.finish();

        for (let a = 0; a < border.length; a++) {
            const ai = pieces[border[a]].index;
            const [w, s, e, n] = bboxes[a];
            // Pieces meet along a shared tile edge, so their boxes touch rather
            // than overlap; the search is widened by a hair so that counts.
            for (const b of index.search(w - EDGE_EPSILON, s - EDGE_EPSILON, e + EDGE_EPSILON, n + EDGE_EPSILON)) {
                if (b <= a) continue;
                const bi = pieces[border[b]].index;
                if (sourceLayerOf[ai] !== sourceLayerOf[bi] || pieces[border[a]].kind !== pieces[border[b]].kind) continue;
                if (!propertiesEqual(features[ai].properties, features[bi].properties)) continue;
                join(border[a], border[b]);
            }
        }
    }

    // --- 2. pieces that share an identity, wherever they lie ----------------
    const byIdentity = new Map<string, number[]>();
    for (let i = 0; i < pieces.length; i++) {
        const feature = features[pieces[i].index];
        if (pieces[i].kind === 'point' && pieces[i].id === undefined) continue;
        const identity = pieces[i].id !== undefined
            ? `#${String(pieces[i].id)}`
            : `=${JSON.stringify(feature.properties ?? null)}`;
        // Properties standing in for an id are only trusted when they say
        // something; an empty property bag describes every feature in the layer.
        if (identity === '={}' || identity === '=null') continue;
        const key = `${sourceLayerOf[pieces[i].index]}|${pieces[i].kind}|${identity}`;
        const group = byIdentity.get(key);
        if (group) group.push(i); else byIdentity.set(key, [i]);
    }

    for (const group of byIdentity.values()) {
        if (group.length < 2) continue;
        // An id is authoritative. Properties are not, and are only believed
        // when no tile holds two pieces carrying them.
        if (pieces[group[0]].id === undefined) {
            const tiles = new Set(group.map(i => pieces[i].tileKey));
            if (tiles.size !== group.length) continue;
        }
        for (let i = 1; i < group.length; i++) join(group[0], group[i]);
    }

    const groups = new Map<number, number[]>();
    for (let i = 0; i < pieces.length; i++) {
        const root = find(i);
        const group = groups.get(root);
        if (group) group.push(i); else groups.set(root, [i]);
    }

    return [...groups.values()];
}

/** The geometry of one feature from its pieces. Null when there is no joining them. */
function joinGroup(parts: GeoJSON.Feature[], kind: GeometryKind): GeoJSON.Feature | null {
    if (kind === 'polygon') {
        // One union over the whole group. Pieces that do not actually touch stay
        // separate parts of a MultiPolygon, which is what a country in several
        // pieces is; what matters is that they become *one feature* carrying one
        // copy of the attributes.
        return turfUnion({
            type: 'FeatureCollection',
            features: parts as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>[],
        }) ?? null;
    }
    // Union is for areas only: handed a line it throws, and the whole read was lost with it.
    if (kind === 'line') {
        const coordinates = parts.flatMap(({ geometry }) => geometry.type === 'LineString'
            ? [geometry.coordinates] : (geometry as GeoJSON.MultiLineString).coordinates);
        return { type: 'Feature', properties: null, geometry: { type: 'MultiLineString', coordinates } };
    }
    if (kind === 'point') {
        const coordinates = parts.flatMap(({ geometry }) => geometry.type === 'Point'
            ? [geometry.coordinates] : (geometry as GeoJSON.MultiPoint).coordinates);
        return { type: 'Feature', properties: null, geometry: { type: 'MultiPoint', coordinates } };
    }
    return null;
}

/** Round a bbox so two copies of one feature hash identically despite float noise. */
function bboxKey(feature: GeoJSON.Feature): string {
    return turfBbox(feature).map(v => v.toFixed(7)).join(',');
}

/**
 * Assemble engine-extracted vector-tile features into one FeatureCollection.
 *
 * 1. Undo world wrapping — with `wrapX` on, the same canonical tile is
 *    instantiated once per visible world copy, so zooming out past one world
 *    width returns Japan (and everything else) two or three times.
 * 2. Drop those duplicates, keyed on canonical tile + source layer + identity.
 *    Keying on the feature id alone would instead throw away the *other half*
 *    of a feature a tile border split, which is a different thing entirely.
 * 3. Clip to the tile bbox, removing MVT over-extension (buffer coordinates
 *    beyond the tile extent).
 * 4. Join back together the pieces a tile border split, matched on equal
 *    properties and intersecting bboxes.
 *
 * Steps 3 and 4 apply only to records that carry a `tile`.
 */
export function assembleTileFeatures(records: TileFeatureRecord[]): GeoJSON.FeatureCollection {
    const { features, pieces, groups } = readPieces(records);
    const out: (GeoJSON.Feature | null)[] = [...features];
    for (const group of groups) {
        if (group.length < 2) continue;
        const merged = joinGroup(group.map(i => features[pieces[i].index]), pieces[group[0]].kind);
        if (!merged) continue;
        const keep = pieces[group[0]].index;
        merged.properties = features[keep].properties;
        merged.id = features[keep].id;
        out[keep] = merged;
        for (const i of group.slice(1)) out[pieces[i].index] = null; // absorbed
    }
    return { type: 'FeatureCollection', features: out.filter((f): f is GeoJSON.Feature => f !== null) };
}

/**
 * How many features `assembleTileFeatures` would return, without making their geometry. The
 * grouping is the same code, so a feature cut up by tile borders counts once here too; the union
 * it skips is four fifths of the work on a layer of large polygons.
 */
export function countTileFeatures(records: TileFeatureRecord[]): number {
    const { features, pieces, groups } = readPieces(records);
    return features.length - pieces.length + groups.length;
}

/** Steps 1 to 3 above, and which of the pieces left belong together. */
function readPieces(records: TileFeatureRecord[]): { features: GeoJSON.Feature[]; pieces: TilePiece[]; groups: number[][] } {
    const tileCache = new Map<string, [number, number, number, number]>();
    const seen = new Set<string>();
    const pieces: TilePiece[] = [];
    const features: GeoJSON.Feature[] = [];
    const sourceLayerOf: string[] = [];

    for (const record of records) {
        let json: GeoJSON.Feature = {
            ...record.feature,
            geometry: normalizeGeometryWrap(record.feature.geometry),
        };

        const tileKey = record.tile ? `${record.tile.z}/${record.tile.x}/${record.tile.y}` : '';

        if (record.tile) {
            if (!tileCache.has(tileKey)) tileCache.set(tileKey, tileToBbox(record.tile.x, record.tile.y, record.tile.z));
            const box = tileCache.get(tileKey)!;
            if (json.geometry.type === 'Point' || json.geometry.type === 'MultiPoint') {
                const own = ownPoints(json.geometry, box);
                if (!own) continue;
                json = { ...json, geometry: own };
            }
            const clipped = clipGeomToBbox(json.geometry, ...box);
            if (clipped) json = { ...json, geometry: clipped };
        }

        // The bbox is part of the key so that two halves of a border-split
        // feature (same id, different geometry) both survive, while two world
        // copies (same id, identical geometry after unwrapping) collapse.
        const identity = record.id ?? json.id ?? JSON.stringify(json.properties ?? null);
        const key = `${tileKey}|${record.sourceLayer ?? ''}|${identity}|${bboxKey(json)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const index = features.push(json) - 1;
        sourceLayerOf[index] = record.sourceLayer ?? '';

        if (record.tile) {
            const [tw, ts, te, tn] = tileCache.get(tileKey)!;
            const [fw, fs, fe, fn] = turfBbox(json);
            pieces.push({
                index,
                tileKey,
                id: record.id ?? json.id,
                kind: kindOf(json.geometry),
                // Touching a tile edge means the feature may continue in the neighbour.
                touchesBorder: fw <= tw + EDGE_EPSILON || fe >= te - EDGE_EPSILON
                    || fs <= ts + EDGE_EPSILON || fn >= tn - EDGE_EPSILON,
            });
        }
    }

    return { features, pieces, groups: groupTilePieces(features, pieces, sourceLayerOf) };
}
