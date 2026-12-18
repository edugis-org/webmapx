# Changelog
All notable changes to this project will be documented here.

## [Unreleased]

### Added
- **Portolan collections that hold several maps.** A collection without a map of its own, whose STAC items are the maps, is a folder in the layer tree with a layer per item (`portolan://<item.json>`), in the colours the item names. COGs compressed with ZSTD are read, and the colour ramps `ylgn`, `ylorbr`, `oranges`, `purples`, `piyg` and `brbg` are known.
- **The layer tree says beforehand what cannot be drawn.** When a folder of a Portolan library is opened, its collections are read if the catalog does not say what they are (folders of up to 40), so a Zarr or a layer that is too large is greyed out with the reason instead of failing when switched on.
- **Map sheets of a Portolan library as one layer.** A collection with one image (COG) per sheet, such as aerial photos or scanned maps, is drawn from the sheets in view, on MapLibre and OpenLayers. Zoomed out it shows the overview, or the outlines of the sheets with a legend row that says to zoom in. The info tool names the sheet. In a config: `cog://<items.parquet>#mosaic:<asset>`.
- **The info tool reads rasters.** A click on a COG layer gives the class as the legend names it and the value in the file, or the values of the bands for an image. On MapLibre and OpenLayers, from the overview the map shows at that zoom.
- **Rasters of a Portolan library.** A raster collection can be switched on in the layer tree and is drawn from its COG in the colours its publisher names, with a legend: classes, ranges or a colour bar (`pg:renders`, the classification extension, or STAC's `renders`), or as hillshading. Rasters in other projections are reprojected in the browser. A config can colour a COG itself with `cog://<url>#colormap:<json>`.
- **The layer tree says why a Portolan layer cannot be switched on**, under its name, instead of a switch that springs back.
- **A Portolan library, or a folder of one, in the layer tree (`type: "portolan"`).** The node names a `catalog.json`; its folders and layers appear as they are published. `load` says how it is read: `auto` (the whole tree at once from the index PolderGIS publishes, otherwise per opened folder), `all` or `on-expand`; `allowedLayers`/`deniedLayers` choose by name or path. Nothing is read before the node is opened or searched, search finds layers in folders nobody opened, and a permalink restores a layer the configuration offers. Rows are drawn when their folder is opened: a library of 5000 layers opens in 0.3 s instead of 5.9 s (dev build).
- **Portolan collections as layers (`portolan://`).** A dataset published as a [Portolan](https://github.com/portolan-sdi/portolan-spec) collection (PolderGIS, Portolan NL, the reference catalog) is referenced by its `collection.json`, never its hashed data files: `{ "type": "style", "url": "portolan://<collection.json>[#style-key]" }` draws it in the publisher's style and follows it when republished; `portolan://` as a `vector` source url draws it under your own paint. PMTiles are drawn at any size, a small collection without them from its GeoParquet. In **setup.html** the Repository tab now adds Portolan layers (it did nothing before) with a choice beside **+ Add**: *Publisher style*, or *Own style (editable copy)*, which copies the default style into the config. A layer setup cannot add now says why instead of ignoring the click. See "Portolan collections" in `docs/user/configuration.md` and `docs/adr/0001-portolan-catalogs.md`.
- **Info tool answers for tile layers from a point service.** A layer's `getFeatureInfoUrl` containing `{latitude}`/`{longitude}` is now a JSON request about the clicked point rather than a WMS GetFeatureInfo — the EduGIS convention, which webmapx had been sending as WMS with the placeholders left in, so clicking a weather map found nothing. The answer is flattened to dotted keys (`current.temp_c`) for `attributes.translations`; layers naming the same url share one request; hidden layers are not asked. The demo configs' weather layers use it with WeatherAPI's `current.json`. See "Feature info from a point service" in `docs/user/configuration.md`.
- **`{utcdatehour}` in source urls.** Tile services that address their data by hour (WeatherAPI's weather maps: `…/tmp2m/tiles/{utcdatehour}/{z}/{x}/{y}.png`) can now be configured: the placeholder becomes the hour as `yyyyMMddHH` in UTC, taken from the map's clock when the layer is added, so a map pinned to a moment shows that moment. A live map keeps the hour it was added at rather than reloading the layer every hour. See "Time placeholders" in `docs/user/configuration.md`.
- **Street photos tool (`type: "street-photos"`).** Click a spot and the panel shows the nearest street-level photo looking at it, from [Panoramax](https://panoramax.fr) by default: an open, federated alternative to Google Street View with no API key, no account and no advertising company receiving the clicks. With `tools.street-photos.googleApiKey` the panel also offers **Google Street View** (Static API): a free metadata request first says whether there is imagery near the click, only then are images loaded, the view faces the clicked spot, and "Open larger picture" leads on to Google Maps; Google gets no coverage map and no in-page look-around, which its terms and the Static API do not allow, and a refused key or image says why. While the tool is open, the map shows where photos exist — Panoramax's own vector tiles (photographed routes from zoom 6, one dot per photo at street level; their density grid is left out, as it drew one photo as large as thousands and zoomed out it is all the tiles hold, so there the tip says to zoom in) — as a "Panoramax photos" layer that is removed when the tool closes; Leaflet and Cesium, which draw no vector tiles, say so in the panel instead. "Colour by" (Coverage, Date, Camera) recolours routes and photo dots in place, by year taken or 360°/flat, and the legend labels the classes. The pointer turns to a hand over anything clickable. A click on a photo dot shows that very photo, and the search distance follows the zoom (12 px on screen, 50–500 m), so a line clicked at city level still finds its photos. The photo enlarges in a dialog (Enter, Escape); a 360° photo, stored flattened and so distorted as an image, opens in a panorama viewer (Pannellum, lazily loaded, ~20 KB gzipped) facing the clicked spot, and can be turned. "Open in Panoramax" goes to their viewer to walk on. Its maker and licence (usually CC BY-SA 4.0) are shown with it, as the licence requires. `tools.street-photos` can set the least search distance (default 50 m), a single instance to search, and the viewer. Parsing the answer is a pure function (`utils/panoramax.ts`) with unit tests on a real answer; the browser test fakes Panoramax so the suite never depends on it being up. See [`webmapx-street-photos-tool`](docs/user/components/webmapx-street-photos-tool.md).
- **Permalinks carry the state of tools that add their own layers** — the sea level on the slider (and the age, in time mode), the deep-time age, model and plate boundaries. Their layers are no longer listed for the catalog to look up, which reported them as "could not be restored"; the tool rebuilds them from its state when the link is opened, with its panel closed and in the format the opening engine can draw. Generic: a tool opts in with `permalinkKey`, marks its layers `metadata.ownerTool`, and implements `publishToolState`/`applyToolState` (see `docs/developer/creating-tools.md`); the permalink stores them as `x`.
- **Sea level tool on OpenLayers**, and so in equal-area projections (Equal Earth, Mollweide), where a world map shows the land that emerges and drowns at its true size. The tool is unchanged: on an engine that cannot draw its `pmtiles://` archive it lends the same zones as one GeoJSON file (`geojson`, 16′, 10 MB / 0.8 MB gzipped, a release asset of edugis-org/coastal_zones), read once into the view's projection, and splits and recolours it exactly as on MapLibre. Which file is the adapter's to say: `canDrawSource` now refuses a `pmtiles://` url on engines that have not registered the protocol (`tileProtocols()`, MapLibre only) instead of accepting a layer that comes up empty.
- **Sea level tool (`type: "sealevel"`)** — a slider from the lowest sea level of the last glacial maximum (−134 m, ~21 ka) to +70 m, with step buttons, playback and a jump back to today. It drives one layer whose polygons carry the sea level at which they connect to the ocean (`flood_level`; `layer: "coastal-zones"` by default): water at or below the level, dry sea floor between it and today, everything else transparent so the basemap shows today's land and lakes. On opening, the layer is split once (`setSubLayers`) into one sublayer per class with a constant colour, and a move rewrites only the classes that cross the level — one per metre of playback. A single data-driven `fill-color` expression was re-evaluated for every feature of every loaded tile on each move; measured, a 1 m step went from ~335 ms to ~32 ms above a plain repaint. Each class is retitled by its role as it flips, so the legend reads "Sea", "Dry sea floor" and "As today" at whatever level the slider stands. Class levels default to the coastal zones ETL's (−134 m, multiples of 5 m, and 1 m from −1 to +10 m) and can be set with `levels`. With a `data` curve — a config asset of `[age ka BP, metres]` points, `utils/sea-level-curve.ts` — the tool also has a **time mode**: the slider runs through years, sets the level the curve gives for each age, names the period (last glacial maximum, meltwater pulse 1A, Younger Dryas, the Black Sea connecting, Doggerland drowning) and plays forward at 250–2,000 years per second. The demo config ships an approximation of Lambeck et al. (2014) for the last 26,000 years.
- **`pmtiles://` vector sources (MapLibre).** A vector source's `url` may name a single `.pmtiles` archive, read with HTTP range requests, so tiles need no tile server — any static host serves them. The protocol is registered once in the MapLibre adapter. A relative archive path (`pmtiles://../data/zones.pmtiles`) is resolved against the config like every other path; without that its scheme left it relative to the page.
- **Plugins add tools that behave like built-in ones.** A config's `plugins` lists module URLs — relative to the config, or on a trusted CDN — and each is loaded before the config is validated, so its tools can be named in `tools` like any other: toolbar button, panel, validator, and a place in `testpages/setup.html`, which can also add a plugin by URL and edit its settings with ⚙. A plugin calls `registerTool()` with the classes handed to its `register(api)`, and can register a `configTemplate` as its default settings; it cannot take a built-in tool's id or element. `public/plugins/bookmarks.js` is a working example (named map views). See `docs/developer/plugin-authoring.md`.
- **`webmapx-map.getLayerDefinition(layerId)`** returns a layer config-shaped, as it now stands: the definition it was added with, carrying whatever the user has since changed about it. A style edit reaches the engine and `store.mapLayers` and never the config the layer came from, so anything handing a layer on — a "copy config" button, a config editor, an export — cannot read the config and be right. Doing it by hand is the same merge every time (a composite keeps its paint per sublayer, a style edit may have *added* a label layer, a rename lives on the store entry), which is why it is one method rather than each caller's own guess at it. `visible` and `transparency` come back beside the layer rather than inside it: they are map state, which the permalink already carries, not part of what the layer is. Paint is deliberately still absent from the permalink — a data-driven `match` with dozens of stops belongs in a config file, not in a URL.
- **`metadata.queryable: false` keeps a layer out of the info tool.** One switch for every layer type and every engine — vector tiles, GeoJSON, WMS, composite styles — with absent meaning yes. It exists because "what is here?" has two different wrong answers: a basemap composite returns a dozen sublayers (landcover, water, every label) and buries the answer the click was about, and a WMS layer that cannot answer still costs a GetFeatureInfo request per click. `layer-discovery` now records `queryable: false` when a capabilities document says the layer is not queryable, so no request is sent to find that out again, and a config can set the flag on any layer — a server being willing to answer is not the same as the answer being wanted on this map. The filtering is one generic step in `DeferredQueryService`, narrowing the `layerIds` allowlist every engine's query service already honours: the vector hit test is a single native call that is filtered afterwards, while WMS layers are filtered *before* they are fetched, so a layer turned off costs no request. Feature info only — analysis still reads a layer's data through `queryLayerFeatures`, since a basemap nobody may click is still a layer to clip against. Measured on one click over a composite basemap, a WMS layer and a GeoJSON layer: 20 features and one GetFeatureInfo request became 1 feature and none.
- **Compare tool (`type: "compare"`)** — a vertical handle across the map: left of it the map as it was when the comparison started, right of it the map as you keep changing it. One camera, so every difference is a difference in content. Built as two overlaid `<webmapx-map>` elements with the upper one `clip-path`-clipped, which works on all four engines; the frozen half is reproduced by replaying the live map's clocks, layer requests, source data and `store.mapLayers` rather than by serialising a config, so paint survives. An open comparison is shareable through the permalink (`cmp=<percent>` plus the second map's ordinary `s.1` state).
- **Menu tool (`type: "menu"`)** — container tool showing its sub-tools as a labelled, drill-in list with submenus, back button, breadcrumb and cross-level search. Keyboard navigable per the ARIA menu pattern (roving tabindex, arrows, Home/End, ←/→ to walk submenus). Alternative to the toolbox's icon row; configurable in the visual builder (`testpages/setup.html`). See [`webmapx-menu-tool`](docs/user/components/webmapx-menu-tool.md).
- **GeoParquet files, dropped or named in a config.** A dropped `.parquet` file is read like a GeoJSON one, and a geojson source may name one as `geoparquet://<url>` — the `pmtiles://` convention, relative paths resolved against the config — read with HTTP range requests and handed to every engine as inline GeoJSON, like any GeoJSON source. Read with hyparquet (WKB geometry; a projected CRS is reprojected to WGS84), loaded only when a Parquet file is opened. The whole file is read into memory, as for a GeoJSON url: Parquet is a smaller download and a faster parse, not a way past that limit — a layer too large for that wants PMTiles.
- **`cog://` rasters and `pmtiles://` on OpenLayers.** A raster source may name a Cloud Optimized GeoTIFF as `cog://<url>`, written as maplibre-cog-protocol writes it: `#color:<scheme>,<min>,<max>[,c][-]` colours a single band with a ColorBrewer or CARTOColors ramp, otherwise the image is drawn as stored. MapLibre reads it through that library (`addProtocol`; the COG must be in Web Mercator), OpenLayers through its own GeoTIFF source with the same ramp (a JPEG-compressed COG's YCbCr shown as RGB, as MapLibre shows it), and it reprojects. OpenLayers now also draws `pmtiles://` archives, vector and raster, which until now only MapLibre could. A `raster-dem` source may name an elevation COG as `cog://<url>#dem` instead of `tiles`: a `hillshade` layer draws it on both engines, and MapLibre's 3D terrain uses it. Relative paths resolve against the config, the libraries load only when such a source is drawn, and Leaflet and Cesium refuse these layers as before rather than showing them empty.
- **Hillshade on OpenLayers.** A `hillshade` layer now draws on OpenLayers from any `raster-dem` source — terrarium- or mapbox-encoded `tiles` as well as a `cog://…#dem` COG — computed as MapLibre computes it: its default `standard` method with the same per-zoom steepening, latitude correction, slope curve, shadow/highlight/accent colours and light that turns with the map, so one config looks the same on both engines. As in MapLibre each tile is first turned into slope derivatives (here on the CPU as it loads, its border taken from the neighbouring tiles so edges join) and then lit on the GPU; at most 128 tiles of textures are kept, about 32 MB. Paint values are read when literal; an expression falls back to MapLibre's default.

### Fixed
- **OpenLayers: reading the features of a vector-tile layer gives the ones it draws.** The layer's own filter and source layer were ignored, so the analysis and buffer tools, the legend and the info dialog worked with every feature in the tiles, where MapLibre gives the filtered ones.
- **The spinner runs from the moment a layer is switched on.** It only followed the map engine, which knows nothing while a layer's Portolan collection or style is still being read, so a slow server gave no sign of life. The new state `layersPending` counts those layers; the map region's `aria-busy` follows it too.
- **OpenLayers: a layer's `minzoom` and `maxzoom` mean the same zoom as on MapLibre.** A layer with a `maxzoom` disappeared one level too early.
- **OpenLayers: an 8-bit COG image keeps its own colours** instead of being stretched between the statistics in the file.
- **The layer info dialog opens at once.** It first read every feature in view for one line of summary, which on a tiled layer of large polygons blocked the page for seconds (CBS land use on a 2560×1300 map: 3 to 10 s at zoom 8–11). A layer whose publisher gives a feature count shows that total (`table:row_count`, or `pg:featureCount` in PolderGIS libraries); what a tiled layer has in view is counted with a button.
- **The layer tree can switch on a Portolan layer that its catalog links to on another host**, such as every library in the Portolan registry. `webmapx-add-layer` with a `styleUrl` never worked; it does now.
- **Lines and points that cross a tile border no longer empty a read on MapLibre.** The pieces were joined with a polygon union, which throws on anything else, and the analysis, filter and buffer tools then got no features from the layer.
- **A marker's tip lands exactly on its point on MapLibre and OpenLayers.** The marker SVG sat inline in its wrapper, on the text baseline, so the wrapper grew to 40–42px for a 36px pin and the bottom-anchored marker floated 4–6px above the spot — a fixed pixel offset that looked like drift while zooming. The SVG is now `display:block`; measured in a browser, the tip and the projected point coincide on MapLibre, OpenLayers and Leaflet.
- **A vector-tile source keeps its `minzoom`, `maxzoom` and `attribution`.** `normalizeRawSource` passed only `url`/`tiles` on, although both engines' layer services read the rest, so every engine asked the server for tiles past its last level — one HTTP error per tile, and on OpenLayers nothing drawn there — instead of over-zooming that level. Found through the Panoramax coverage layer (`maxzoom: 15`), which at zoom 16–17 produced a stream of 400s on both engines.
- **Adding a layer no longer copies its inline GeoJSON.** `resolveInternalSources` and `substituteApiKeysDeep` run on every layer added and rebuilt every array they walked — every coordinate of inline data — even when nothing changed. A layer split into sublayers is added again, so the sea level zones (45 000 polygons) cost 1.1 GB after the split. Both now return what they did not change as it was, and do not look inside inline `data`, which holds no urls or keys. Measured on demo.json with OpenLayers: 1120 → 200 MB, and the tool ready in 1.1 s instead of 7.
- **The legend no longer serialises a whole GeoJSON source on every store change** (OpenLayers). Deciding whether to offer "zoom to layer" asked `getSourceData`, which on OpenLayers writes every feature back out as GeoJSON in lon/lat; the legend asked on every store change, and the sea level tool changes the store twice per class it recolours — 45 000 features, 0.5 to 13 seconds per step of the slider on demo.json. `IMap.hasSourceData(sourceId)` answers the question without building the data (OpenLayers: whether it holds the source; other engines: `getSourceData`, as before), and both legends use it. Measured on demo.json with OpenLayers, headless: 70–250 ms per class step, 41 frames a second playing at 20 m/s.
- **OpenLayers: a filtered GeoJSON sublayer draws only what its filter can pass, and only symbols are decluttered.** OpenLayers restyles a layer by running its style function over every feature of its source, so each class of the sea level layer — all sharing one 45 000-feature source — paid for all of them whenever it changed colour, and every fill was drawn again in the declutter pass each frame. A selective filter now gets a view of the shared source holding only what it may pass (`filter-prefilter.ts`, which narrows but never decides: anything it cannot evaluate is kept, and the real filter still applies); queries, data reads and writes use the shared source, and a projection switch transforms each geometry once. Measured headless while playing: main-thread work per class change from over 100 ms to a few; what remains is canvas drawing.
- **The deep-time tool registers with the ToolManager.** Its `onMapAttached` did not call the base class, so it was never registered: opening another tool did not close it, and `toolManager.activate('deeptime')` reported it not found.
- **A catalog layer requested by id is refused when the engine cannot draw it**, not only a style-backed one — the rule `isCatalogLayerSupported` already applied to what the catalog offers, now applied where every request by id arrives (stories, the config's start state, permalinks). On OpenLayers a `pmtiles://` layer came up empty and filled the console with fetch errors. The sea level tool no longer asks the catalog at all: it adopts a layer already on the map, or adds its own in the format the engine says it can draw.
- **OpenLayers: GeoJSON sublayers share one source, and a paint edit restyles in place.** Every sublayer of a GeoJSON layer got its own `VectorSource`, each fetching and parsing the file again, and every paint edit rebuilt the layer — with yet another source. A 10 MB layer split into 51 classes took half a gigabyte and crashed the tab; the legend's style editor re-downloaded a GeoJSON layer on every colour change. A projection switch now transforms a shared source once, not once per layer drawing it.
- **The map can be reached and used from the keyboard on every engine.** It is one landmark named after the config's `map.label`, the first Tab lands on it, and arrow keys pan and `+`/`-` zoom. MapLibre and Leaflet already did this; OpenLayers could not be focused and Cesium had no keyboard control at all. Where an engine handles keys itself it keeps doing so (`NavigationCapabilities.keyboard`), so a key never moves the map twice. The map region is `aria-busy` while loading, and the spinner no longer presents itself as a permanent "Loading" progress bar.
- **Tool results are announced to screen readers.** Search, info (on click), measure, geoprocessing and routing say what they found through one live region per map ("3 results for Utrecht", "Distance 12.4 km", errors included), instead of changing their panel silently.
- **Draw modes and snap say whether they are on** (`aria-pressed`), and the inset map is a single "Overview map" image rather than a second, identically named map landmark.
- **Contrast and headings:** layer names in the legend no longer turn a 4.09:1 blue on hover, tool panel titles are `h2` (headings inside no longer skip a level), and the settings panel's section headings follow suit. `scripts/ui-tests/a11y.mjs` runs axe-core with every panel open on all four engines, plus the keyboard, announcement and toggle checks axe cannot make.
- **A failed print no longer leaves its hidden page behind.** When the map could not be rendered for printing, the off-screen print page stayed in the document.
- **A toolbar item that names only its `type` opens its tool.** Without an `id` the button had no name and the tool was registered as `"undefined"`, so clicking it did nothing. The type now doubles as the id, as it already did inside a toolbox or menu.
- **Icon-only buttons have an accessible name.** The draw toolbar, the draw-layer property editor and the legend's clickable colour swatch relied on a tooltip, which screen readers do not announce as the button's name.
- **Search results add and remove their own layer.** A result row's checkbox is now a layer icon whose badge is a plus, and a green check once the result is on the map — the same button removes it again, so undoing an add never means hunting for the layer in the legend. State is carried by shape as well as colour, the button keeps one accessible name with `aria-pressed` for its state, and adding a layer deliberately does *not* open the legend: every other way of adding a layer leaves it closed, tool panels are exclusive, and on a phone the legend would replace the search results the user is still working through. The field has a × to empty the query and its results, which is what deactivating the tool used to do silently — the panel now keeps its state when you switch tools, so emptying it is an action you take rather than one that happens to you. Persistence is keyed by the result's own identity (its OSM or place id, else its title and first coordinate) rather than by the feature object, so searching the same place twice still shows it as added instead of offering a plus for a layer that is already there.
- **Every worker loads again when webmapx is not served from the site root.** The library build emitted `new Worker(new URL("/assets/…", import.meta.url))` — a root-absolute path, which ignores where `dist-lib` actually sits. On webmapx.com the file is served from `/dist-lib/assets/` and the request went to `/assets/`, a 404; on a CDN it is further away still. A Worker built from a 404 page dies at once with an *empty* error event, so the spatial worker reported "the spatial worker crashed. Try again with fewer features" — a message pointing at GDAL and the size of the data, a mile from the cause. Dropping a 2.4 MB GeoPackage of 1798 NUTS regions failed for this reason while the same file converted in 0.7 s in Node. All three workers (spatial, shapefile, EPSG lookup) were affected, and with them every GDAL-backed feature for anyone whose `dist-lib` is not at the origin root. Fixed with `base: './'`, and a build plugin now fails the build if a root-absolute asset URL reappears.
- **The style panel counts an attribute's distinct values over every feature.** It read the first 200, which for a file sorted by region id is a faithful account of the first tenth and a wrong account of the file: 1798 NUTS regions carrying 39 country codes were reported as 8, because the first 200 features are AL, AT, BE, BG, CH, CY, CZ and DE. The count is not cosmetic — it decides whether a column is offered for colouring at all and whether it is dismissed as a key. Type inference still reads a bounded sample, since a hundred thousand values prove nothing the first hundred did not. The two copies of this code (`webmapx-layer-overview`, `webmapx-layer-legend3d`) are now one `collectAttributeInfo` in `utils/attribute-info.ts`.
- **An outline colour in the legend's style editor is drawn as a line.** The fill and outline rows both rendered a filled block, so two identical swatches sat side by side saying nothing about which was which. An outline row now draws its colour as a bar across the middle of the swatch.
- **A layer with no paint gets webmapx's unstyled look, not one guess per engine.** A layer definition may carry no `paint` at all — which is exactly what a catalog that only knows the service produces, such as a harvested WFS layer (`{ type: 'fill', source, metadata }` and nothing more). Each engine then answered with its own default: MapLibre follows the style spec (`fill-color` `#000000`, opaque), while this codebase's Leaflet and Cesium factories fell back to `#3388ff`, as did the legend. So the same layer came out as an opaque black blob covering the map while its legend swatch showed blue, and two halves of one screen disagreed about its colour. `withDefaultPaint` (`src/map/default-paint.ts`) now fills the paint in once, in `BaseAdapter.addLayer`, before any engine sees it — the legend follows the layer rather than inventing a colour of its own. The values are the ones a dropped file with no style already got: a dark outline over a translucent grey fill (`#444444` at 0.3), so a layer whose style was never authored, forgotten, or lost to a bug looks the same however it arrived. Every remaining per-property fallback in the engines and the legend reads the same constants, so partial paint cannot reintroduce the split. Only a wholly absent paint is filled in, and no sub-layer is ever added: a layer that sets one property and leaves the rest to the spec means that.
- **The colour picker works inside a host page's modal `<dialog>`.** Pickr builds its popup on `document.body`, so a map embedded in someone else's modal dialog — a layer repository's preview — got a popup outside that dialog, and everything outside a modal dialog is inert. The top layer does not exempt it: inertness follows the DOM, not the paint order. The pointer fell straight through to the map canvas (measured: `elementFromPoint` over the picker returned the MapLibre canvas), Pickr's own outside-click handler then saw a path without its popup in it, and clicking anywhere on the picker closed it without changing the colour. The popup is now re-parented into the enclosing modal dialog, which makes it live again. Only a dialog in the light DOM is used, since the nano theme is a document stylesheet and the popup would come out unstyled inside a shadow root.
- **The colour picker opens above the panel that opened it.** Pickr renders its popup into `document.body` with a z-index, and the panels that open it are in the browser's top layer — the style panel is a popover, the layer dialogs are modal `<dialog>`s — so the popup was painted underneath, appearing below the map. It is now a `popover` of its own: top-layer elements stack in the order they are shown, so one opened from a panel lands on top of it. Its placement comes with that (a popover is positioned against the viewport, not the document), so Pickr's `autoReposition` is off and the popup is put beside its swatch, flipping above when there is no room below. Browsers without popover support keep the old behaviour. Both callers are covered: the styling panel and the legend's inline editor. The UA stylesheet's popover chrome — `border: solid`, `padding`, `overflow: auto`, none of which the nano theme overrides — is undone so the panel keeps its own background and box shadow rather than gaining a black frame.
- **ArcGIS Server layers answer the info tool.** ESRI's `FeatureInfoResponse` carries its values as attributes of a self-closing `<FIELDS GEOID="47143" NAME="Rhea County" .../>` element, and `parseGMLResponse` only walked child elements — of which a self-closing element has none — so a queryable ArcGIS layer returned nothing at all, silently. Attributes are now read alongside child elements. ArcGIS ignores `INFO_FORMAT=application/json` and answers this XML whatever is asked of it, so there was no JSON path that would have worked instead. Seen on the US Census TIGERweb Counties layer.
- **Modal dialogs are usable when webmapx is embedded in a host page's own modal `<dialog>`.** Layer info, permalink, save layers, draw layer and clear layers used to reparent themselves to `document.body` on open, to escape the containing block an ancestor's `backdrop-filter` creates for `position: fixed`. On a page whose own modal dialog was open, that put them outside it — where everything is inert — so they rendered behind it and could not be clicked, close button included. They now stay where they are in the DOM and rise into the top layer via a native `<dialog>` opened with `showModal()` (`src/components/internal/top-layer-dialog.ts`): top-layer elements ignore an ancestor's `backdrop-filter`, `transform` and `overflow`, and modals stack in open order, so no reparenting and no z-index. `testpages/embedded-in-modal.html` reproduces the case. `webmapx-layer-style-dialog` takes the modeless route to the same place: `popover`, plus a move to the map element so that closing the legend it was opened from no longer leaves it open-but-unrendered. It stays out of `showModal()`, which would make the map it is styling inert.
- Sub-tool containers nested inside another container are no longer dropped when building the layout — `dynamic-layout.ts` now builds sub-tools recursively.
- Modal tools nested in a container (draw, measure, info, …) no longer register with the global `ToolManager`, which previously deactivated them behind the container's back.

### Changed
- **Opening a GeoPackage no longer reads it whole first.** gdal3.js's `Gdal.open` counts every feature of every layer after opening, and a GeoPackage without `gpkg_ogr_contents` (QGIS and many other tools do not write it) is then scanned in full — and webmapx opened a multi-layer file once to list it and again per layer. The spatial worker now opens files with `GDALOpenEx` itself (`src/workers/gdal-fast-open.ts`, the approach PolderGIS uses), takes counts from `gpkg_ogr_contents` or the highest FID (shown as ≈ in the layer picker), converts a layer by name instead of `SELECT *`, and reads files through a 4 MB read-ahead buffer. Measured on a 172 MB GeoPackage (1.5 million points, no stored counts): listing its layers 8.2 s → 0.3 s, importing a 50-feature layer from it 7.0 s → 0.16 s, the 1.5-million-feature layer 35.5 s → 18.9 s.
- **The info tool marks a clicked spot with an information marker** — a round disc on a point with a white italic i, round to match the info tool's own button and italic as on the information sign — instead of a plain pin that said "here" but not "information". While the tool is open the pointer is a crosshair, whose centre is exactly where a click asks about, instead of the engine's grab hand. Generic: `MarkerOptions.glyph` (`'info'`, the plain pin by default) chooses the shape on every engine. OpenLayers, Leaflet and Cesium draw it from the shared SVG in `marker-utils.ts`; MapLibre keeps its own pin by default and uses that same SVG as a custom element for a glyph, so the sign looks the same everywhere. It keeps the pin's 24×36 box and bottom-centre tip, so no engine's anchoring changes.
- **A redesigned setup page** (`testpages/setup.html`, same URL, same config and preview mechanism). **Open ▾** / **Export ▾** menus in the top bar; a live preview beside the Tools, Map, Style and Stories settings; one card per toolbar with its own select-all and a ✎ edit button on every tool. Layers in three steps — add, arrange the Map catalog (drag, or **+ Layer** / **+ Divider** / **+ Subgroup** per group), and the layer stack the map opens with. "Update from the current view" fills in the initial view and maximum extent. Stories as one outline of chapters and steps; a step's layers follow its preview map, and a step may show a layer the catalog does not offer (marked "not in catalog").
- **Info tool: an Unpin button beside "click the same spot again".** A click still holds its result; clicking the same spot again still lets go, and so now do a visible Unpin button, shown only while a result is held, and Escape, which unpins before it closes the panel. The HOVER/PINNED badge is gone: it repeated the tip under the panel and looked like a control. Street View stays in the results when the info tool's config has a `googleApiKey`; without a key it no longer appears (it used to fall back to a plain link). For Escape, tools get a generic hook: the tool panel asks the active tool's `handleEscape()` first, and closes only when it returns false.
- **Generic code asks the adapter what an engine can do instead of checking its name.** New `IMap` methods: `canDrawSource`, `canDrawLayerType`, `getViewProjections`, `getTerrainSourceKind`, and optional `renderPrintMap`. `webmapx-map`, the print, projection and 3D tools no longer branch on `engineId`, and the print tool no longer imports `maplibre-gl` or reaches into the adapter. An engine added later declares its own support. The WMS URL builder always emits the style-spec template (`{bbox-epsg-3857}`); its `engine` parameter only ever received `'maplibre'`.
- **"Give every value a colour" is on by default** when a categorical field has more values than classes. Showing every area beats showing a fraction of them: 39 country codes over 1798 regions came out as 8 colours and a grey remainder. The cost — a colour no longer names one value, and so there is no legend — is stated under the checkbox and reversed in one click, whereas a map that quietly drew most of its data in one grey announces nothing.
- **The `flow` cartogram method no longer projects anything itself.** `@edugis/cartogram@0.1.3` bounds its own output and picks Equal Earth for world-scale data, so the projection to Equal Earth, the shrink-to-fit and the unprojection this file used to do around it all came out — with them the `plane` option and this file's only use of proj4. Measured on 177 world countries by population, ground-area error against value is 0.440% through the library on its own against 0.447% through the old route, so nothing was given up for it.

### Removed
- **`LayerSpec`, `FillPaint` and `LinePaint`**, a narrow layer dialect used only for sub-maps. `ISubMap.createLayer` now takes `SubMapLayerSpec`, a style-spec fill/line/circle/symbol layer (`source` instead of `sourceId`).
- **`<webmapx-plugin-tool>` and the tool config key `element`.** They instantiated a custom element from a config entry, but only when the page's HTML placed the host element by hand — config-built toolbars never saw them. Config `plugins` with `registerTool()` replace them: a plugin tool is named in `tools` like a built-in one. No shipped config used `element`; a config that still does now gets an "unknown key" warning.

---

## [2026 Q1–Q2] - Marker API, Info Tool, Layer Order Fixes

### Added
- **Cross-engine marker API** — create/remove markers via unified interface across all engines
- **Info tool** — click-to-inspect feature info, works on all engines
- **Geolocation tool** — position circle on all engines (MapLibre, OpenLayers, Leaflet, Cesium)
- **Search tool**
- **Attribution tool**

### Fixed
- Layer ordering for custom layers after background switches (OpenLayers, Leaflet)
- Allmaps layer-order persistence in Leaflet
- TSC warnings

### Changed
- Moved duplicate engine helper code to `src/utils/` shared modules
- Layer tree refactored: removed tree-library dependency, added tests
- Background group policy split into `single` / `exclusive` modes

---

## [2025-12-28] - Search & Geolocation Tools

### Added
- `webmapx-search` tool
- `webmapx-geolocation` tool

---

## [2025-12-24] - Cesium Adapter & Allmaps

### Added
- **Cesium adapter** — 3D globe engine support (`adapter="cesium"`)
- Allmaps WarpedMapLayer: lazy-loaded, integrated with MapLibre, OpenLayers, and Leaflet
- Measure tool support for Leaflet
- Config and favicon bundled into build output

---

## [2025-12-23] - Leaflet Adapter

### Added
- **Leaflet adapter** — full Leaflet support (`adapter="leaflet"`, `adapter="l"`)
  - `src/map/leaflet-adapter.ts`
  - `src/map/leaflet-services/MapCoreService.ts`
  - `src/map/leaflet-services/MapFactoryService.ts`
- Allmaps Amsterdam demo layer

---

## [2025-12-22] - Measure Tool

### Added
- Measure tool (distance/area) with cross-engine abstract calls
- Auto-scroll measurements into view
- Documentation for measure tool

---

## [2025-12-19] - WMS & Layer Config

### Added
- WMS layer implementation for OpenLayers
- WMS URL builder utility
- `style` property support in layer config

### Changed
- Layers config brought closer to Mapbox/MapLibre spec
- Config refactor: tools, layers, roles restructured

---

## [2025-12-14] - OpenLayers Support & Adapter Switcher

### Added
- **OpenLayers adapter** - Full OpenLayers support as an alternative to MapLibre GL
  - `src/map/openlayers-adapter.ts` - Main adapter composing OL services
  - `src/map/openlayers-services/MapCoreService.ts` - Core map functionality
  - `src/map/openlayers-services/MapFactoryService.ts` - IMap/ISource/ILayer implementations
  - `src/map/openlayers-services/MapServiceTemplate.ts` - Tool service template
- **Adapter switcher in Settings tool** - UI to switch between MapLibre and OpenLayers at runtime
  - Preserves viewport state (center, zoom) when switching
  - Stores adapter preference in localStorage
- **Zoom level normalization** - Consistent zoom levels between MapLibre (512px tiles) and OpenLayers (256px tiles)
  - Added `ZOOM_OFFSET = 1` constant to compensate for tile size difference
  - Switching adapters now shows the same geographic extent

### Changed
- `webmapx-map` now reads adapter preference from localStorage (priority: localStorage > attribute > default)
- `webmapx-settings` includes "Map Engine" dropdown with available adapters
- `adapter-registry.ts` registers OpenLayers under both `'openlayers'` and `'ol'` aliases

### Technical Notes
- MapLibre uses 512px tiles, OpenLayers/OSM uses 256px tiles
- This causes a 1-level zoom offset: OL zoom 5 ≈ MapLibre zoom 4
- The adapter normalizes this internally so tools see consistent "logical" zoom levels

---

## [2025-12-14] - Architecture Refactoring

### Added
- `IMapFactory` interface for creating map instances via OOP API
- `IMap` interface with methods: `setViewport`, `createSource`, `getSource`, `createLayer`, `getLayer`, `onReady`, `destroy`
- `ISource` interface with `id` property and `setData` method
- `ILayer` interface with `id` property, `getSource`, and `remove` methods
- `MapCreateOptions`, `LayerSpec`, `FillPaint`, `LinePaint` types in `IMapInterfaces.ts`
- `MapLibreMap`, `MapLibreLayer`, `MapLibreSource` implementations in `MapFactoryService.ts`
- Consumer-side throttling in `webmapx-inset-map` tool

### Changed
- **Architecture:** Adapter is now thin wrapper only, tools contain all composite logic
- `IMapAdapter` now exposes `mapFactory: IMapFactory` instead of `inset: IInsetController`
- `MapCoreService` now handles all event normalization (view + pointer events)
- Removed throttling from adapter layer - consumers decide rate-limiting
- Refactored `webmapx-inset-map` to use new architecture:
  - Tool creates map via `adapter.mapFactory.createMap()`
  - Tool creates sources/layers via `map.createSource()` and `map.createLayer()`
  - Tool manages its own throttling
  - Tool contains all zoom/scale calculation logic

### Removed
- `IInsetController` interface from `IMapAdapter`
- `MapInsetController.ts` - logic moved to `webmapx-inset-map` tool
- `MapPointerController.ts` - merged into `MapCoreService`
- `MapRegistry.ts` - no longer needed with OOP API
- `GeoJSONSourceService.ts` - consolidated into `IMap.createSource`
- `LayerService.ts` - consolidated into `IMap.createLayer`
- `IGeoJSONSourceService` and `ILayerService` interfaces
- Throttling from `MapCoreService` (moved to consumers)

## [Unreleased]

## [2025-12-06]
### Added
- `ROADMAP.md` to outline goals and milestones.
- `DEV_JOURNAL.md` to track session context and decisions.
 - Mermaid architecture diagram and legend in `docs/DEVELOPER_GUIDE.md`.

### Changed
- Exposed `zoomController` via adapter and bound to core internally; removed unsafe casts.
- `IMapCore.initialize` accepts `{ center, zoom, styleUrl }`; `src/app.js` configures OSM demo style and non-default viewport.
