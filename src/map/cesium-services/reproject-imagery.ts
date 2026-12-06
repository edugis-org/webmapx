/**
 * `reproject://` raster sources on Cesium: a Web Mercator imagery provider
 * whose images come from the reprojection worker (the same one MapLibre and
 * Leaflet use).
 *
 * Cesium's own `UrlTemplateImageryProvider` supplies everything an imagery
 * layer reads — tiling scheme, levels, rectangle, credit — and only
 * `requestImage` is replaced, so the provider never fetches a url itself.
 *
 * - `rectangle` (the source's `bounds`) keeps Cesium from asking for imagery
 *   outside the data, so a globe turned elsewhere sends no request.
 * - `maximumLevel` is the Mercator zoom of the source's finest real level:
 *   past it Cesium upsamples that level, as the other engines do.
 * - Images are handed over as a canvas, not the worker's ImageBitmap: Cesium
 *   uploads imagery with UNPACK_FLIP_Y, which WebGL ignores for an
 *   ImageBitmap, so a bitmap not created flipped would come out upside down.
 *
 * Imported dynamically by the layer service.
 */
import { loadReprojectSource, REPROJECT_TILE_SIZE } from '../reproject/reproject-source';
import { requestReprojectedTile } from '../reproject/reproject-client';

export interface CesiumReprojectOptions {
    bounds?: [number, number, number, number];
    attribution?: string;
}

function toCanvas(bitmap: ImageBitmap | null): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = REPROJECT_TILE_SIZE;
    canvas.height = REPROJECT_TILE_SIZE;
    if (bitmap) {
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
        bitmap.close();
    }
    return canvas;
}

export async function createReprojectImageryProvider(Cesium: any, url: string, options: CesiumReprojectOptions): Promise<{ provider: any; maxzoom: number }> {
    const { spec, maxzoom } = await loadReprojectSource(url, options.bounds);
    const b = options.bounds;
    const provider = new Cesium.UrlTemplateImageryProvider({
        // Never requested: requestImage below replaces the provider's own fetching.
        url: 'reproject://tile/{z}/{x}/{y}',
        tilingScheme: new Cesium.WebMercatorTilingScheme(),
        tileWidth: REPROJECT_TILE_SIZE,
        tileHeight: REPROJECT_TILE_SIZE,
        maximumLevel: maxzoom,
        hasAlphaChannel: true,
        credit: options.attribution ?? '',
        ...(b ? { rectangle: Cesium.Rectangle.fromDegrees(b[0], b[1], b[2], b[3]) } : {}),
    });
    // Cesium's WebMercatorTilingScheme counts level/x/y exactly as XYZ tiles do.
    provider.requestImage = (x: number, y: number, level: number) =>
        requestReprojectedTile(spec, level, x, y, REPROJECT_TILE_SIZE).then(toCanvas);
    return { provider, maxzoom };
}
