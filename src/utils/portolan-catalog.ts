/**
 * The folders and layers of a Portolan catalog, for a layer tree node of type `portolan`
 * (docs/adr/0001-portolan-catalogs.md, "Addendum: a library in the layer tree").
 *
 * The node's URL is the `catalog.json` of a whole library, or of one folder in it (a folder is
 * a sub-catalog with a `catalog.json` of its own). A single `collection.json` is accepted too.
 *
 * A static catalog has no search and no "list everything": each folder names only its own
 * children. PolderGIS publishes a flat index beside the root catalog (`rel: pg:index`), which
 * gives the whole tree in one request; a folder finds it through its `root` link. Catalogs of
 * other tools are read folder by folder. Nothing here depends on the index being there.
 *
 * No DOM and no fetching of its own (`get` is passed in), so it runs in the unit tests.
 */

/** `auto`: everything when there is an index, else per folder. `all`: always everything. `on-expand`: always per folder. */
export type PortolanLoad = 'auto' | 'all' | 'on-expand';
export const PORTOLAN_LOAD_MODES: readonly PortolanLoad[] = ['auto', 'all', 'on-expand'];

/** Catalog documents read for one `all` node without an index; folders beyond it load when opened. */
export const MAX_CATALOGS = 200;
const PARALLEL = 8;
const INDEX_REL = 'pg:index';

type Json = Record<string, unknown>;
export type GetJson = (url: string) => Promise<unknown>;

export interface PortolanFilter {
  /** Address every path in the lists is relative to: the folder of the node's own catalog. */
  base: string;
  allowed: string[];
  denied: string[];
}

export interface PortolanLayerEntry { type: 'layer'; title: string; url: string; kind?: string }
/** `children` is absent while the folder has not been read. */
export interface PortolanFolderEntry { type: 'folder'; title: string; url: string; children?: PortolanEntry[] }
export type PortolanEntry = PortolanLayerEntry | PortolanFolderEntry;
export interface PortolanTree { title?: string; children: PortolanEntry[] }

const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

