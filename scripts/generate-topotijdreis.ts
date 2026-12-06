/**
 * Generate the topotijdreis config: every historical topographic map and
 * aerial photo that topotijdreis.nl shows, as `reproject://` raster layers
 * read straight from Kadaster's ArcGIS tile caches in EPSG:28992 — no
 * MapProxy in between.
 *
 *   npm run generate:topotijdreis              # measure and report (dry run)
 *   npm run generate:topotijdreis -- --write   # also write the files
 *   npm run generate:topotijdreis -- --out <config dir>   (default public/config)
 *   npm run generate:topotijdreis -- --rewrite nl.json historisch.json [--write]
 *
 * `--rewrite` moves existing configs off EduGIS's MapProxy: every source
 * whose tiles come from `…/mapproxy/topotijdreis/…/topotijdreis_<period>` or
 * `…/mapproxy/tijdreisfoto/…/tijdreisfoto_<year>` takes the url, bounds and
 * maxlevel of the matching layer in the generated topotijdreis.json (so run
 * that first), wherever it sits — top level or inside a composite layer. Its
 * id, title, attribution and everything else stay. Paths are relative to
 * `--out`; without `--write` it only reports.
 *
 * Writes `topotijdreis.json` and one OGC TileMatrixSet per distinct grid
 * under `data/tms/`, beside it.
 *
 * Nothing per layer is copied from a constant, because the services differ:
 *
 * - **Grid**: topo maps and aerial photos use different origins and level
 *   counts, and neither is OGC NetherlandsRDNewQuad (ArcGIS's scale set is
 *   96 dpi). Services are grouped by origin, tile size and level-0
 *   resolution; within a group one level list must be a prefix of the other,
 *   and the TMS holds the longest.
 * - **maxlevel is measured, not read.** ArcGIS advertises levels it never
 *   cached (Luchtfoto_2006: lods to 16, maxLOD 16, tiles to 13). Only a few
 *   services have the `tilemap` endpoint, so otherwise a HEAD request for the
 *   tile under Amersfoort (which every service covers) answers per level.
 * - **bounds** come from each service's `fullExtent`: 1850 reaches into
 *   Belgium, 1815 does not. It is what stops requests outside the data.
 *
 * The service list is topotijdreis.nl's own, not the ArcGIS folder listing:
 * the folder holds other things, and some periods were re-cut
 * (1830_1849 → 1830_1835 + 1836_1849; the old one now wants a token). A
 * service that answers with an error is reported and left out.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import proj4 from 'proj4';
import { EPSG_DEFS } from '../src/utils/epsg-definitions';

const BASE = 'https://tiles.arcgis.com/tiles/nSZVuSZjHpEZZbRo/arcgis/rest/services';
const TOPO_PERIODS = '1815 1816_1819 1820 1821 1822 1823_1829 1830_1835 1836_1849 1850 1851 1852 1853 1854 1855 1856 1857 1858 1859 1860 1861 1862 1863 1864 1865 1866 1867 1868 1869 1870 1871 1872 1873 1874 1875 1876 1877 1878 1879 1880 1881 1882 1883 1884 1885 1886 1887 1888 1889 1890 1891 1892 1893 1894 1895 1896 1897 1898 1899 1900 1901 1902 1903 1904 1905 1906 1907 1908 1909 1910 1911 1912 1913 1914 1915 1916 1917 1918 1919 1920 1921 1922 1923 1924 1925 1926 1927 1928 1929 1930 1931 1932 1933 1934 1935 1936 1937 1938 1939 1940 1941 1942 1943 1944 1945 1946 1947 1948 1949 1950 1951 1952 1953 1954 1955 1956 1957 1958 1959 1960 1961 1962 1963 1964 1965 1966 1967 1968 1969 1970 1971 1972 1973 1974 1975 1976 1977 1978 1979 1980 1981 1982 1983 1984 1985 1986 1987 1988 1989 1990 1991 1992 1993 1994 1995 1996 1997 1998 1999 2001 2002 2003 2004 2005 2006 2007 2008 2009 2010 2011 2012 2013 2014 2015 2016 2017 2018 2019 2020 2021 2022 2023 2024 2025'.split(' ');
const AERIAL_SERVICES = 'Luchtfoto_2006 Luchtfoto_2007 Luchtfoto_2008 Luchtfoto_2009 Luchtfoto_2010 Luchtfoto_2011 LuchtfotoNL50cm_2012 LuchtfotoNL50cm_2013 LuchtfotoNL_50_cm_2014 LuchtfotoNL_2015_50_cm Luchtfoto_2016 Luchtfoto_2017 Luchtfoto_2018 Luchtfoto_2019 Luchtfoto_2020 HR_Luchtfoto_2021 HR_Luchtfoto_2022 HR_Luchtfoto_2023 HR_Luchtfoto_2024 Luchtfoto_Hoge_Resolutie_2025'.split(' ');
/**
 * Where any of this data can be, to discard only absurd extents. Several
 * services report the whole RD domain (-1.7°..11.7° E), or a ymin of -5 km
 * (France), as their fullExtent. It is deliberately generous: tiles really
 * exist at 49.9° N on the 1850 map (Belgium), and in Germany and out at sea on
 * the 2024 one, so an envelope around the Netherlands would cut real data.
 * Outside the data a request costs one 404, remembered by the worker.
 */
