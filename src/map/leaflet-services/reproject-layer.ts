/**
 * `reproject://` raster sources on Leaflet: a `GridLayer` whose tiles come
 * from the reprojection worker (the same one MapLibre uses), drawn into a
 * canvas per tile.
 *
 * - `bounds` stops Leaflet from creating tiles outside the data at all, so a
 *   map elsewhere sends no request — as on the other engines.
 * - `maxNativeZoom` is the Mercator zoom of the source's finest real level:
 *   past it Leaflet scales that level's tiles up instead of asking for more.
 * - A tile Leaflet unloads before it arrives (a fast pan) cancels its request,
 *   so the worker does not render what nobody will see.
 *
 * Imported dynamically by the layer service.
 */
import * as L from 'leaflet';
import { loadReprojectSource, REPROJECT_TILE_SIZE } from '../reproject/reproject-source';
import { requestReprojectedTile } from '../reproject/reproject-client';
import type { ReprojectSourceSpec } from '../../workers/reproject.worker';

export interface LeafletReprojectOptions {
    bounds?: [number, number, number, number];
    attribution?: string;
    minZoom?: number;
    pane?: string;
}

type TileCanvas = HTMLCanvasElement & { _webmapxAbort?: AbortController };

const ReprojectGridLayer = L.GridLayer.extend({
    createTile(this: L.GridLayer & { _reprojectSpec: ReprojectSourceSpec }, coords: L.Coords, done: L.DoneCallback): HTMLElement {
        const size = this.getTileSize();
        const canvas = document.createElement('canvas') as TileCanvas;
        canvas.width = size.x;
        canvas.height = size.y;
        const controller = new AbortController();
        canvas._webmapxAbort = controller;
        requestReprojectedTile(this._reprojectSpec, coords.z, coords.x, coords.y, REPROJECT_TILE_SIZE, controller.signal)
            .then((bitmap) => {
                if (bitmap) {
                    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, size.x, size.y);
                    bitmap.close();
                }
                done(undefined, canvas);
            })
            .catch((error: unknown) => {
                // An aborted tile is gone already; reporting it would be noise.
                if ((error as { name?: string })?.name !== 'AbortError') done(error as Error, canvas);
            });
        return canvas;
    },
});

export async function createReprojectGridLayer(url: string, options: LeafletReprojectOptions): Promise<L.GridLayer> {
    const { spec, maxzoom } = await loadReprojectSource(url, options.bounds);
    const b = options.bounds;
    const layer = new (ReprojectGridLayer as unknown as new (options: L.GridLayerOptions) => L.GridLayer)({
        tileSize: REPROJECT_TILE_SIZE,
        maxNativeZoom: maxzoom,
        ...(b ? { bounds: L.latLngBounds([b[1], b[0]], [b[3], b[2]]) } : {}),
        ...(typeof options.minZoom === 'number' ? { minZoom: options.minZoom } : {}),
        ...(options.attribution ? { attribution: options.attribution } : {}),
        ...(options.pane ? { pane: options.pane } : {}),
    });
    (layer as unknown as { _reprojectSpec: ReprojectSourceSpec })._reprojectSpec = spec;
    layer.on('tileunload', (event) => {
        (event as L.TileEvent & { tile: TileCanvas }).tile._webmapxAbort?.abort();
    });
    return layer;
}