/** Only http(s): hrefs come from catalog JSON, which is not ours. */
function httpUrl(href: unknown, base: string): string | undefined {
  if (!str(href)) return undefined;
  try {
    const url = new URL(href as string, base);
    url.hash = '';
    return /^https?:$/.test(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** The address of the folder a document is in, with a trailing slash. */
const folderOf = (url: string): string => new URL('.', url).href;
/** Folder name in the address of a catalog or collection: `…/kadaster/adressen/collection.json` → `adressen`. */
const nameOf = (url: string): string => decodeURIComponent(folderOf(url).split('/').slice(-2, -1)[0] ?? '');

export function layerList(value: string | string[] | undefined): string[] {
  const list = Array.isArray(value) ? value : (value ?? '').split(',');
  return list.map((s) => s.trim().replace(/^\.?\/+|\/+$/g, '')).filter(Boolean);
}

export function portolanFilter(node: { url: string; allowedLayers?: string | string[]; deniedLayers?: string | string[] }): PortolanFilter {
  return { base: folderOf(node.url), allowed: layerList(node.allowedLayers), denied: layerList(node.deniedLayers) };
}

/** Path of a catalog or collection below the node's own catalog: `kadaster/adressen`; null when it is elsewhere. */
function pathBelow(url: string, base: string): string[] | null {
  const folder = folderOf(url);
  if (!folder.startsWith(base)) return null;
  return folder.slice(base.length).split('/').filter(Boolean).map(decodeURIComponent);
}

/**
 * Does a list entry name this layer or folder, or a folder it is in? An entry with a `/` is a
 * path from the node's catalog; one without is the name of a layer or folder at any depth.
 */
function names(entry: string, path: string[]): boolean {
  if (!entry.includes('/')) return path.includes(entry);
  const parts = entry.split('/');
  return parts.length <= path.length && parts.every((p, i) => p === path[i]);
}

/** Whether a layer passes the node's `allowedLayers` and `deniedLayers`; denied wins. */
export function passesFilter(url: string, filter: PortolanFilter): boolean {
  // A collection elsewhere has no path here; its own name is all there is to go by.
  const path = pathBelow(url, filter.base) ?? [nameOf(url)];
  if (filter.denied.some((d) => names(d, path))) return false;
  return filter.allowed.length === 0 || filter.allowed.some((a) => names(a, path));
}

/** Whether a folder can hold a layer that passes; a folder that cannot is not shown. */
function folderMayPass(url: string, filter: PortolanFilter): boolean {
  const path = pathBelow(url, filter.base) ?? [nameOf(url)];
  if (filter.denied.some((d) => names(d, path))) return false;
  if (filter.allowed.length === 0) return true;
  return filter.allowed.some((a) => {
    if (names(a, path) || !a.includes('/')) return true; // a bare name may be at any depth below
    const parts = a.split('/');
    return path.every((p, i) => p === parts[i]); // on the way to the allowed path
  });
}

/**
 * Whether a tree node offers a collection: in its catalog and not filtered out. A permalink
 * names a collection by its URL, and only what the configuration offers may be opened that way.
 */
export function nodeOffers(node: { url: string; allowedLayers?: string | string[]; deniedLayers?: string | string[] }, collectionUrl: string): boolean {
  const url = httpUrl(collectionUrl, node.url); // normalised: `..` must not climb out of the folder
  if (!url || url !== collectionUrl) return false;
  if (url === node.url) return true;
  const filter = portolanFilter(node);
  return url.startsWith(filter.base) && passesFilter(url, filter);
}

function position(entry: PortolanEntry, filter: PortolanFilter): number {
  const path = pathBelow(entry.url, filter.base) ?? [nameOf(entry.url)];
  const own = path[path.length - 1];
  const at = filter.allowed.findIndex((a) => a === path.join('/') || a === own);
  return at < 0 ? Infinity : at;
}

/** What `allowedLayers` names, in its order; then folders before layers, by title. */
function sorted(entries: PortolanEntry[], filter: PortolanFilter): PortolanEntry[] {
  const keyed = entries.map((e) => ({ e, at: position(e, filter) }));
  keyed.sort((a, b) => {
    if (a.at !== b.at) return a.at < b.at ? -1 : 1;
    if (a.e.type !== b.e.type) return a.e.type === 'folder' ? -1 : 1;
    return a.e.title.localeCompare(b.e.title, undefined, { numeric: true, sensitivity: 'base' });
  });
  return keyed.map((k) => k.e);
}

const linksOf = (doc: Json): Json[] => (Array.isArray(doc.links) ? doc.links.filter(isRecord) : []);
const linkUrl = (doc: Json, rel: string, base: string): string | undefined =>
  httpUrl(linksOf(doc).find((l) => l.rel === rel)?.href, base);

/** The kind a collection document shows by its assets, for catalogs that do not name it in the link. */
function kindOf(doc: Json): string | undefined {
  return str(doc['pg:kind']);
}

/** One level of the tree, from a catalog's `child` links. */
async function childrenOf(doc: Json, url: string, get: GetJson, filter: PortolanFilter): Promise<PortolanEntry[]> {
  const entries = await Promise.all(linksOf(doc).filter((l) => l.rel === 'child').map(async (link): Promise<PortolanEntry | null> => {
    const href = httpUrl(link.href, url);
    if (!href) return null;
    const title = str(link.title);
    const file = new URL(href).pathname.split('/').pop();
    // The file name tells a layer from a folder; a catalog using other names is asked.
    let collection = file === 'collection.json';
    let name = title;
    let kind = str(link['pg:kind']);
    if (!collection && file !== 'catalog.json') {
      const child = await get(href).catch(() => null);
      if (!isRecord(child)) return null;
      collection = child.type === 'Collection';
      name ??= str(child.title);
      kind ??= kindOf(child);
    }
    name ??= nameOf(href);
    if (collection) return passesFilter(href, filter) ? { type: 'layer', title: name, url: href, ...(kind ? { kind } : {}) } : null;
    return folderMayPass(href, filter) ? { type: 'folder', title: name, url: href } : null;
  }));
  return sorted(entries.filter((e): e is PortolanEntry => e !== null), filter);
}

/** The tree below `folderUrl` from a PolderGIS index; null when the index does not cover that folder. */
export function treeFromIndex(index: unknown, indexUrl: string, folderUrl: string, filter: PortolanFilter): PortolanEntry[] | null {
  if (!isRecord(index) || index.type !== INDEX_REL || !Array.isArray(index.layers)) return null;
  const base = folderOf(folderUrl);
  const isRoot = base === folderOf(indexUrl);
  const folders = new Map<string, PortolanFolderEntry & { children: PortolanEntry[] }>();
  let covered = isRoot;
  for (const f of Array.isArray(index.folders) ? index.folders.filter(isRecord) : []) {
    const url = httpUrl(f.href, indexUrl);
    if (!url) continue;
    const dir = folderOf(url);
    if (dir === base) covered = true;
    if (!dir.startsWith(base) || dir === base) continue;
    const path = Array.isArray(f.path) ? f.path : [];
    folders.set(dir, { type: 'folder', title: str(path[path.length - 1]) ?? nameOf(url), url, children: [] });
  }
  const root: PortolanEntry[] = [];
  /** The list of the nearest folder the index knows above an address. */
  const listFor = (dir: string): PortolanEntry[] => {
    for (let up = folderOf(new URL('..', dir).href); up.startsWith(base) && up !== base; up = new URL('..', up).href) {
      const parent = folders.get(up);
      if (parent) return parent.children;
    }
    return root;
  };
  for (const layer of index.layers.filter(isRecord)) {
    const url = httpUrl(layer.href, indexUrl);
    const kind = str(layer.kind);
    // Tile services listed in a library are not Portolan collections.
    if (!url || kind === 'service' || layer.format === 'item') continue;
    const dir = folderOf(url);
    if (!dir.startsWith(base)) continue;
    covered = true;
    if (!passesFilter(url, filter)) continue;
    listFor(dir).push({ type: 'layer', title: str(layer.title) ?? nameOf(url), url, ...(kind ? { kind } : {}) });
  }
  if (!covered) return null;
  for (const [dir, folder] of folders) listFor(dir).push(folder);
  return tidy(root, filter);
}

/** Sorts every level and leaves out folders that turned out to hold nothing. */
function tidy(entries: PortolanEntry[], filter: PortolanFilter): PortolanEntry[] {
  const kept = entries.flatMap((e): PortolanEntry[] => {
    if (e.type === 'layer' || !e.children) return [e];
    const children = tidy(e.children, filter);
    return children.length ? [{ ...e, children }] : [];
  });
  return sorted(kept, filter);
}

/** Reads every folder below, at most `MAX_CATALOGS` documents; the rest keeps no `children` and is read when opened. */
async function walk(children: PortolanEntry[], get: GetJson, filter: PortolanFilter, max: number): Promise<PortolanEntry[]> {
  const seen = new Set<string>();
  let queue = children.filter((e): e is PortolanFolderEntry => e.type === 'folder');
  while (queue.length && seen.size < max) {
    const batch = queue.splice(0, Math.min(PARALLEL, max - seen.size)).filter((f) => !seen.has(f.url) && !!seen.add(f.url));
    const found = await Promise.all(batch.map(async (folder) => {
      const doc = await get(folder.url).catch(() => null);
      if (!isRecord(doc)) return []; // stays unread: opening it tries again and shows the error
      folder.children = await childrenOf(doc, folder.url, get, filter);
      return folder.children.filter((e): e is PortolanFolderEntry => e.type === 'folder');
    }));
    queue = [...queue, ...found.flat()];
  }
  return tidy(children, filter);
}

/** Reads a node's catalog, folder or collection: its title, and its children as far as `load` says. */
export async function readPortolanTree(
  url: string,
  get: GetJson,
  options: { load?: PortolanLoad; filter?: PortolanFilter; maxCatalogs?: number } = {},
): Promise<PortolanTree> {
  const load = options.load ?? 'auto';
  const filter = options.filter ?? portolanFilter({ url });
  const doc = await get(url);
  if (!isRecord(doc) || (doc.type !== 'Catalog' && doc.type !== 'Collection')) throw new Error('not a Portolan catalog');
  const title = str(doc.title) ?? str(doc.id);
  const withTitle = (children: PortolanEntry[]): PortolanTree => ({ ...(title ? { title } : {}), children });

  if (doc.type === 'Collection') {
    const kind = kindOf(doc);
    return withTitle([{ type: 'layer', title: title ?? nameOf(url), url, ...(kind ? { kind } : {}) }]);
  }

  if (load !== 'on-expand') {
    // The index hangs on the root catalog; a folder reaches it through its `root` link. Any
    // failure on the way only means reading the folders themselves.
    try {
      let indexUrl = linkUrl(doc, INDEX_REL, url);
      const rootUrl = linkUrl(doc, 'root', url);
      if (!indexUrl && rootUrl && rootUrl !== url) {
        const root = await get(rootUrl);
        if (isRecord(root)) indexUrl = linkUrl(root, INDEX_REL, rootUrl);
      }
      const children = indexUrl ? treeFromIndex(await get(indexUrl), indexUrl, url, filter) : null;
      if (children) return withTitle(children);
    } catch { /* no usable index */ }
  }

  const children = await childrenOf(doc, url, get, filter);
  return withTitle(load === 'all' ? await walk(children, get, filter, options.maxCatalogs ?? MAX_CATALOGS) : children);
}

/** The items of a collection that are layers of their own, as rows of the tree. */
export function itemEntries(items: { title: string; url: string }[], filter: PortolanFilter): PortolanLayerEntry[] {
  return items.filter((item) => passesFilter(item.url, filter)).map((item) => ({ type: 'layer', ...item }));
}

/** Why a layer of this kind cannot be switched on; undefined when it can, or when only opening it will tell. */
export function notDrawableKind(kind: string | undefined): string | undefined {
  if (kind === 'table') return 'table without a map';
  return undefined;
}
