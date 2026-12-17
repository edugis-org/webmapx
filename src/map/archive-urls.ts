/**
 * `pmtiles://` and `cog://` urls, the way the libraries that define them write them.
 *
 * Both wrap the address of one file that is read with HTTP range requests:
 * `pmtiles://https://host/zones.pmtiles`, `cog://https://host/dem.tif`. A
 * COG url may carry its rendering in the fragment, as maplibre-cog-protocol
 * reads it — `#color:<scheme>,<min>,<max>[,<modifiers>]` or `#dem` — so one
 * config means the same thing on every engine that can draw it.
 *
 * `#colormap:<json>` is webmapx's own: a table of values and colours (a
 * `RasterRender`, URL-encoded), which the library's `#color:` cannot express.
 * The legend reads the same fragment, so it explains exactly what is drawn.
 * `#mosaic:<asset>` is too: the file is then a list of map sheets, see `cog/mosaic.ts`.
 */
import { cleanRender, type RasterRender } from '../utils/raster-colormap';

export type ArchiveProtocol = 'pmtiles' | 'cog';

/** `pmtiles` or `cog` when the url is addressed through one, otherwise null. */
export function archiveProtocolOf(url: unknown): ArchiveProtocol | null {
    if (typeof url !== 'string') return null;
    const match = /^(pmtiles|cog):\/\//.exec(url);
    return match ? match[1] as ArchiveProtocol : null;
}

/** The file's own address: protocol and fragment removed. */
export function archiveFileUrl(url: string): string {
    const inner = url.replace(/^(pmtiles|cog):\/\//, '');
    const hash = inner.indexOf('#');
    return hash >= 0 ? inner.slice(0, hash) : inner;
}

const MOSAIC = '#mosaic:';

/** `cog://<list>#mosaic:<asset>`: the COGs named `asset` of the STAC items in a GeoParquet list, as one layer. */
export function cogMosaicUrl(listUrl: string, asset: string): string {
    return `cog://${listUrl}${MOSAIC}${encodeURIComponent(asset)}`;
}

/** The asset a `cog://…#mosaic:` url names; null for any other url. */
export function cogMosaicAsset(url: unknown): string | null {
    if (archiveProtocolOf(url) !== 'cog') return null;
    const at = (url as string).indexOf(MOSAIC);
    return at < 0 ? null : decodeURIComponent((url as string).slice(at + MOSAIC.length)) || null;
}

export interface CogColorRamp {
    scheme: string;
    min: number;
    max: number;
    continuous: boolean;
    reverse: boolean;
}

/** `#color:BrewerSpectral9,0,100,c-` → the ramp it names; null without a valid one. */
export function cogColorRamp(url: string): CogColorRamp | null {
    const match = /#color:([^,]+),([^,]+),([^,]+)(?:,([c-]*))?$/.exec(url);
    if (!match) return null;
    const min = Number(match[2]);
    const max = Number(match[3]);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    const modifiers = match[4] ?? '';
    return { scheme: match[1], min, max, continuous: modifiers.includes('c'), reverse: modifiers.includes('-') };
}

const COLORMAP = '#colormap:';

/** `cog://<file>#colormap:…`: the file drawn with its values coloured by this table. */
export function cogColormapUrl(fileUrl: string, render: RasterRender): string {
    return `cog://${fileUrl}${COLORMAP}${encodeURIComponent(JSON.stringify(render))}`;
}

/** The table in a `cog://…#colormap:` url; null without a valid one. */
export function cogColormap(url: unknown): RasterRender | null {
    if (archiveProtocolOf(url) !== 'cog') return null;
    const at = (url as string).indexOf(COLORMAP);
    if (at < 0) return null;
    try {
        return cleanRender(JSON.parse(decodeURIComponent((url as string).slice(at + COLORMAP.length)))) ?? null;
    } catch {
        return null;
    }
}
