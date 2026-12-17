# Configuration

WebMapX uses JSON configuration files to define maps, data sources, layers, and tools. The app can load a page-level config via `?config=` or a per-map config via the `src` attribute on `<webmapx-map>`.

## Loading Configuration

### URL Parameter

Pass a config file via the `config` query parameter:

```
https://example.com/?config=./config/demo.json
https://example.com/?config=/api/configs/production.json
```

This applies to the **first** `<webmapx-map>` in DOM order. On pages with multiple maps, use indexed params to target specific maps (see [Multi-map pages](#multi-map-pages) below).

### Per-Map Configuration

Individual `<webmapx-map>` elements can specify their own config via the `src` attribute. See [webmapx-map](./components/webmapx-map.md) for details.

### Multi-map pages

Pages with multiple `<webmapx-map>` elements can supply a separate config URL for each map via indexed query parameters. Maps are identified by their **DOM order** — no `id` attribute required.

```
?config=<url>        config for the first map (index 0)
?config.0=<url>      same as above — explicit index 0 form
?config.1=<url>      config for the second map
?config.2=<url>      config for the third map
```

**Precedence:** the explicit indexed form (`config.0=`) takes precedence over the short alias (`config=`) when both appear in the URL.

**Example — two maps on one page:**

```html
<webmapx-map src="./config/world.json">…</webmapx-map>
<webmapx-map src="./config/inset.json">…</webmapx-map>
```

```
https://example.com/?config=https://example.com/world.json&config.1=https://example.com/inset.json
```

Maps that have no matching URL param fall back to their `src` attribute.

## Configuration File Format

A configuration file usually has four main sections:

```json
{
  "map": { ... },
  "layerData": { ... },
  "state": { ... },
  "tools": { ... }
}
```

### Map Section

Defines the base map settings.

```json
{
  "map": {
    "label": "My Map",
    "center": [4.9041, 52.3676],
    "zoom": 10,
    "minZoom": 1,
    "maxZoom": 18,
    "type": "maplibre",
    "style": {
      "sources": {
        "osm": {
          "type": "raster",
          "tiles": ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
          "tileSize": 256
        }
      },
      "layers": [
        { "id": "background", "type": "raster", "source": "osm" }
      ]
    }
  }
}
```

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `label` | string | No | Display name for the map |
| `center` | [number, number] | Yes | Initial center as [longitude, latitude] |
| `zoom` | number | Yes | Initial zoom level (0-24) |
| `minZoom` | number | No | Minimum zoom level (deprecated — use `runtimeMap.minZoom`) |
| `maxZoom` | number | No | Maximum zoom level (deprecated — use `runtimeMap.maxZoom`) |
| `type` | string | Yes | Declared adapter type in the schema: `maplibre`, `openlayers`, `leaflet`, or `cesium` |
| `style` | object or string | No | Initial background style (see below) |

At runtime, the active adapter is resolved from the map-scoped Settings preference first, then the element `adapter` attribute, then the resolved `map.type`, then the default adapter. The `type` field is part of the configuration schema and now participates in runtime selection when no explicit override is present.

#### Style Property

The `style` property defines the initial background layers for the map. It can be:

1. **An inline style object** (MapLibre-compatible format)
2. **A URL string** pointing to a style JSON file

If `style` is omitted or empty, the map starts with no background layers.

**Inline style example:**
```json
{
  "style": {
    "sources": {
      "osm": {
        "type": "raster",
        "tiles": ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        "tileSize": 256,
        "attribution": "© OpenStreetMap contributors"
      }
    },
    "layers": [
      { "id": "osm-layer", "type": "raster", "source": "osm" }
    ]
  }
}
```

**URL reference example:**
```json
{
  "style": "https://demotiles.maplibre.org/style.json"
}
```

**Style object properties:**

| Property | Type | Description |
|----------|------|-------------|
| `sources` | object | Map of source ID to source definition |
| `layers` | array | Array of layer definitions |
| `glyphs` | string | URL template for fonts (optional) |
| `sprite` | string | URL for sprite images (optional) |

**Source definition:**

| Property | Type | Description |
|----------|------|-------------|
| `type` | string | `raster`, `vector`, `geojson`, `image`, or `video` |
| `tiles` | array | Array of tile URL templates (for raster/vector) |
| `url` | string | URL to data source |
| `data` | string or object | GeoJSON URL or inline data |
| `tileSize` | number | Tile size in pixels |
| `attribution` | string | Attribution text |

**Layer definition:**

| Property | Type | Description |
|----------|------|-------------|
| `id` | string | Unique layer identifier |
| `type` | string | `raster`, `fill`, `line`, `circle`, `symbol`, or `background` |
| `source` | string | Reference to a source ID |
| `minzoom` | number | Minimum visibility zoom |
| `maxzoom` | number | Maximum visibility zoom |
| `paint` | object | Paint properties (colors, opacity, etc.) |
| `layout` | object | Layout properties |

> **Note:** The style format is compatible with MapLibre GL style specification. The `version` property is optional and defaults to 8.

### RuntimeMap Section

Optional runtime constraints on the map viewport. Prefer these over the deprecated `map.minZoom`/`map.maxZoom`/`map.minPitch`/`map.maxPitch` fields.

```json
{
  "runtimeMap": {
    "minZoom": 6,
    "maxZoom": 19,
    "minPitch": 0,
    "maxPitch": 60,
    "maxBounds": [3.2, 50.7, 7.3, 53.6]
  }
}
```

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `minZoom` | number | No | Minimum zoom level (0-24) |
| `maxZoom` | number | No | Maximum zoom level (0-24) |
| `minPitch` | number | No | Minimum pitch in degrees (0-85) |
| `maxPitch` | number | No | Maximum pitch in degrees (0-85) |
| `maxBounds` | [number, number, number, number] | No | Restricts panning and zoom-out to a bounding box: `[west, south, east, north]` in longitude/latitude degrees (MapLibre `LngLatBoundsLike` flat form) |

**`maxBounds` behavior:**

- Works across all four engines (MapLibre, OpenLayers, Leaflet, Cesium; Cesium enforcement is a soft per-frame clamp).
- "Cover" semantics: the visible map always stays inside the box. When the viewport aspect ratio differs from the box's, the whole box is never visible at once — zoom-out stops when the tighter screen dimension reaches the box edge, and the user pans along the longer axis.
- The zoom-out limit is derived from the box and viewport size automatically and re-derived when the map container resizes; an explicit `minZoom` is combined with it (the stricter one wins).
- Boxes crossing the antimeridian (`west > east`) are not supported and rejected by validation.
- If `map.center` lies outside the box, the map clamps to the box on load (validation warns about this).

### LayerData Section

Defines runtime data sources and layers. This section is tree-agnostic.

```json
{
  "layerData": {
    "sources": [ ... ],
    "layers": [ ... ]
  }
}
```

#### Sources

Data sources that layers reference.

```json
{
  "sources": [
    {
      "id": "osm-tiles",
      "type": "raster",
      "service": "xyz",
      "url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      "tileSize": 256,
      "attribution": "© OpenStreetMap contributors"
    },
    {
      "id": "earthquakes",
      "type": "geojson",
      "data": "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson",
      "attribution": "USGS"
    }
  ]
}
```

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `id` | string | Yes | Unique identifier |
| `type` | string | Yes | `raster`, `geojson`, or `vector` |
| `attribution` | string | No | Attribution text |

**Raster sources** (`type: "raster"`):
| Property | Type | Description |
|----------|------|-------------|
| `service` | string | `xyz`, `wms`, or `wmts` |
| `url` | string | Tile URL template or service endpoint |
| `tileSize` | number | Tile size in pixels (default: 256) |

**Raster tiles in another projection** (`reproject://`): a tile service published in a
projection other than the map's — such as the topotijdreis maps and aerial photos in
EPSG:28992 (Rijksdriehoekstelsel) — is drawn without a reprojecting server in between.
Put `reproject://` in front of the tile URL and name the service's tile grid after `#tms=`:

```json
{
  "id": "topotijdreis-1900",
  "type": "raster",
  "tiles": ["reproject://https://tiles.arcgis.com/tiles/nSZVuSZjHpEZZbRo/arcgis/rest/services/Historische_tijdreis_1900/MapServer/WMTS/tile/1.0.0/Historische_tijdreis_1900/default/default028mm/{z}/{y}/{x}#tms=tms/arcgis-rd-topotijdreis.json&maxlevel=11"],
  "tileSize": 256,
  "bounds": [3.027, 50.547, 7.378, 53.852],
  "attribution": "Esri Nederland; Kadaster"
}
```

| Part | Meaning |
|------|---------|
| `{z}`, `{x}`, `{y}` | The tile matrix id, column and row **of the service's own grid**, not of the map's |
| `tms=` | The grid: an [OGC TileMatrixSet](https://docs.ogc.org/is/17-083r4/17-083r4.html) JSON file (relative to the config, like every path in it), or the registered id `NetherlandsRDNewQuad` |
| `maxlevel=` | The id of the deepest level that really has tiles. Beyond it the map enlarges that level instead of requesting tiles the server does not have. Optional, but ArcGIS tile caches routinely advertise more levels than they hold — check by requesting a tile, not by reading `maxLOD` |
| `bounds` | Where the data is, in lon/lat. No tile outside it is ever requested; without it the validator warns |

A tile grid is specific to its service, even within one projection: ArcGIS's RD grid is not
`NetherlandsRDNewQuad` (it uses 3251.2065 m per pixel at level 0, not 3440.64), and the
topotijdreis maps and aerial photos have different origins. Write the TileMatrixSet from the
service's own description (`MapServer?f=json` → `tileInfo`). The projection must be one webmapx
knows (`src/utils/epsg-definitions.ts`).

Supported on all four engines. OpenLayers reprojects the tiles itself; on MapLibre, Leaflet and
Cesium a background worker does the same work, so the map stays responsive while tiles are warped.

**GeoJSON sources** (`type: "geojson"`):
| Property | Type | Description |
|----------|------|-------------|
| `data` | string or object | URL to GeoJSON file or inline GeoJSON |

**Vector sources** (`type: "vector"`):
| Property | Type | Description |
|----------|------|-------------|
| `url` | string | URL to vector tiles or TileJSON |

#### Layers

There are three layer types. All share common base properties.

**Common base properties:**

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `id` | string | Yes | Unique identifier (referenced by tool tree nodes) |
| `type` | string | Yes | Layer type — see below |
| `title` | string | No | Display name (used in legend and tree when no `label` override is set) |
| `singleGroup` | string | No | Exclusive group key — adding this layer removes any existing layer with the same key |
| `fallbackLayerId` | string | No | Layer to use if this one fails to load |
| `metadata` | object | No | Engine-specific or custom metadata |
| `metadata.queryable` | boolean | No | `false` keeps this layer out of the info tool — see [Feature info](#feature-info-metadataqueryable) |

---

**Standard layer** (`type: "raster"` | `"fill"` | `"line"` | `"circle"` | `"symbol"` | `"background"` | `"fill-extrusion"` | `"heatmap"`)

A single MapLibre-spec render layer referencing a global source.

```json
{
  "id": "osm",
  "type": "raster",
  "source": "osm-tiles",
  "title": "OpenStreetMap"
}
```

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `source` | string | Yes | Reference to a `layerData.sources` entry |
| `source-layer` | string | No | Vector tile layer name |
| `minzoom` | number | No | Minimum visibility zoom |
| `maxzoom` | number | No | Maximum visibility zoom |
| `paint` | object | No | MapLibre paint properties |
| `layout` | object | No | MapLibre layout properties |
| `filter` | array | No | MapLibre filter expression |

---

**Composite style layer** (`type: "style"`)

One or more sub-layers, optionally loaded from a remote style URL.

```json
{
  "id": "earthquakes",
  "type": "style",
  "title": "Earthquakes",
  "layers": [
    {
      "id": "eq-circles",
      "type": "circle",
      "source": "earthquake-source",
      "filter": ["==", ["get", "type"], "earthquake"],
      "paint": {
        "circle-color": "#fa6c07",
        "circle-radius": 6,
        "circle-stroke-color": "#818181",
        "circle-stroke-width": 1
      }
    }
  ]
}
```

To load a full style from a URL (e.g. a vector basemap), set `metadata.styleUrl`:

```json
{
  "id": "openfreemap-liberty",
  "type": "style",
  "title": "OpenFreeMap Liberty",
  "singleGroup": "basemap",
  "fallbackLayerId": "osm",
  "metadata": {
    "styleUrl": "https://tiles.openfreemap.org/styles/liberty"
  },
  "layers": []
}
```

| Property | Type | Description |
|----------|------|-------------|
| `layers` | array | Sub-layer specs (MapLibre-spec casing: `source-layer`, `minzoom`, `maxzoom`) |
| `sources` | object | Inline local source definitions (keyed by source id). Sub-layers referencing these keys are scoped automatically; otherwise global `layerData.sources` are used |
| `metadata.styleUrl` | string | URL of a remote MapLibre style JSON to expand at runtime |

Sub-layer properties follow the MapLibre spec (`source`, `source-layer`, `minzoom`, `maxzoom`, `paint`, `layout`, `filter`).

**Portolan collections** (`portolan://<collection.json>`)

A dataset published as a [Portolan](https://github.com/portolan-sdi/portolan-spec) collection (for example by PolderGIS) is referenced with `portolan://` in front of the URL of its `collection.json` — the same convention as `pmtiles://`. Reference the collection, never its data files: publishers put a hash in every file name, so a direct link to the PMTiles breaks at the next republication, while `collection.json` always points at the current files.

`portolan://` can stand where a style URL stands or where a source URL stands:

*The publisher's style* — a composite layer drawn in the collection's default style (the style asset with roles `style` and `default`), or a named one with `#<asset key>`:

```json
{ "id": "provinces", "type": "style", "url": "portolan://https://example.org/provinces/collection.json" }
{ "id": "provinces-labeled", "type": "style", "url": "portolan://https://example.org/provinces/collection.json#style-labeled" }
```

The layer follows the publisher: a restyle or a data fix shows up without touching the config. It takes its title, description and extent from the collection; `title` and `metadata` in the config win.

*Your own style* — `portolan://` as the `url` of a `vector` source, with ordinary layers on it. The data still follows the publisher; paint and filter are yours:

```json
"sources": [
  { "id": "bag-panden", "type": "vector", "url": "portolan://https://edugis.b-cdn.net/bag-light-pand-69d34205/collection.json" }
],
"layers": [
  {
    "id": "panden-bouwjaar", "type": "fill", "title": "Panden naar bouwjaar",
    "source": "bag-panden", "source-layer": "pand",
    "paint": { "fill-color": ["step", ["get", "bouwjaar"], "#8c2d04", 1900, "#d94801", 1945, "#fd8d3c", 1975, "#fdd0a2", 2000, "#c6dbef"] }
  },
  {
    "id": "panden-amsterdam", "type": "fill", "title": "Panden Amsterdam",
    "source": "bag-panden", "source-layer": "pand",
    "filter": ["==", ["slice", ["get", "identificatie"], 0, 4], "0363"],
    "paint": { "fill-color": "#c51b7d", "fill-opacity": 0.6 }
  }
]
```

The same thing fits in one catalog entry when the source sits inside a `style` layer — this is what **setup.html** writes when you add a Portolan layer from the Repository tab with *Own style (editable copy)*: the publisher's default style, copied into `layers`, drawing from the collection:

```json
{
  "id": "tunnels", "type": "style", "title": "Rijkswaterstaat Tunnels",
  "sources": { "data": { "type": "vector", "url": "portolan://https://data.source.coop/cholmes/portolan-nl/rijkswaterstaat/fme_disk_tunnels/collection.json" } },
  "layers": [
    { "id": "tunnels-circle", "type": "circle", "source": "data", "source-layer": "fme_disk_tunnels", "paint": { "circle-color": "#d7191c" } }
  ]
}
```

The copy is a starting point: from then on the paint is yours, and a later change to the publisher's style is not picked up. *Publisher style* in setup writes the `"type": "style", "url": "portolan://…"` form above instead, which does follow it.

The `source-layer` names are listed under `pmtiles:layers` in the collection. Attribution (producer and licence) comes from the collection unless the source sets its own.

What is drawn: the collection's PMTiles `visual` asset, of any size; or, for a small collection without one (up to 50 000 rows), its GeoParquet `data`, loaded whole as GeoJSON — such a source has no `source-layer`. A larger collection without PMTiles is not drawn and the console says why. A raster collection is drawn from its COG in the colours it names (`#style-key` picks another of its colour tables); rasters in other projections are reprojected. A collection of map sheets (one COG per item) is drawn from the sheets in view, and zoomed out as its overview or the outlines of the sheets. Vector tiles need MapLibre or OpenLayers; the catalog does not offer Portolan layers on Leaflet or Cesium.

A plain `url` pointing at a `collection.json`, without `portolan://`, is refused with a console message: a collection is not a style. A relative URL inside `portolan://` is resolved against the config file, like every other path in it.

### Feature info (`metadata.queryable`)

Clicking with the info tool asks every visible layer what lies under the
pointer. A COG answers with the value in the file, and the class the legend
gives it. `metadata.queryable: false` takes one layer out of that; leaving the
key out means yes, which is what nearly every layer wants.

```json
{
  "id": "openfreemap-liberty",
  "type": "style",
  "title": "OpenFreeMap Liberty",
  "metadata": {
    "styleUrl": "https://tiles.openfreemap.org/styles/liberty",
    "queryable": false
  },
  "layers": []
}
```

Two reasons to set it:

- **A basemap buries the answer.** A style layer is a whole map — landcover,
  water, buildings, every label — so one click on it returns a dozen features
  and the layer you were actually asking about is somewhere in the list.
- **A service that cannot answer still costs a request.** A WMS layer is asked
  over the network, once per click. When a WMS capabilities document says
  `queryable="false"`, webmapx records that for you and sends nothing; setting
  the key yourself does the same for a server that *is* willing to answer but
  whose answer you do not want on this map.

It works the same on all four engines and for every layer type — vector tiles,
GeoJSON, WMS, composite styles — and it governs **feature info only**. Analysis
tools still read the layer's data, so a basemap nobody may click is still a
layer you can clip or intersect against.

### Feature info from a point service (`metadata.getFeatureInfoUrl`)

A tile layer has no features of its own: a temperature map is only coloured
pixels. To make a click on it answer anyway, point `getFeatureInfoUrl` at a
JSON service that answers about one place. `{latitude}` and `{longitude}` are
filled in with the clicked point, and `{key-…}` from `apikeys.json` as in any
url:

```json
"metadata": {
  "getFeatureInfoUrl": "https://api.weatherapi.com/v1/current.json?key={key-weatherapi}&q={latitude},{longitude}&lang=nl",
  "attributes": {
    "translations": [
      { "name": "location.name", "translation": "locatie" },
      { "name": "current.temp_c", "translation": "temperatuur", "unit": " °C" }
    ]
  }
}
```

The answer is shown like any feature's properties. Nested values are named by
their path (`current.temp_c`), which is what `translations` refer to; with
translations present, only the translated values are shown. Layers that name
the same url share one request per click, and each shows its own translated
values. A hidden layer is not asked, since such services usually count every
request against your key. A url without `{latitude}`/`{longitude}` is treated
as a WMS GetFeatureInfo request, as before.

---

**Allmaps layer** (`type: "allmaps"`)

Renders a georeferenced historical map via the [Allmaps](https://allmaps.org) platform.

```json
{
  "id": "nyc-historical",
  "type": "allmaps",
  "title": "NYC 1836",
  "annotation": "https://annotations.allmaps.org/images/d180902cb93d5bf2"
}
```

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `annotation` | string | Yes | Allmaps annotation URL |

### Tools Section

Enables and configures UI tools.

The layer tree belongs to the layer-tree tool configuration (not `layerData`).

```json
{
  "tools": {
    "mainToolbar": {
      "type": "toolbar",
      "enabled": true,
      "items": [
        {
          "id": "layers",
          "type": "layerTree",
          "enabled": true,
          "tree": [
            {
              "label": "Base Maps",
              "expanded": true,
              "children": [
                { "label": "OpenStreetMap", "layerId": "osm" }
              ]
            },
            {
              "label": "Data Layers",
              "expanded": true,
              "children": [
                { "label": "Earthquakes", "layerId": "earthquakes" }
              ]
            }
          ]
        }
      ]
    }
  }
}
```

#### Toolbar Item `label` and `icon`

Each toolbar item can carry a human-facing `label` and a Shoelace `icon`.  
Built-in tool types (e.g. `search`, `measure`, `legend`) have sensible defaults; you only need these fields to override them or when using a custom `element`.

```json
{
  "id": "my-search",
  "type": "search",
  "label": "Zoeken",
  "icon": "search"
}
```

#### Container Items: `toolbox` and `menu`

Two item types hold other tools instead of being a tool themselves. Both take an `items` array of ordinary toolbar items, and both open in a single tool panel:

- **`toolbox`** — a horizontal scrolling row of icon buttons, with a search box once the row overflows.
- **`menu`** — a vertical list of labelled rows with drill-in submenus, a back button and a breadcrumb trail. A search box appears from 8 tools onward and matches across all levels. See [`webmapx-menu-tool`](./components/webmapx-menu-tool.md).

```json
{
  "type": "menu",
  "id": "tools",
  "label": "Tools",
  "icon": "list",
  "items": [
    { "type": "measure", "id": "measure" },
    {
      "type": "menu",
      "id": "analysis",
      "label": "Analysis",
      "icon": "diagram-3",
      "items": [
        { "type": "buffer", "id": "buffer" },
        { "type": "isochrone", "id": "isochrone" }
      ]
    }
  ]
}
```

Containers nest to any depth and may be mixed: a `menu` inside a `menu` becomes a submenu, while a nested container inside a `toolbox` is flattened into the same icon row (the toolbox has no submenu UI). Sub-item `id`s must be unique within one container.

A tool placed inside a container is not registered with the map-wide `ToolManager` — the container decides which of its sub-tools is active. Tools that read their own settings from a top-level `tools.<id>` object (such as `search`) still do so when nested.

#### 3D Tool Terrain Fallback

The `3d` tool can define engine-specific terrain fallback URLs. These URLs are only used when the map configuration does not provide a terrain layer/source for the active adapter.

```json
{
  "id": "3d",
  "type": "3d",
  "enabled": true,
  "maplibre-terrain-fallback-url": "https://example.com/raster-dem/{z}/{x}/{y}.png",
  "cesium-terrain-fallback-url": "https://example.com/cesium-terrain"
}
```

`icon` accepts either a Shoelace icon name string or an object:

| Form | Example | Notes |
|------|---------|-------|
| string | `"search"` | Uses the default Shoelace icon library |
| `{ name, library? }` | `{ "name": "star", "library": "my-lib" }` | Named icon from a registered library |
| `{ src }` | `{ "src": "/icons/custom.svg" }` | Inline SVG loaded by URL — **see security note below** |

> **Security note — `icon.src` and SVG injection**
>
> When `src` is set, Shoelace fetches the SVG file and injects it as `innerHTML`.
> SVG files can contain `<script>` elements and `on*` event-handler attributes that
> execute JavaScript in the page's origin.
>
> WebMapX blocks cross-origin `src` URLs at config-load time and logs a console
> warning if one is detected.  Same-origin SVGs are passed through without further
> sanitization.
>
> **Recommended mitigations:**
> - Prefer `name` + `library` over `src`; named icons go through Shoelace's library
>   mutator callback where you can sanitize the SVG DOM before injection.
> - If `src` is required, serve the SVG from the same origin and audit its content.
> - Add a `Content-Security-Policy` header with `script-src 'self'` to prevent
>   inline SVG scripts from executing even if a malicious file is injected:
>   ```
>   Content-Security-Policy: script-src 'self'; object-src 'none'
>   ```

#### Layer Tree Node Properties

| Property | Type | Description |
|----------|------|-------------|
| `label` | string | Display text. Optional on leaf nodes — falls back to the referenced layer's `title`, then the `layerId`. Required on group nodes (no `layerId` to fall back to) |
| `layerId` | string | Reference to a layer ID (leaf nodes) |
| `expanded` | boolean | Initial expanded state (group nodes) |
| `children` | array | Child nodes (group nodes) |
| `selectionMode` | string | Group selection mode: `multiple` (default, checkbox behavior) or `single` (radio behavior) |
| `selectionGroup` | string | Optional cross-branch exclusivity key; nodes with the same key behave as one exclusive group |
| `allowNone` | boolean | For `single` groups: whether no option may be selected (`false` by default) |
| `stackOrder` | number | Optional stable rendering slot. Lower renders below higher |

A node can also list the layers of a WMS server instead of naming them one by one. The layers are read from the server's GetCapabilities document the first time the node is opened, and appear directly in the node's parent group:

| Property | Type | Description |
|----------|------|-------------|
| `type` | string | `getcapabilities` (or `capabilities`) |
| `url` | string | The WMS GetCapabilities URL (required) |
| `allowedLayers` | string or array | WMS layer names to offer, shown in this order; a string is comma-separated. Without it every layer is offered |
| `deniedLayers` | string or array | WMS layer names to leave out |
| `tilecacheUrl` | string or array | Fetch tiles from this base URL (one per subdomain) instead of the WMS itself; the GetMap query string is appended |
| `label` | string | Optional; falls back to the `url` |

```json
{
  "label": "Ruimtelijkeplannen",
  "children": [
    {
      "type": "getcapabilities",
      "url": "https://service.pdok.nl/kadaster/plu/wms/v1_0?request=GetCapabilities&service=WMS",
      "allowedLayers": ["bestemmingsplangebied", "enkelbestemming", "dubbelbestemming"]
    }
  ]
}
```

A node can also list a whole **Portolan library**, or one folder of it: its folders and layers appear under the node as they are published, so a layer added to the library shows up without a change to the configuration.

| Property | Type | Description |
|----------|------|-------------|
| `type` | string | `portolan` |
| `url` | string | The `catalog.json` of the library, or the `catalog.json` of a folder in it (required; may be relative to the configuration file) |
| `load` | string | `auto` (default): the whole tree at once when the library has an index, as PolderGIS libraries do, otherwise each folder when it is opened. `all`: always the whole tree; without an index that is one request per folder, up to 200, and folders beyond that are read when opened. `on-expand`: always each folder when it is opened |
| `allowedLayers` | string or array | Layers and folders to offer; a string is comma-separated. Without it everything is offered |
| `deniedLayers` | string or array | Layers and folders to leave out; wins over `allowedLayers` |
| `label` | string | Optional; falls back to the title of the catalog |

```json
{
  "label": "Kadaster",
  "type": "portolan",
  "url": "https://cdn.edugis.nl/world/europe/netherlands/providers/kadaster/catalog.json",
  "deniedLayers": ["adressen"]
}
```

The two lists use the names in the address, not the titles: the layer at `…/kadaster/adressen/collection.json` is `adressen`. A name matches a layer or folder at any depth; with a `/` it is a path from the catalog the node names (`kadaster/adressen`). Naming a folder covers everything in it. Layers named in `allowedLayers` come in the order of the list; everything else is sorted by title, folders first.

Nothing is read until the node is opened or the search box is used. Search then covers every layer that has been read (title and folder names, not descriptions): with an index, or `load: "all"`, that is the whole library. Otherwise a note under the results says that unopened folders were not searched.

Layers are drawn in the publisher's style, as with `portolan://` above. Tables are listed but cannot be switched on. A collection that has no map of its own but whose STAC items are maps is a folder with a layer per item (up to 200 items; more are taken for tiles). Where the catalog does not say what a collection is, it is read when its folder is opened (folders of up to 40 collections). A layer that cannot be drawn here, such as a Zarr, says why under its name. A permalink restores a layer of the library, but only one that the configuration offers.

A catalog may link to catalogs on other hosts. The [Portolan registry](https://registry.portolan-sdi.org) is such a catalog, so one node offers every registered library: `"url": "https://registry.portolan-sdi.org/v0.1/catalogs.json", "load": "on-expand"`. Layers on another host than the node's own `url` are not restored from a permalink: a link must not be able to put any layer of the web on your map.

#### Exclusive Overlay Groups (Time-Slice Example)

Exclusive groups are not only for basemaps. They are useful for overlay time slices where exactly one timestamp should be visible.

```json
{
  "tools": {
    "mainToolbar": {
      "items": [
        {
          "id": "layers",
          "type": "layerTree",
          "tree": [
            {
              "label": "Weather",
              "expanded": true,
              "children": [
                {
                  "label": "Rainfall Timeslice",
                  "selectionMode": "single",
                  "selectionGroup": "rainfall-time",
                  "allowNone": false,
                  "stackOrder": 40,
                  "children": [
                    { "label": "10:00", "layerId": "rain-1000" },
                    { "label": "11:00", "layerId": "rain-1100" },
                    { "label": "12:00", "layerId": "rain-1200" }
                  ]
                },
                {
                  "label": "Static Overlays",
                  "selectionMode": "multiple",
                  "stackOrder": 60,
                  "children": [
                    { "label": "Road labels", "layerId": "roads-labels" },
                    { "label": "Admin boundaries", "layerId": "admin-boundaries" }
                  ]
                }
              ]
            }
          ]
        }
      ]
    }
  },
  "state": {
    "activeExclusiveLayers": {
      "rainfall-time": "rain-1100"
    },
    "activeLayers": ["roads-labels"]
  }
}
```

Order guidance when mixing exclusive and non-exclusive overlays:

- Assign each exclusive group a fixed `stackOrder` slot.
- The selected layer in that group occupies that slot.
- Non-exclusive overlays use their own group/node `stackOrder` slots.
- This keeps ordering stable when switching radio options.

#### Runtime LayerData Shape

`layerData` can be authored as arrays or as keyed objects. The loader normalizes both forms.

Array form:

```json
{
  "layerData": {
    "sources": [
      { "id": "osm", "type": "raster", "service": "xyz", "url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png" }
    ],
    "layers": [
      { "id": "osm", "type": "raster", "source": "osm", "title": "OpenStreetMap" }
    ]
  }
}
```

Object-map form (id is inferred from the key):

```json
{
  "layerData": {
    "sources": {
      "osm": { "type": "raster", "service": "xyz", "url": "https://tile.openstreetmap.org/{z}/{x}/{y}.png" }
    },
    "layers": {
      "osm": {
        "type": "raster",
        "source": "osm",
        "title": "OpenStreetMap"
      }
    }
  }
}
```

### Stories Section

Defines guided-tour content for the [`webmapx-stories-tool`](./components/webmapx-stories-tool.md) — a top-level sibling of `tools`, not nested inside it. Each story is a sequence of chapters/steps that fly the camera and toggle layer visibility/opacity/projection/terrain; step state is written in a human-readable form (`layers`, `hiddenLayers`, `view`, `transparency`, `projection`, `terrain`).

```json
{
  "stories": {
    "stories": [
      {
        "name": "Demo tour",
        "chapters": [
          {
            "id": "intro",
            "title": "Introduction",
            "steps": [
              {
                "title": "Welcome",
                "html": "<p>Use Next to continue.</p>",
                "state": {
                  "layers": ["osm"],
                  "view": { "center": [-74.0, 40.7], "zoom": 4 }
                }
              }
            ]
          }
        ]
      }
    ]
  }
}
```

See [`webmapx-stories-tool`](./components/webmapx-stories-tool.md) for the full `StoryConfig`/`StoryStepConfigState` field reference.

### Plugins Section

`plugins` lists JavaScript modules that add tools webmapx does not ship with. A
plugin's tool is then used like any other: name its id as a toolbar item, and
put its settings in the `tools` section under that same id.

```json
{
  "plugins": ["../plugins/bookmarks.js"],
  "tools": {
    "mainToolbar": {
      "type": "toolbar", "enabled": true, "position": "top-left",
      "items": [{ "type": "bookmarks" }]
    },
    "bookmarks": {
      "enabled": true,
      "views": [
        { "label": "World", "center": [0, 20], "zoom": 1.5 },
        { "label": "Amsterdam", "center": [4.9, 52.37], "zoom": 12 },
        { "label": "Eiffel Tower", "center": [2.2945, 48.8584], "zoom": 17 }
      ]
    }
  }
}
```

- **Paths are relative to the config file**, like every other path in a config.
  A plugin must come from the same site as the page, or from a trusted CDN
  (`cdn.jsdelivr.net/npm`, `unpkg.com`, `esm.sh`) — pin an exact version there.
  Anything else is skipped with a console warning.
- **A plugin is code that runs in the page**, with the same rights as webmapx
  itself. Only name plugins you trust.
- **Which settings a plugin tool takes is up to the plugin** — see its own
  documentation. The bookmarks plugin (`public/plugins/bookmarks.js`, the
  example that ships with webmapx) reads `views`: a list of `{ label, center,
  zoom }`, shown as fixed entries above the views a user saves. It has no
  built-in views, so without `views` (or with `"views": []`) only the user's own
  appear.
- The command-line validator does not run plugins, so it warns that their tool
  names are unknown. The map itself loads plugins first and does not warn.

#### Plugins in the setup page

`testpages/setup.html` handles plugins on the **Tools** tab:

1. The **Advanced: plugins** section (collapsed, at the bottom of the tab) lists the config's plugins and loads them; their
   tools appear in the toolbar and standalone lists, like built-in tools.
2. To add one, type its path (relative to the config, e.g.
   `../plugins/bookmarks.js`) and press **Add plugin**. It is written into the
   config's `plugins`. **Remove** takes it out of the config again; its tools
   stay listed until the page is reloaded, since a loaded module cannot be
   unloaded.
3. Switch on the plugin's tool in a toolbar list to place it. If the config has no
   `tools.<id>` section yet, the plugin's default settings (its template) are
   written into the config — for bookmarks: World, Amsterdam and Eiffel Tower.
4. Click the tool's **✎** to edit its settings. Simple values get a
   field; lists and objects such as `views` are edited as JSON. **OK** stores
   them in `tools.<id>`, **Reset** returns to what the config had.
5. **Update preview** shows the result; **Export ▾ → Download config** saves it.

## API Keys

Some tile services require API keys (Mapbox, OpenWeatherMap, Bing, etc.). WebMapX keeps keys out of config files using a placeholder convention and a separate `config/apikeys.json` file.

### Placeholders

In source URLs, use `{key-<name>}` where `<name>` matches a key in `apikeys.json`:

```json
{
  "url": "https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}.webp?access_token={key-mapbox}"
}
```

At load time, `{key-mapbox}` is replaced with the value of `"mapbox"` from `apikeys.json`.

### Time placeholders

Some tile services address their data by moment rather than serving "now" at a fixed address. A source URL may contain:

| Placeholder | Becomes | Example |
|---|---|---|
| `{utcdatehour}` | the hour as `yyyyMMddHH`, in UTC | `2026110211` |

```json
{
  "url": ["https://weathermaps.weatherapi.com/tmp2m/tiles/{utcdatehour}/{z}/{x}/{y}.png"]
}
```

It is filled in from the map's clock when the layer is added, so a map pinned to a moment (a permalink, the time tool) asks for that moment. A live map keeps the hour the layer was added at; it does not reload the layer every hour.

### apikeys.json

Create `config/apikeys.json` alongside your config files:

```json
{
  "mapbox": "pk.your-mapbox-token",
  "openweathermap": "your-openweathermap-key",
  "bing": "your-bing-key"
}
```

See `config/apikeys.example.json` for all supported keys. The file is optional — missing keys leave placeholders as-is. Add `config/apikeys.json` to `.gitignore` to keep keys out of source control.

### GitHub Actions / CI

To inject keys during a static build without committing them, store the full JSON as a repository secret named `APIKEYS_JSON` and write it in your workflow before building:

```yaml
- run: echo '${{ secrets.APIKEYS_JSON }}' > config/apikeys.json
- run: npm run build
```

### Key security

API keys in tile URLs are visible to anyone using browser devtools — this is inherent to client-side map apps. Restrict key usage by setting allowed referrer domains in each provider's dashboard (Mapbox token settings, Google API console, etc.).

## Validation

Configuration files are validated at load time. The validator checks:

- Required properties are present
- Values have correct types
- Cross-references are valid (e.g., `layerId` references existing layer)
- Source IDs are unique

Errors prevent the config from loading. Warnings are logged to the console.

## Example

See `config/demo.json` for a complete example configuration.

## Legacy Compatibility

- `catalog` is deprecated in favor of `layerData`.
- `catalog.tree` is deprecated in favor of `tools.*.items[].tree` on `type: "layerTree"` tool items.
- `layerset` on layer definitions is deprecated — use `type: "style"` with a `layers` array instead.
- Inline `style: { sources, layers }` on layer definitions is deprecated — use `type: "style"` with inline `sources` and `layers` instead.
- Legacy `library`/`catalogs` input is still normalized by the loader for backward compatibility.
- The loader normalizes all deprecated forms at load time; no runtime behavior changes.