const NL_ENVELOPE: [number, number, number, number] = [1.5, 49.5, 9.5, 54.5];
/** Amersfoort, the RD origin: inside every service. */
const PROBE_RD: [number, number] = [155000, 463000];
const CONCURRENCY = 8;

proj4.defs('EPSG:28992', EPSG_DEFS['28992']);

interface Lod { level: number; resolution: number; scale: number }
interface ServiceMeta {
    capabilities?: string;
    maxLOD?: number;
    copyrightText?: string;
    tileInfo: { rows: number; cols: number; origin: { x: number; y: number }; lods: Lod[]; spatialReference: { wkid?: number; latestWkid?: number } };
    fullExtent: { xmin: number; ymin: number; xmax: number; ymax: number; spatialReference: { wkid?: number; latestWkid?: number } };
    error?: { code: number; message: string };
}
interface Service { kind: 'topo' | 'aerial'; name: string; label: string; id: string }
interface Measured extends Service { meta: ServiceMeta; maxLevel: number; bounds: [number, number, number, number]; tms?: string }

const services: Service[] = [
    ...TOPO_PERIODS.map((p) => ({ kind: 'topo' as const, name: `Historische_tijdreis_${p}`, label: p.replace('_', '–'), id: `topotijdreis-${p.replace('_', '-')}` })),
    ...AERIAL_SERVICES.map((name) => {
        const year = name.match(/\d{4}/)![0];
        return { kind: 'aerial' as const, name, label: year, id: `luchtfoto-${year}` };
    }),
];

async function json(url: string): Promise<any> {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    return response.json();
}

async function deepestCachedLevel(url: string, name: string, meta: ServiceMeta): Promise<number> {
    const { origin, rows, lods } = meta.tileInfo;
    const top = Math.min(meta.maxLOD ?? Infinity, lods[lods.length - 1].level);
    const hasTilemap = /\bTilemap\b/.test(meta.capabilities ?? '');
    for (const lod of [...lods].reverse()) {
        if (lod.level > top) continue;
        const span = lod.resolution * rows;
        const col = Math.floor((PROBE_RD[0] - origin.x) / span);
        const row = Math.floor((origin.y - PROBE_RD[1]) / span);
        if (hasTilemap) {
            const answer = await json(`${url}/tilemap/${lod.level}/${row - 1}/${col - 1}/3/3`).catch(() => null);
            if (answer?.data?.includes(1)) return lod.level;
        } else {
            const tile = `${url}/WMTS/tile/1.0.0/${name}/default/default028mm/${lod.level}/${row}/${col}`;
            if ((await fetch(tile, { method: 'HEAD' })).ok) return lod.level;
        }
    }
    return top;
}

/** The extent in lon/lat, sampled along its edges (RD is not axis-aligned with lon/lat) and rounded outward. */
function lonLatBounds(e: ServiceMeta['fullExtent']): [number, number, number, number] {
    const wkid = e.spatialReference.latestWkid ?? e.spatialReference.wkid;
    if (wkid !== 28992) throw new Error(`fullExtent in EPSG:${wkid}, expected 28992`);
    const points: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
        const fx = e.xmin + ((e.xmax - e.xmin) * i) / 10;
        const fy = e.ymin + ((e.ymax - e.ymin) * i) / 10;
        points.push([fx, e.ymin], [fx, e.ymax], [e.xmin, fy], [e.xmax, fy]);
    }
    const ll = points.map((p) => proj4('EPSG:28992', 'EPSG:4326', p));
    const down = (v: number) => Math.floor(v * 1000) / 1000;
    const up = (v: number) => Math.ceil(v * 1000) / 1000;
    return [
        Math.max(NL_ENVELOPE[0], down(Math.min(...ll.map((p) => p[0])))), Math.max(NL_ENVELOPE[1], down(Math.min(...ll.map((p) => p[1])))),
        Math.min(NL_ENVELOPE[2], up(Math.max(...ll.map((p) => p[0])))), Math.min(NL_ENVELOPE[3], up(Math.max(...ll.map((p) => p[1])))),
    ];
}

