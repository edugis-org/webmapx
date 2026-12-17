import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { readFileSync } from 'fs';

const _mlVersion = JSON.parse(readFileSync('./node_modules/maplibre-gl/package.json', 'utf8')).version;
const _mlMajor = parseInt(_mlVersion.split('.')[0]);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Keeps the config repository's own plumbing out of the built site.
 *
 * public/config is a checkout of webmapx-configs, and Vite copies publicDir
 * verbatim — which would put its .git (2.8 MB of history), CI workflow,
 * validation script and package.json on the deployed server. Only the configs
 * and their assets belong there.
 */
function pruneConfigCheckout() {
  const INTERNALS = ['.git', '.github', '.gitignore', 'scripts', 'package.json', 'package-lock.json', 'node_modules'];
  return {
    name: 'webmapx-prune-config-checkout',
    apply: 'build',
    closeBundle() {
      const configDir = path.resolve(__dirname, 'dist', 'config');
      if (!fs.existsSync(configDir)) return;
      for (const entry of INTERNALS) {
        fs.rmSync(path.join(configDir, entry), { recursive: true, force: true });
      }
    },
  };
}

export default defineConfig({
  base: './', // Set base to relative path for correct asset loading
  // gdal3.js is imported only by the spatial worker, and Vite's dependency scan
  // does not follow workers, so it was discovered on first use — in a UI run,
  // while other pages were mid-test. Re-optimizing then gives every module a new
  // version hash, and a page that already loaded the old ones fails its next
  // lazy import: tool-draw lost its drawn point whenever an Analysis test shared
  // its shard. Listing it here optimizes it at startup instead.
  optimizeDeps: {
    // geotiff and fzstd for the same reason: the COG decode worker imports them.
    include: ['gdal3.js', 'geotiff', 'fzstd'],
    ...(_mlMajor >= 6 ? { exclude: ['maplibre-gl'] } : {}),
  },
  server: {
    // The UI test runner starts its own dev server on this same working tree.
    // Any file changing under it — an edit, a checkout, a stash, another
    // session sharing the checkout — made Vite reload the page in the middle
    // of a step, reported as "Execution context was destroyed, most likely
    // because of a navigation": an intermittent failure that looked like a
    // Cesium bug because Cesium runs are the slowest and come last. A test run
    // wants the code it started with, so no HMR there.
    ...(process.env.WEBMAPX_UI_TEST ? { hmr: false } : {}),
    fs: {
      allow: [
        searchForWorkspaceRoot(process.cwd()),
        path.resolve(__dirname, '../webmapx-configs'),
      ],
    },
  },
  plugins: [
    pruneConfigCheckout(),
    // Configure the plugin to copy Shoelace assets
    viteStaticCopy({
      targets: [
        {
          src: 'node_modules/@shoelace-style/shoelace/dist/assets',
          // Assets will be copied to dist/shoelace-assets/assets
          dest: 'shoelace-assets' 
        },
        {
          // Cesium runtime assets (Workers, Assets, Widgets, ThirdParty, Cesium.js)
          // are required at runtime and are copied from node_modules so CI builds
          // (e.g. GitHub Pages) do not depend on local public/cesium setup.
          src: 'node_modules/cesium/Build/Cesium/**',
          dest: 'cesium'
        },
        // gdal3.js's WASM runtime is NOT copied here. The `?url` imports in
        // spatial.worker.ts already make Vite emit those three files as hashed
        // assets beside the worker, and the worker addresses them there — so
        // copying them to /gdal3 as well shipped 38 MB twice, with the second
        // copy referenced by nothing.
      ]
    })
  ],
  build: {
    // Output directory for the production build
    outDir: 'dist',
    rollupOptions: {
      input: {
        main: 'index.html',
        setup: 'testpages/setup.html',
        preview: 'testpages/preview.html',
      },
      output: {
        manualChunks(id) {
          // Reached only through a dynamic import, when a Parquet file is opened or
          // OpenLayers draws a pmtiles:// or cog:// source. Naming no chunk lets them
          // and their libraries split off lazily; inside webmapx-shared or the
          // adapter chunk they would load with every page.
          if (id.includes('/src/utils/geoparquet') || id.includes('/src/map/openlayers-services/archive-layers') || id.includes('/src/map/openlayers-services/hillshade')) {
            return;
          }
          if (
            id.includes('/src/store/') ||
            id.includes('/src/config/') ||
            id.includes('/src/utils/') ||
            id.includes('/src/map/IMap')
          ) {
            return 'webmapx-shared';
          }

          if (!id.includes('node_modules') && !id.includes('/src/map/')) {
            return;
          }

          if (id.includes('/src/map/maplibre-') || id.includes('/src/map/maplibre-services/')) {
            return 'maplibre-adapter';
          }
          if (id.includes('/src/map/openlayers-') || id.includes('/src/map/openlayers-services/')) {
            return 'openlayers-adapter';
          }
          if (id.includes('/src/map/leaflet-') || id.includes('/src/map/leaflet-services/')) {
            return 'leaflet-adapter';
          }
          if (id.includes('/src/map/cesium-') || id.includes('/src/map/cesium-services/')) {
            return 'cesium-adapter';
          }

          if (id.includes('node_modules/maplibre-gl')) {
            return 'vendor-maplibre-core';
          }
          if (id.includes('node_modules/ol-mapbox-style')) {
            return 'vendor-openlayers-style';
          }
          if (id.includes('node_modules/ol/')) {
            return 'vendor-openlayers-core';
          }
          if (id.includes('node_modules/leaflet')) {
            return 'vendor-leaflet';
          }
          if (id.includes('node_modules/@allmaps/maplibre/')) {
            return 'vendor-allmaps-maplibre';
          }
          if (id.includes('node_modules/@allmaps/openlayers/')) {
            return 'vendor-allmaps-openlayers';
          }
          if (id.includes('node_modules/@allmaps/leaflet/')) {
            return 'vendor-allmaps-leaflet';
          }
          if (id.includes('node_modules/@allmaps/render/')) {
            return 'vendor-allmaps-render';
          }
          if (id.includes('node_modules/@allmaps/warpedmaplayer/')) {
            return 'vendor-allmaps-warped';
          }
          if (
            id.includes('node_modules/@allmaps/stdlib/') ||
            id.includes('node_modules/@allmaps/transform/') ||
            id.includes('node_modules/@allmaps/project/') ||
            id.includes('node_modules/@allmaps/annotation/') ||
            id.includes('node_modules/@allmaps/iiif-parser/') ||
            id.includes('node_modules/@allmaps/id/') ||
            id.includes('node_modules/@allmaps/types/') ||
            id.includes('node_modules/@allmaps/triangulate/')
          ) {
            return 'vendor-allmaps-foundation';
          }
          if (id.includes('node_modules/@allmaps/')) {
            return 'vendor-allmaps-core';
          }
          if (
            id.includes('node_modules/@mapbox/') ||
            id.includes('node_modules/@maplibre/') ||
            id.includes('node_modules/earcut') ||
            id.includes('node_modules/pbf') ||
            id.includes('node_modules/vt-pbf') ||
            id.includes('node_modules/supercluster') ||
            id.includes('node_modules/geojson-vt') ||
            id.includes('node_modules/potpack') ||
            id.includes('node_modules/gl-matrix') ||
            id.includes('node_modules/kdbush')
          ) {
            return 'vendor-maplibre-support';
          }
          if (id.includes('node_modules/lit') || id.includes('node_modules/@lit')) {
            return 'vendor-lit';
          }
          if (id.includes('node_modules/@shoelace-style')) {
            return 'vendor-shoelace';
          }
        }
      }
    }
  },
});