async function measure(service: Service): Promise<Measured | { service: Service; error: string }> {
    const url = `${BASE}/${service.name}/MapServer`;
    try {
        const meta: ServiceMeta = await json(`${url}?f=json`);
        if (meta.error) return { service, error: `${meta.error.code} ${meta.error.message}` };
        const sr = meta.tileInfo.spatialReference;
        if ((sr.latestWkid ?? sr.wkid) !== 28992) return { service, error: `tile cache in EPSG:${sr.latestWkid ?? sr.wkid}` };
        return { ...service, meta, maxLevel: await deepestCachedLevel(url, service.name, meta), bounds: lonLatBounds(meta.fullExtent) };
    } catch (error) {
        return { service, error: (error as Error).message };
    }
}

async function pool<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        while (next < items.length) {
            const i = next++;
            results[i] = await fn(items[i]);
            process.stderr.write('.');
        }
    }));
    process.stderr.write('\n');
    return results;
}

// --- Grids -----------------------------------------------------------------------------------

interface Grid { name: string; title: string; description: string; origin: [number, number]; tileSize: number; lods: Lod[]; members: Measured[] }

const sameNumber = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));

/** Known grids keep a stable, readable file name; anything new is numbered and reported. */
function gridName(origin: [number, number]): { name: string; title: string; description: string } {
    if (sameNumber(origin[0], -30515500) && sameNumber(origin[1], 31112400)) return {
        name: 'arcgis-rd-topotijdreis',
        title: 'RD New, ArcGIS 96 dpi scale set, origin of the topotijdreis map caches',
        description: 'The grid of the topotijdreis Historische_tijdreis_<period> ArcGIS tile caches (MapServer?f=json tileInfo). Not NetherlandsRDNewQuad: level 0 is 3251.2065 m/px (ArcGIS, 96 dpi) instead of 3440.64, and the origin is far west of RD\'s.',
    };
    if (sameNumber(origin[0], -285401.92) && sameNumber(origin[1], 903401.92)) return {
        name: 'arcgis-rd-dutch-scheme',
        title: 'RD New, ArcGIS 96 dpi scale set, Dutch tiling scheme origin',
        description: 'The grid of the aerial photo ArcGIS tile caches shown by topotijdreis (MapServer?f=json tileInfo): the Dutch tiling scheme origin with ArcGIS\'s 96 dpi scale set.',
    };
    return { name: '', title: 'RD New, ArcGIS tile cache grid', description: 'An ArcGIS tile cache grid (MapServer?f=json tileInfo).' };
}

function groupGrids(measured: Measured[]): Grid[] {
    const grids: Grid[] = [];
    for (const m of measured) {
        const { origin, rows, lods } = m.meta.tileInfo;
        // ArcGIS's JSON carries float noise (31112399.999999993); the grid is defined to the millimetre.
        const mm = (v: number) => Math.round(v * 1000) / 1000;
        const o: [number, number] = [mm(origin.x), mm(origin.y)];
        const grid = grids.find((g) =>
            sameNumber(g.origin[0], o[0]) && sameNumber(g.origin[1], o[1]) && g.tileSize === rows &&
            lods.slice(0, Math.min(lods.length, g.lods.length)).every((l, i) => l.level === g.lods[i].level && sameNumber(l.resolution, g.lods[i].resolution)));
        if (grid) {
            if (lods.length > grid.lods.length) grid.lods = lods;
            grid.members.push(m);
        } else {
            grids.push({ ...gridName(o), origin: o, tileSize: rows, lods, members: [m] });
        }
    }
    let n = 1;
    for (const g of grids) if (!g.name || grids.filter((h) => h.name === g.name).length > 1) g.name = `arcgis-rd-grid-${n++}`;
    for (const g of grids) for (const m of g.members) m.tms = g.name;
    return grids;
}

function tileMatrixSet(grid: Grid): object {
    // Matrix sizes only describe the grid: enough to cover every member's extent.
    const xmax = Math.max(...grid.members.map((m) => m.meta.fullExtent.xmax));
    const ymin = Math.min(...grid.members.map((m) => m.meta.fullExtent.ymin));
    return {
        id: grid.name.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase()).replace(/^Arcgis/, 'ArcGIS').replace(/Rd/, 'RD'),
        title: grid.title,
        description: grid.description,
        crs: 'http://www.opengis.net/def/crs/EPSG/0/28992',
        orderedAxes: ['E', 'N'],
        tileMatrices: grid.lods.map((lod) => {
            const span = lod.resolution * grid.tileSize;
            return {
                id: String(lod.level),
                scaleDenominator: Number((lod.resolution / 0.00028).toFixed(6)),
                cellSize: lod.resolution,
                cornerOfOrigin: 'topLeft',
                pointOfOrigin: grid.origin,
                tileWidth: grid.tileSize,
                tileHeight: grid.tileSize,
                matrixWidth: Math.max(1, Math.ceil((xmax - grid.origin[0]) / span)),
                matrixHeight: Math.max(1, Math.ceil((grid.origin[1] - ymin) / span)),
            };
        }),
    };
}

// --- Config ----------------------------------------------------------------------------------

const TOPO_ATTRIBUTION = '&copy; <a href="https://www.topotijdreis.nl" target="copyright">Kadaster, Topotijdreis.nl</a>';
const AERIAL_ATTRIBUTION = '&copy; <a href="https://www.beeldmateriaal.nl" target="copyright">Beeldmateriaal Nederland</a>, via <a href="https://www.topotijdreis.nl" target="copyright">Topotijdreis.nl</a>';

function sourceUrl(m: Measured): string {
    return `reproject://${BASE}/${m.name}/MapServer/WMTS/tile/1.0.0/${m.name}/default/default028mm/{z}/{y}/{x}#tms=data/tms/${m.tms}.json&maxlevel=${m.maxLevel}`;
}

/** Topo maps grouped per decade (everything before 1850 together: few, irregular periods). */
function decadeOf(m: Measured): string {
    const year = Number(m.label.slice(0, 4));
    if (year < 1850) return '1815–1849';
    const start = Math.floor(year / 10) * 10;
    return `${start}–${start + 9}`;
}

function buildConfig(measured: Measured[]): object {
    const topo = measured.filter((m) => m.kind === 'topo');
    const aerial = measured.filter((m) => m.kind === 'aerial');
    const decades = [...new Set(topo.map(decadeOf))];
    const first = topo.find((m) => m.label === '1900') ?? topo[0];
    return {
        version: 0,
        project: {
            id: 'topotijdreis',
            title: 'Topotijdreis',
            description: 'Historische topografische kaarten (1815–heden) en luchtfoto\'s van Nederland, rechtstreeks uit de tegelcaches van topotijdreis.nl in RD (EPSG:28992), in de browser geherprojecteerd. Gegenereerd door webmapx scripts/generate-topotijdreis.ts.',
            language: 'nl',
        },
        map: { label: 'Topotijdreis', center: [5.3, 52.2], zoom: 7, type: 'maplibre' },
        layerData: {
            sources: [
                { id: 'osm-source', type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="copyright">OpenStreetMap</a> contributors' },
                ...measured.map((m) => ({
                    id: `${m.id}-source`,
                    type: 'raster',
                    tiles: [sourceUrl(m)],
                    tileSize: 256,
                    bounds: m.bounds,
                    attribution: m.kind === 'topo' ? TOPO_ATTRIBUTION : AERIAL_ATTRIBUTION,
                })),
            ],
            layers: [
                { id: 'osm', type: 'raster', source: 'osm-source', singleGroup: 'basemap', title: 'OpenStreetMap' },
                ...measured.map((m) => ({
                    id: m.id,
                    type: 'raster',
                    source: `${m.id}-source`,
                    title: m.kind === 'topo' ? `Topotijdreis ${m.label}` : `Luchtfoto ${m.label}`,
                })),
            ],
        },
        state: {
            activeExclusiveLayers: { basemap: 'osm' },
            activeLayers: [{ ref: 'osm', visible: true }, { ref: first.id, visible: true }],
        },
        tools: {
            mainToolbar: {
                type: 'toolbar', enabled: true, position: 'top-left', orientation: 'vertical',
                panel: { enabled: true, label: 'Tools', position: 'after' },
                items: [
                    {
                        id: 'layerTree', type: 'layerTree', enabled: true, title: 'Catalogus', icon: 'layers',
                        tree: [
                            { label: 'Achtergrond', selectionMode: 'single', selectionGroup: 'basemap', allowNone: false, expanded: false, children: [{ layerId: 'osm' }] },
                            {
                                label: 'Topografische kaarten', expanded: true,
                                children: decades.map((decade) => ({
                                    label: decade, expanded: false,
                                    children: topo.filter((m) => decadeOf(m) === decade).map((m) => ({ layerId: m.id })),
                                })),
                            },
                            { label: 'Luchtfoto\'s', expanded: false, children: aerial.map((m) => ({ layerId: m.id })) },
                        ],
                    },
                    { id: 'layerOverview', type: 'layerOverview', enabled: true, title: 'Legenda', icon: 'card-list' },
                ],
            },
            navigation: { enabled: true },
            scale: { enabled: true },
            attribution: { enabled: true },
        },
    };
}

// --- Rewrite existing configs -----------------------------------------------------------------

const MAPPROXY = /\/mapproxy\/(topotijdreis|tijdreisfoto)\/wmts\/(?:topotijdreis|tijdreisfoto)_([0-9_]+)\//;

function serviceFor(match: RegExpExecArray): string {
    const [, kind, period] = match;
    if (kind === 'topotijdreis') return `Historische_tijdreis_${SPLIT[period]?.[0] ?? period}`;
    const aerial = AERIAL_SERVICES.find((name) => name.match(/\d{4}/)![0] === period);
    if (!aerial) throw new Error(`no aerial service for tijdreisfoto_${period}`);
    return aerial;
}

/**
 * A period MapProxy cached as one service but topotijdreis now serves as
 * several (1830_1849 asks for a token since it was re-cut). The layer is
 * renamed to the first part — id, source id, title, label and every reference
 * to them — and the other parts are added by `complete` like any missing one.
 */
const SPLIT: Record<string, string[]> = { '1830_1849': ['1830_1835', '1836_1849'] };

interface CatalogEntry { kind: 'topo' | 'aerial'; service: string; period: string; source: any }

/** A tree group listing topotijdreis layers directly, with what each item refers to. */
function topotijdreisGroups(config: any, layerService: Map<string, string>): { kind: 'topo' | 'aerial'; node: any; children: any[] }[] {
    const found: { kind: 'topo' | 'aerial'; node: any; children: any[] }[] = [];
    const visit = (node: any): void => {
        if (Array.isArray(node)) { node.forEach(visit); return; }
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node.children)) {
            const kinds = new Set(node.children.map((c: any) => layerService.get(c?.layerId)).filter(Boolean)
                .map((s: string) => (s.startsWith('Historische_tijdreis_') ? 'topo' : 'aerial')));
            if (kinds.size === 1) found.push({ kind: [...kinds][0] as 'topo' | 'aerial', node, children: node.children });
        }
        Object.values(node).forEach(visit);
    };
    visit(config.tools);
    return found;
}

/** Renames a split period's layer to its first part, everywhere it is referred to. */
function renameSplit(config: any): string[] {
    const renamed: string[] = [];
    for (const [old, [first]] of Object.entries(SPLIT)) {
        const oldId = `topotijdreis${old.replace('_', '-')}`;
        const newId = `topotijdreis${first.replace('_', '-')}`;
        if (!config.layerData.layers.some((l: any) => l.id === oldId)) continue;
        const ids = new Map([[oldId, newId], [`${oldId}-source`, `${newId}-source`]]);
        const relabel = (node: any): any => {
            if (Array.isArray(node)) return node.map(relabel);
            if (typeof node === 'string') return ids.get(node) ?? node;
            if (!node || typeof node !== 'object') return node;
            const refersToIt = node.layerId === oldId || node.id === oldId;
            const out: any = {};
            for (const [k, v] of Object.entries(node)) {
                out[k] = refersToIt && (k === 'label' || k === 'title') && v === old ? first : relabel(v);
            }
            if (node.id === oldId && node.metadata) {
                for (const k of ['label', 'title']) if (node.metadata[k] === old) out.metadata[k] = first;
            }
            return out;
        };
        Object.assign(config, relabel(config));
        renamed.push(`${oldId} → ${newId}`);
    }
    return renamed;
}

const yearOf = (period: string) => Number(period.slice(0, 4));

/**
 * Adds every topotijdreis layer the config lacks to its topotijdreis tree
 * groups, in period order, each copied from the neighbour above it (so the
 * config's own conventions for ids, titles, metadata and attribution hold).
 * Years a group already lists from another provider (PDOK's 2019 aerial
 * photo) are left alone.
 */
function complete(config: any, catalog: CatalogEntry[]): string[] {
    const layers: any[] = config.layerData.layers;
    const sources: any[] = config.layerData.sources;
    const serviceOfSource = new Map<string, string>();
    for (const s of sources) {
        const name = [s.tiles].flat().map((u: unknown) => typeof u === 'string' && /\/services\/([^/]+)\/MapServer/.exec(u)?.[1]).find(Boolean);
        if (name) serviceOfSource.set(s.id, name);
    }
    const layerService = new Map<string, string>();
    for (const l of layers) if (serviceOfSource.has(l.source)) layerService.set(l.id, serviceOfSource.get(l.source)!);
    const present = new Set(layerService.values());
    const added: string[] = [];
    for (const group of topotijdreisGroups(config, layerService)) {
        const labelled = new Set(group.children.map((c: any) => String(c.label ?? '').slice(0, 4)));
        for (const entry of catalog.filter((e) => e.kind === group.kind && !present.has(e.service))) {
            if (group.kind === 'aerial' && labelled.has(entry.period.slice(0, 4))) continue;
            const at = group.children.findIndex((c: any) => yearOf(String(c.label ?? '')) > yearOf(entry.period));
            const index = at < 0 ? group.children.length : at;
            const neighbour = [...group.children.slice(0, index)].reverse().find((c: any) => layerService.has(c.layerId))
                ?? group.children.find((c: any) => layerService.has(c.layerId));
            const templateLayer = layers.find((l) => l.id === neighbour.layerId);
            const templateSource = sources.find((s) => s.id === templateLayer.source);
            const prefix = templateLayer.id.replace(/\d{4}(-\d{4})?$/, '');
            const id = `${prefix}${entry.period.replace('_', '-')}`;
            const label = entry.period;
            const metadata = templateLayer.metadata ? { ...templateLayer.metadata } : undefined;
            if (metadata) for (const k of ['label', 'title']) if (k in metadata) metadata[k] = label;
            sources.splice(sources.indexOf(templateSource) + 1, 0, {
                ...templateSource, id: `${id}-source`, tiles: entry.source.tiles, bounds: entry.source.bounds,
                // Copy the neighbour's attribution only when it is the same kind of map.
                attribution: templateSource.attribution,
            });
            layers.splice(layers.indexOf(templateLayer) + 1, 0, { ...templateLayer, id, title: label, source: `${id}-source`, ...(metadata ? { metadata } : {}) });
            group.children.splice(index, 0, { ...neighbour, label, layerId: id });
            layerService.set(id, entry.service);
            present.add(entry.service);
            labelled.add(entry.period.slice(0, 4));
            added.push(id);
            // A group named for its span ("Luchtfoto's 2006 - 2020") follows what it now holds.
            const span = typeof group.node.label === 'string' ? /(\d{4})(\s*[-–]\s*)(\d{4})/.exec(group.node.label) : null;
            if (span && yearOf(entry.period) > Number(span[3])) group.node.label = group.node.label.replace(span[0], `${span[1]}${span[2]}${entry.period.slice(-4)}`);
        }
    }
    return added;
}

async function rewrite(files: string[]): Promise<void> {
    const generated = JSON.parse(await readFile(path.join(outDir, 'topotijdreis.json'), 'utf8'));
    const byService = new Map<string, { tiles: string[]; bounds: number[] }>();
    const catalog: CatalogEntry[] = [];
    for (const source of generated.layerData.sources) {
        const name = /\/services\/([^/]+)\/MapServer/.exec(source.tiles[0])?.[1];
        if (!name) continue;
        byService.set(name, source);
        const topo = /^Historische_tijdreis_(.+)$/.exec(name);
        catalog.push({ kind: topo ? 'topo' : 'aerial', service: name, period: topo ? topo[1] : name.match(/\d{4}/)![0], source });
    }
    for (const file of files) {
        const full = path.join(outDir, file);
        const text = await readFile(full, 'utf8');
        const config = JSON.parse(text);
        let count = 0;
        const missing = new Set<string>();
        const visit = (node: any): void => {
            if (Array.isArray(node)) { node.forEach(visit); return; }
            if (!node || typeof node !== 'object') return;
            const urls = [node.url, node.tiles].flat().filter((u): u is string => typeof u === 'string');
            const match = urls.map((u) => MAPPROXY.exec(u)).find(Boolean);
            if (match && node.type === 'raster') {
                const service = serviceFor(match);
                const target = byService.get(service);
                if (!target) { missing.add(service); return; }
                delete node.url;
                // The old sources capped zoom at MapProxy's cache; the reprojected one derives it from the grid.
                delete node.maxzoom;
                node.tiles = target.tiles;
                node.bounds = target.bounds;
                count++;
                return;
            }
            Object.values(node).forEach(visit);
        };
        visit(config);
        const renamed = renameSplit(config);
        const added = complete(config, catalog);
        const left = (JSON.stringify(config).match(/\/mapproxy\/(topotijdreis|tijdreisfoto)\//g) ?? []).length;
        console.log(`${file}: ${count} sources rewritten, ${added.length} layers added${renamed.length ? `, renamed ${renamed.join(', ')}` : ''}${left ? `, ${left} MapProxy topotijdreis urls left` : ''}${missing.size ? `, no service for ${[...missing].join(', ')}` : ''}`);
        if (added.length && process.argv.includes('--verbose')) console.log(`  added: ${added.join(' ')}`);
        if (write && (count || added.length || renamed.length)) await writeFile(full, JSON.stringify(config, null, 2) + (text.endsWith('\n') ? '\n' : ''));
    }
    if (!write) console.log('Dry run; pass --write to change the files.');
}

// --- Main ------------------------------------------------------------------------------------

const args = process.argv.slice(2);
const write = args.includes('--write');
const outIndex = args.indexOf('--out');
const outDir = path.resolve(outIndex >= 0 ? args[outIndex + 1] : 'public/config');
const rewriteIndex = args.indexOf('--rewrite');
if (rewriteIndex >= 0) {
    await rewrite(args.slice(rewriteIndex + 1).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--out'));
    process.exit(0);
}

const results = await pool(services, measure);
const failed = results.filter((r): r is { service: Service; error: string } => 'error' in r);
const measured = results.filter((r): r is Measured => !('error' in r));
const grids = groupGrids(measured);

for (const g of grids) {
    const levels = new Map<number, number>();
    for (const m of g.members) levels.set(m.maxLevel, (levels.get(m.maxLevel) ?? 0) + 1);
    console.log(`${g.name}: ${g.members.length} services, origin ${g.origin.join(', ')}, ${g.lods.length} levels; measured maxlevel ${[...levels].sort((a, b) => a[0] - b[0]).map(([l, n]) => `${l}×${n}`).join(' ')}`);
}
const extents = new Map<string, number>();
for (const m of measured.filter((x) => x.kind === 'topo')) extents.set(m.bounds.join(', '), (extents.get(m.bounds.join(', ')) ?? 0) + 1);
console.log(`topo bounds: ${[...extents].map(([b, n]) => `[${b}]×${n}`).join(' ')}`);
for (const m of measured.filter((x) => x.kind === 'aerial')) console.log(`  ${m.name}: maxlevel ${m.maxLevel}, bounds ${m.bounds.join(', ')}`);
for (const f of failed) console.warn(`left out ${f.service.name}: ${f.error}`);
console.log(`${measured.length} layers (${measured.filter((m) => m.kind === 'topo').length} topo, ${measured.filter((m) => m.kind === 'aerial').length} aerial), ${failed.length} left out`);

if (!write) {
    console.log('Dry run; pass --write to write topotijdreis.json and data/tms/ under', outDir);
} else {
    await mkdir(path.join(outDir, 'data/tms'), { recursive: true });
    for (const g of grids) await writeFile(path.join(outDir, 'data/tms', `${g.name}.json`), JSON.stringify(tileMatrixSet(g), null, 2) + '\n');
    await writeFile(path.join(outDir, 'topotijdreis.json'), JSON.stringify(buildConfig(measured), null, 2) + '\n');
    console.log('Wrote', path.join(outDir, 'topotijdreis.json'), 'and', grids.length, 'tile matrix sets');
}
