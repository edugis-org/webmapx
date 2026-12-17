import { LitElement, html, css, nothing } from 'lit';
import type { TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';

import '@shoelace-style/shoelace/dist/components/tree/tree.js';
import '@shoelace-style/shoelace/dist/components/tree-item/tree-item.js';
import '@shoelace-style/shoelace/dist/components/switch/switch.js';
import '@shoelace-style/shoelace/dist/components/spinner/spinner.js';
import '@shoelace-style/shoelace/dist/components/input/input.js';
import '@shoelace-style/shoelace/dist/components/icon/icon.js';
import { accentControlStyles } from './internal/accent-control-styles';
import { formLabelStyles } from './internal/form-label-styles';

import type { TreeNodeConfig, TreeSelectionMode } from '../config/types';
import type { WebmapxMapElement } from './webmapx-map';
import type { IMap } from '../map/IMapInterfaces';
import type { LayerAddEvent, LayerRemoveEvent } from '../store/map-events';
import type { DiscoveredLayer } from '../utils/layer-discovery';
import { itemEntries, notDrawableKind, portolanFilter, readPortolanTree, type PortolanEntry, type PortolanFilter, type PortolanLoad } from '../utils/portolan-catalog';
import { deriveLayerSwatch, splitLayerTitle, swatchStyle } from '../utils/layer-swatch';


/** Most collections of one opened folder that are read to see what they are. */
const MAX_COLLECTIONS_READ = 40;

type CapsStatus = { status: 'loading' } | { status: 'error'; error: string } | { status: 'loaded'; children: LayerNode[]; title?: string };

export interface LayerNode {
    label?: string;
    children?: LayerNode[];
    layerId?: string;
    selectionMode?: TreeSelectionMode;
    selectionGroup?: string;
    allowNone?: boolean;
    stackOrder?: number;
    checked?: boolean;
    expanded?: boolean;
    separator?: boolean;
    /**
     * 'getcapabilities' or 'capabilities' — lazy-loads WMS layers from a GetCapabilities URL;
     * 'portolan' — the folders and layers of a Portolan catalog
     */
    type?: string;
    /** WMS GetCapabilities URL, or the catalog.json of a Portolan library or folder (required with a `type`) */
    url?: string;
    /** How a 'portolan' node reads its catalog (default 'auto'). */
    load?: PortolanLoad;
    /** WMS layer names, or names/paths of Portolan layers and folders, to include (whitelist). Comma-separated string or array. */
    allowedLayers?: string | string[];
    /** The same, to exclude (blacklist). Comma-separated string or array. */
    deniedLayers?: string | string[];
    /** Override tile fetch base URL(s) — WMS query string from capabilities is appended to each. */
    tilecacheUrl?: string | string[];
    /** Inline layer payload for nodes discovered from WMS capabilities (not catalog-based). */
    layerSpec?: Record<string, unknown>;
    /** Why this layer cannot be switched on; shown under its name. */
    unavailable?: string;
    /** On a folder the tree made itself from a 'portolan' node: that node's lists, relative to its own catalog. */
    portolanFilter?: PortolanFilter;
    /** A collection whose catalog does not say what it is: its address, until it has been read. */
    unread?: string;
    /** A folder whose rows are drawn when it is first opened: a library may hold thousands of layers. */
    drawWhenOpened?: boolean;
}

type SelectionContext = {
    selectionMode: TreeSelectionMode;
    selectionGroup: string | null;
    exclusiveGroupKey: string | null;
    allowNone: boolean;
    stackOrder?: number;
};

type LayerCheckDetail = {
    layerInformation: { layer: unknown };
    checked: boolean;
    selectionGroup?: string;
    selectionMode?: TreeSelectionMode;
    stackOrder?: number;
};

type LayerSupportStatus = 'unknown' | 'checking' | 'supported' | 'unsupported';

/**
 * Layer tree component that displays a hierarchical tree of map layers.
 *
 * Can receive tree data in two ways:
 * 1. Via `tree` property (external control)
 * 2. Automatically from parent webmapx-map's config (declarative usage)
 */
@customElement('webmapx-layer-tree')
export class WebmapxLayerTree extends LitElement {
    /** Externally provided tree data (takes precedence over config) */
    @property({ type: Array }) tree: LayerNode[] = [];

    /** Optional tool id to bind this component to a specific layerTree tool config entry */
    @property({ type: String, attribute: 'tool-id' }) toolId: string | null = null;

    /** Tree data loaded from config */
    @state() private configTree: TreeNodeConfig[] = [];

    /** Current search query (filters tree by label) */
    @state() private searchQuery = '';

    /** Explicit show/hide override for the search box from tool config */
    private showSearchConfig: boolean | undefined;

    /** Leaf-count threshold above which the search box is shown when not explicitly configured */
    private searchThreshold = 8;

    private configHandler: ((e: Event) => void) | null = null;
    private addLayerFailedHandler: ((e: Event) => void) | null = null;
    private mapReadyHandler: ((e: Event) => void) | null = null;
    private adapter: IMap | null = null;
    private unsubscribeLayerAdd: (() => void) | null = null;
    private unsubscribeLayerRemove: (() => void) | null = null;
    private readonly nodeByKey = new Map<string, LayerNode>();
    private readonly supportStatusByLayerId = new Map<string, LayerSupportStatus>();
    @state() private readonly capsCache = new Map<string, CapsStatus>();
    /** Keys of the `drawWhenOpened` folders that have been opened. */
    private readonly openedFolders = new Set<string>();
    /** The lists of the node each Portolan layer was found under. */
    private readonly collectionFilters = new Map<string, PortolanFilter>();
    /** Layers whose last switching on failed; the row says why until it is tried again. */
    private readonly failedLayers = new Set<string>();
    private readonly pendingSupportChecks = new Set<string>();
    private readonly supportQueue: string[] = [];
    private supportChecksInFlight = 0;
    private readonly maxConcurrentSupportChecks = 3;
    private didQueueRootSupportChecks = false;

    static styles = [accentControlStyles, formLabelStyles, css`
        :host {
            display: block;
            height: auto; /* let parent control available height */
            overflow: visible; /* do not create a nested scroll container */
            padding: var(--webmapx-tool-padding, 0.25rem);
            box-sizing: border-box;
            background: var(--webmapx-layer-tree-bg, var(--color-surface, #fff));
            border-left: 1px solid var(--color-border-light, #e2e7ec);
            width: 100%; /* inherit panel width; avoid forcing overflow */
            margin: 0;
            font-size: var(--webmapx-layer-tree-font-size, 0.8rem);
            --sl-font-size-medium: var(--webmapx-layer-tree-font-size, 0.8rem);
            --sl-font-size-small: var(--webmapx-layer-tree-font-size, 0.8rem);
            --sl-tree-item-label-font-size: var(--webmapx-layer-tree-font-size, 0.8rem);
        }
        sl-tree {
            display: block;
            height: auto;
            overflow: visible;
            box-sizing: border-box;
            /* The chevron is drawn a few px inside its 16px expand button, behind
               the row's 3px selection edge, so the tree read as indented against
               the panel's subtitle. Pulled left by that inset, the top-level
               chevrons line up with the subtitle's first letter. */
            margin-inline-start: calc(-1 * var(--webmapx-layer-tree-chevron-inset, 0.4rem));
            /* One level indents exactly one expand button (16px), and a layer
               row drops the empty expand slot it never uses: a layer's swatch
               then starts under its group's name, and a subgroup's chevron
               under its parent's name. Was 20px plus the empty slot, so layers
               sat 20px right of their group's title. */
            --indent-size: var(--webmapx-layer-tree-indent, 16px);
        }
        sl-tree-item:not(.group-item):not(.separator-item)::part(expand-button) {
            display: none;
        }
        sl-tree-item::part(item) {
            padding-top: 0;
            padding-bottom: 0;
            min-height: 1.25rem;
        }
        /* Groups. A top-level group after the first starts with a gap, so an
           opened group's end — and the next one's start — is visible at a
           glance. Whitespace
           only: a divider line was tried and found busier. Nested groups get a
           smaller gap. */
        sl-tree > sl-tree-item.group-item ~ sl-tree-item.group-item {
            margin-top: var(--webmapx-layer-tree-group-gap, var(--webmapx-space-md, 0.75rem));
        }
        /* Every group name, nested ones included, reads as a heading. */
        sl-tree-item.group-item > span {
            font-weight: 600;
        }
        sl-tree-item sl-tree-item.group-item ~ sl-tree-item.group-item {
            margin-top: var(--webmapx-space-xs, 0.25rem);
        }
        /* The control sits at the row's trailing edge, as in the legend, which
           takes growth at BOTH levels. Shoelace's label part is a <slot> that
           its own stylesheet gives display:flex — so the slot, not the slotted
           control, is the flex item of the row, and it shrink-wraps unless
           told to grow. Widening only the control (or only the slot) leaves
           the switch mid-row. */
        sl-tree-item::part(label) {
            font-size: var(--webmapx-layer-tree-font-size, 0.8rem);
            line-height: 1.2;
            flex: 1 1 auto;
            min-width: 0;
        }
        sl-switch,
        .layer-radio {
            flex: 1 1 auto;
            width: 100%;
            min-width: 0;
        }
        sl-tree-item::part(expand-button) {
            padding: 0;
        }
        /* Visibility is a state you flip, not a selection you tick — the switch
           says "this layer is on the map" the way the legend rows do. Sized
           down from the Shoelace default so the tree keeps its density, and
           pointed at the webmapx accent rather than the Shoelace primary. */
        sl-switch {
            --width: 1.75rem;
            --height: 1rem;
            --thumb-size: 0.75rem;
            --sl-input-height-medium: 1rem;
            --sl-color-primary-600: var(--color-primary, #2b6c8f);
            --sl-color-primary-500: var(--color-primary, #2b6c8f);
        }
        /* row-reverse rather than the order property, so the DOM keeps control-then-label
           (which is what Shoelace's own label/for wiring and the keyboard
           handler expect) while the eye reads name-then-switch. */
        sl-switch::part(base) {
            width: 100%;
            flex-direction: row-reverse;
            justify-content: space-between;
            gap: 0.4rem;
        }
        sl-switch::part(control) {
            flex: none;
        }
        sl-switch::part(label) {
            font-size: var(--webmapx-layer-tree-font-size, 0.8rem);
            line-height: 1.2;
            padding-left: 0;
            margin-inline-start: 0;
            flex: 1;
            min-width: 0;
        }
        /* A layer row reads as a map thing, not a filename: a derived colour
           swatch, the human name, and the technical qualifier demoted to a
           muted second line. */
        .layer-row {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            min-width: 0;
        }
        /* The derived colour arrives as --swatch-bg rather than an inline
           background shorthand, because the shorthand would reset the
           background-image that the raster/unknown kinds layer on top. */
        .layer-swatch {
            flex: none;
            width: 1.125rem;
            height: 1.125rem;
            border-radius: var(--webmapx-radius-xs, 3px);
            background: var(--swatch-bg, var(--color-background-tertiary, #e9edf1));
            /* The hairline is the swatch's own edge; a layer that states an
               outline colour (boundaries: transparent fill, coloured line)
               replaces it with a thicker ring in that colour, so the row shows
               both what the layer fills and what it draws around it. */
            box-shadow: inset 0 0 0 var(--swatch-border-width, 1px)
                var(--swatch-border, rgba(16, 24, 40, 0.16));
        }
        .layer-swatch[data-kind='line'] {
            height: 0.3125rem;
            border-radius: 999px;
        }
        .layer-swatch[data-kind='circle'] {
            border-radius: 50%;
            width: 0.875rem;
            height: 0.875rem;
            /* Centred in the square swatch's 1.125rem, so names line up after
               a round swatch as after a square one. */
            margin-inline: 0.125rem;
        }
        /* A real tile (or a style's paper colour) stood in for the hatch.
           Cover + centre so an 18px box shows the middle of the tile, which at
           this size reads as the layer's average colour. */
        .layer-swatch[data-kind='preview'] {
            background-size: cover;
            background-position: center;
            background-repeat: no-repeat;
        }
        /* Nothing derivable: a small hatch says "a layer" without pretending
           to know what colour it is. */
        .layer-swatch[data-kind='raster'],
        .layer-swatch[data-kind='unknown'] {
            background-image: repeating-linear-gradient(45deg,
                rgba(16, 24, 40, 0.16) 0 2px, transparent 2px 5px);
        }
        .layer-text {
            display: flex;
            flex-direction: column;
            min-width: 0;
            line-height: 1.2;
        }
        .layer-name,
        .layer-qualifier {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .layer-qualifier {
            font-size: 0.9em;
            color: var(--color-text-muted, #6b7681);
        }

        .tree-separator {
            display: flex;
            align-items: center;
            gap: 0.4em;
            width: 100%;
            /* A divider label sits centred on its line, in regular weight and a
               size below the layer names: it divides, it is not a heading
               (group names are the bold ones). */
            font-weight: 400;
            font-size: 0.9em;
            color: var(--color-text-muted, #6b7681);
            padding: 0.25rem 0 0.1rem;
            pointer-events: none;
            user-select: none;
        }
        .tree-separator::before {
            content: '';
            flex: 1;
            min-width: 8px;
            height: 1px;
            background: currentColor;
            opacity: 0.35;
        }
        .tree-separator::after {
            content: '';
            flex: 1;
            min-width: 8px;
            height: 1px;
            background: currentColor;
            opacity: 0.35;
        }
        sl-tree-item.separator-item::part(item) {
            cursor: default;
        }
        sl-tree-item.separator-item::part(expand-button) {
            display: none;
        }
        sl-tree-item.separator-item::part(label) {
            flex: 1;
            min-width: 0;
        }
        /* Same trailing-edge alignment as the switch above, so an exclusive
           background row and a toggleable overlay row line up in one column. */
        .layer-radio {
            display: flex;
            flex-direction: row-reverse;
            justify-content: space-between;
            align-items: center;
            width: 100%;
            gap: 0.4rem;
            font: inherit;
            color: inherit;
            cursor: pointer;
        }
        .layer-radio > :not(input) {
            flex: 1;
            min-width: 0;
        }
        .search-note {
            margin: 0.25rem 0.5rem;
            color: var(--color-text-muted, #6b7681);
        }
        /* The gap under the filter matches the one above it, which is the
           panel's content padding (under the subtitle); a fixed 0.25rem left
           it a third of that. */
        .search {
            position: relative;
            margin-bottom: var(--webmapx-panel-content-padding, var(--webmapx-space-md, 0.75rem));
        }
        .layer-radio input[type='radio'] {
            width: 0.75rem;
            height: 0.75rem;
            margin: 0;
            flex: none;
        }
    `];

    connectedCallback(): void {
        super.connectedCallback();
        this.subscribeToConfig();
        this.subscribeToAddLayerFailed();
        this.bindToMapEvents();
    }

    disconnectedCallback(): void {
        this.unsubscribeFromConfig();
        this.unsubscribeFromAddLayerFailed();
        this.unsubscribeFromMapEvents();
        super.disconnectedCallback();
    }

    /** Returns the parent webmapx-map element */
    private get mapHost(): WebmapxMapElement | null {
        return this.closest('webmapx-map') as WebmapxMapElement | null;
    }

    /** Subscribe to config-ready events from parent map */
    private subscribeToConfig(): void {
        this.unsubscribeFromConfig();

        // Check if config is already available
        const existingTree = this.getTreeFromMapConfig(this.mapHost?.config as Record<string, unknown> | null ?? null);
        if (existingTree.length > 0) {
            this.configTree = existingTree;
            this.readSearchConfig(this.mapHost?.config as Record<string, unknown> | null ?? null);
            this.didQueueRootSupportChecks = false;
            this.queueRootLazySupportChecks();
        }

        // Listen for future config changes
        this.configHandler = (e: Event) => {
            const detail = (e as CustomEvent).detail;
            const tree = this.getTreeFromMapConfig(detail.config ?? null);
            if (tree.length > 0) {
                this.configTree = tree;
                this.readSearchConfig(detail.config ?? null);
                this.didQueueRootSupportChecks = false;
                if (this.adapter) {
                    this.syncCheckedLayersFromStore();
                }
                this.queueRootLazySupportChecks();
            }
        };

        this.mapHost?.addEventListener('webmapx-config-ready', this.configHandler);
    }

    private async bindToMapEvents(): Promise<void> {
        this.unsubscribeFromMapEvents();

        const mapHost = this.mapHost;
        if (!mapHost) return;

        const adapter = await mapHost.getAdapterAsync?.();
        if (!adapter) {
            this.subscribeToMapReady();
            return;
        }

        this.adapter = adapter;
        this.unsubscribeLayerAdd = adapter.events.on('layer-add', (e: LayerAddEvent) => {
            this.setLayerCheckedState(e.layerId, true);
        });
        this.unsubscribeLayerRemove = adapter.events.on('layer-remove', (e: LayerRemoveEvent) => {
            this.setLayerCheckedState(e.layerId, false);
        });

        this.syncCheckedLayersFromStore();
        this.queueRootLazySupportChecks();
    }

    /**
     * The support answer for a layer that brought its own definition.
     *
     * Synchronous, because there is nothing to fetch: the sources are in hand.
     * `unknown` where the map element cannot be asked, so a row is never
     * disabled on the strength of a question nobody answered.
     */
    private supportOfSpec(spec: Record<string, unknown>): LayerSupportStatus {
        const mapHost = this.mapHost;
        if (typeof mapHost?.isLayerSpecSupported !== 'function') return 'unknown';
        return mapHost.isLayerSpecSupported(spec) ? 'supported' : 'unsupported';
    }

    private getSupportStatus(layerId: string | undefined): LayerSupportStatus {
        if (!layerId) return 'unknown';
        return this.supportStatusByLayerId.get(layerId) ?? 'unknown';
    }

    private setSupportStatus(layerId: string, status: LayerSupportStatus): void {
        const current = this.supportStatusByLayerId.get(layerId);
        if (current === status) {
            return;
        }
        this.supportStatusByLayerId.set(layerId, status);
        this.requestUpdate();
    }

    private collectLayerIdsForSupport(node: LayerNode): string[] {
        if (node.layerId) {
            // A layer carrying its own definition is judged from that definition
            // (`supportOfSpec`), not by looking it up in a catalog it was never
            // in — which is what asking here would do.
            return node.layerSpec ? [] : [node.layerId];
        }

        const children = Array.isArray(node.children) ? node.children : [];
        const layerIds: string[] = [];
        for (const child of children) {
            if (!child.layerId && child.expanded !== true) {
                continue;
            }
            layerIds.push(...this.collectLayerIdsForSupport(child));
        }
        return layerIds;
    }

    private queueSupportCheck(layerId: string): void {
        const status = this.getSupportStatus(layerId);
        if (status === 'supported' || status === 'unsupported' || status === 'checking') {
            return;
        }
        if (this.pendingSupportChecks.has(layerId)) {
            return;
        }

        this.pendingSupportChecks.add(layerId);
        this.supportQueue.push(layerId);
        this.pumpSupportQueue();
    }

    private pumpSupportQueue(): void {
        while (this.supportChecksInFlight < this.maxConcurrentSupportChecks && this.supportQueue.length > 0) {
            const layerId = this.supportQueue.shift();
            if (!layerId) {
                continue;
            }
            void this.runSupportCheck(layerId);
        }
    }

    private async runSupportCheck(layerId: string): Promise<void> {
        if (!this.pendingSupportChecks.has(layerId)) {
            return;
        }

        const mapHost = this.mapHost;
        if (!mapHost) {
            this.pendingSupportChecks.delete(layerId);
            return;
        }

        this.pendingSupportChecks.delete(layerId);
        this.supportChecksInFlight += 1;
        this.setSupportStatus(layerId, 'checking');

        try {
            const supported = await mapHost.isCatalogLayerSupported(layerId);
            this.setSupportStatus(layerId, supported ? 'supported' : 'unsupported');

            if (!supported) {
                this.setLayerCheckedState(layerId, false);
            }
        } catch {
            this.setSupportStatus(layerId, 'unknown');
        } finally {
            this.supportChecksInFlight = Math.max(0, this.supportChecksInFlight - 1);
            this.pumpSupportQueue();
        }
    }

    private queueRootLazySupportChecks(): void {
        if (!this.adapter) {
            return;
        }

        if (this.didQueueRootSupportChecks) {
            return;
        }

        const rootNodes = this.effectiveTree;
        if (!Array.isArray(rootNodes) || rootNodes.length === 0) {
            return;
        }

        for (const node of rootNodes) {
            if (node.layerId) {
                this.queueSupportCheck(node.layerId);
                continue;
            }

            if (node.expanded === true && Array.isArray(node.children)) {
                for (const layerId of this.collectLayerIdsForSupport(node)) {
                    this.queueSupportCheck(layerId);
                }
            }
        }

        this.didQueueRootSupportChecks = true;
    }

    private handleTreeExpand(e: Event): void {
        const target = e.target as HTMLElement | null;
        const nodeKey = target?.getAttribute?.('data-node-key');
        if (!nodeKey) {
            return;
        }

        const node = this.nodeByKey.get(nodeKey);
        if (!node) {
            return;
        }

        for (const layerId of this.collectLayerIdsForSupport(node)) {
            this.queueSupportCheck(layerId);
        }
    }

    private subscribeToMapReady(): void {
        if (this.mapReadyHandler) return;
        const mapHost = this.mapHost;
        if (!mapHost) return;

        this.mapReadyHandler = () => {
            this.unsubscribeFromMapReady();
            void this.bindToMapEvents();
        };

        mapHost.addEventListener('webmapx-map-ready', this.mapReadyHandler);
    }

    private unsubscribeFromMapReady(): void {
        if (!this.mapReadyHandler) return;
        this.mapHost?.removeEventListener('webmapx-map-ready', this.mapReadyHandler);
        this.mapReadyHandler = null;
    }

    private unsubscribeFromMapEvents(): void {
        this.unsubscribeFromMapReady();
        this.unsubscribeLayerAdd?.();
        this.unsubscribeLayerRemove?.();
        this.unsubscribeLayerAdd = null;
        this.unsubscribeLayerRemove = null;
        this.adapter = null;
    }

    /** Subscribe to add-layer failure events */
    private subscribeToAddLayerFailed(): void {
        this.unsubscribeFromAddLayerFailed();
        this.addLayerFailedHandler = (e: Event) => {
            const detail = (e as CustomEvent<{ layerId?: string; request?: { id?: unknown } }>).detail;
            const requestId = detail?.request?.id;
            const layerId = detail?.layerId ?? (typeof requestId === 'string' ? requestId : undefined);
            if (!layerId) return;
            this.failedLayers.add(layerId);
            this.uncheckLayerById(layerId);
            this.requestUpdate();
            // It may hold maps rather than be one: then its row becomes a folder.
            void this.readCollection(layerId, true);
        };
        this.mapHost?.addEventListener('webmapx-addlayer-failed', this.addLayerFailedHandler);
    }

    private unsubscribeFromAddLayerFailed(): void {
        if (this.addLayerFailedHandler) {
            this.mapHost?.removeEventListener('webmapx-addlayer-failed', this.addLayerFailedHandler);
            this.addLayerFailedHandler = null;
        }
    }

    /** Uncheck the UI and node state for a given layerId */
    private uncheckLayerById(layerId: string): void {
        this.setLayerCheckedState(layerId, false);
    }

    private mapTreeNodes(
        nodes: LayerNode[],
        mapper: (node: LayerNode) => LayerNode,
    ): LayerNode[] {
        let changed = false;

        const next = nodes.map((node) => {
            const mapped = mapper(node);
            if (mapped !== node) {
                changed = true;
            }
            return mapped;
        });

        return changed ? next : nodes;
    }

    private updateEffectiveTree(mapper: (node: LayerNode) => LayerNode): void {
        if (this.tree.length > 0) {
            const next = this.mapTreeNodes(this.tree, mapper);
            if (next !== this.tree) {
                this.tree = next;
            }
            return;
        }

        const source = this.configTree as LayerNode[];
        const next = this.mapTreeNodes(source, mapper);
        if (next !== source) {
            this.configTree = next as unknown as TreeNodeConfig[];
        }
    }

    /**
     * The layers a capabilities node fetched live in `capsCache`, not in the
     * tree, so a mapper applied to the tree alone never reaches them: a layer
     * removed from the legend left its switch on.
     */
    private updateCapsChildren(mapper: (node: LayerNode) => LayerNode): void {
        let changed = false;
        for (const [key, entry] of this.capsCache) {
            if (entry.status !== 'loaded') continue;
            const children = this.mapTreeNodes(entry.children, mapper);
            if (children !== entry.children) {
                this.capsCache.set(key, { ...entry, children });
                changed = true;
            }
        }
        if (changed) this.requestUpdate();
    }

    private setLayerCheckedInNode(node: LayerNode, layerId: string, checked: boolean): LayerNode {
        let changed = false;
        let nextChildren = node.children;

        if (node.children?.length) {
            nextChildren = this.mapTreeNodes(node.children, (child) => this.setLayerCheckedInNode(child, layerId, checked));
            if (nextChildren !== node.children) {
                changed = true;
            }
        }

        if (node.layerId === layerId && node.checked !== checked) {
            return { ...node, checked, ...(nextChildren ? { children: nextChildren } : {}) };
        }

        if (changed) {
            return { ...node, ...(nextChildren ? { children: nextChildren } : {}) };
        }

        return node;
    }

    private setLayerCheckedState(layerId: string, checked: boolean): void {
        const mapper = (node: LayerNode) => this.setLayerCheckedInNode(node, layerId, checked);
        this.updateEffectiveTree(mapper);
        this.updateCapsChildren(mapper);
    }

    private syncCheckedLayersFromStore(): void {
        const activeLayerIds = Object.keys(this.adapter?.store.getState().mapLayers ?? {});
        const active = new Set(activeLayerIds);

        const syncNode = (node: LayerNode): LayerNode => {
            let changed = false;
            let nextChildren = node.children;

            if (node.children?.length) {
                nextChildren = this.mapTreeNodes(node.children, syncNode);
                if (nextChildren !== node.children) {
                    changed = true;
                }
            }

            if (node.layerId) {
                const nextChecked = active.has(node.layerId);
                if (node.checked !== nextChecked) {
                    return { ...node, checked: nextChecked, ...(nextChildren ? { children: nextChildren } : {}) };
                }
            }

            if (changed) {
                return { ...node, ...(nextChildren ? { children: nextChildren } : {}) };
            }

            return node;
        };

        this.updateEffectiveTree(syncNode);
        this.updateCapsChildren(syncNode);
    }

    /** Unsubscribe from config events */
    private unsubscribeFromConfig(): void {
        if (this.configHandler) {
            this.mapHost?.removeEventListener('webmapx-config-ready', this.configHandler);
            this.configHandler = null;
        }
    }

    /** Returns the effective tree data (property takes precedence over config) */
    private get effectiveTree(): LayerNode[] {
        if (this.tree.length > 0) {
            return this.tree;
        }
        // TreeNodeConfig is compatible with LayerNode
        return this.configTree as LayerNode[];
    }

    private getChildSelectionContext(node: LayerNode, parentContext?: SelectionContext, nodeKey?: string): SelectionContext {
        const selectionMode = node.selectionMode ?? parentContext?.selectionMode ?? 'multiple';
        const selectionGroup = node.selectionGroup ?? parentContext?.selectionGroup ?? null;

        let exclusiveGroupKey: string | null = null;
        if (selectionMode === 'single') {
            if (selectionGroup) {
                exclusiveGroupKey = selectionGroup;
            } else if (node.children?.length) {
                exclusiveGroupKey = `tree-group:${nodeKey ?? 'root'}`;
            } else {
                exclusiveGroupKey = parentContext?.exclusiveGroupKey
                    ?? (typeof node.layerId === 'string' ? `layer:${node.layerId}` : null);
            }
        }

        return {
            selectionMode,
            selectionGroup,
            exclusiveGroupKey,
            allowNone: node.allowNone ?? parentContext?.allowNone ?? false,
            stackOrder: node.stackOrder ?? parentContext?.stackOrder,
        };
    }

    private resolveNodeLabel(node: LayerNode): string {
        if (node.label) return node.label;
        if (this.isPortolanNode(node)) {
            const entry = this.capsCache.get(this.capsKey(node));
            return (entry?.status === 'loaded' ? entry.title : undefined) ?? node.url ?? '';
        }
        if (node.layerId) {
            const info = this.getLayerInformationById(node.layerId);
            const title = (info?.layer as any)?.title;
            if (typeof title === 'string' && title) return title;
            return node.layerId;
        }
        return '';
    }

    /**
     * Renders a catalog row: derived swatch + human name + muted qualifier.
     *
     * The title is split BEFORE the "unsupported" note is appended, otherwise
     * that note would be read as the layer's technical qualifier.
     *
     * The swatch is aria-hidden so the accessible name stays the layer name
     * plus its qualifier, exactly as before this became two lines.
     */
    private renderLayerLabel(node: LayerNode, disabled: boolean): TemplateResult {
        const { name, qualifier } = splitLayerTitle(this.resolveNodeLabel(node));
        const layer = node.layerId ? this.getLayerInformationById(node.layerId)?.layer : null;
        const swatch = deriveLayerSwatch(layer ?? node.layerSpec ?? null);
        // A switch that only springs back leaves the user guessing: say why under the name.
        const failed = node.layerId !== undefined && this.failedLayers.has(node.layerId);
        const reason = node.layerId && (failed || disabled) ? this.mapHost?.getLayerFailure?.(node.layerId) : undefined;
        const note = node.unavailable ?? reason
            ?? (disabled ? 'unsupported for current engine' : failed ? 'could not be added to the map' : qualifier);

        return html`
            <span class="layer-row" title=${qualifier ? `${name} (${qualifier})` : name}>
                <span
                    class="layer-swatch"
                    data-kind=${swatch.kind}
                    style=${swatchStyle(swatch)}
                    aria-hidden="true"
                ></span>
                <span class="layer-text">
                    <span class="layer-name">${name}</span>
                    ${note ? html`<span class="layer-qualifier" role=${failed ? 'status' : nothing}>${note}</span>` : ''}
                </span>
            </span>
        `;
    }

    private getLayerInformationById(layerId: string): { layer: unknown } | null {
        const layerData = this.mapHost?.layerDataConfig;
        if (!layerData) return null;

        const layer = layerData.layers?.find(l => l.id === layerId);
        if (!layer) return null;

        return { layer };
    }

    private getTreeFromMapConfig(config: Record<string, unknown> | null): TreeNodeConfig[] {
        if (!config || typeof config !== 'object') {
            return [];
        }

        const tools = (config as { tools?: unknown }).tools;
        const treeFromTools = this.findTreeInTools(tools);
        if (treeFromTools.length > 0) {
            return treeFromTools;
        }

        // Legacy fallback: catalog-owned tree
        const legacyTree = (config as { catalog?: { tree?: TreeNodeConfig[] } }).catalog?.tree;
        return Array.isArray(legacyTree) ? legacyTree : [];
    }

    private findTreeInTools(tools: unknown): TreeNodeConfig[] {
        return this.findLayerTreeToolItem(tools)?.tree as TreeNodeConfig[] | undefined ?? [];
    }

    /**
     * Locates the layerTree tool config entry (either `tools.layerTree` or a
     * `type: 'layerTree'` item). Items are searched at any depth: a catalog
     * placed in a Tools menu or a toolbox is an item of that container, not of
     * the toolbar, and a lookup that stopped at the toolbar found no tree for
     * it — the catalog opened empty unless another one sat on a toolbar.
     */
    private findLayerTreeToolItem(tools: unknown): Record<string, unknown> | null {
        if (!tools || typeof tools !== 'object') {
            return null;
        }

        const direct = (tools as { layerTree?: Record<string, unknown> }).layerTree;
        if (direct && Array.isArray(direct.tree)) {
            return direct;
        }

        const search = (items: unknown): Record<string, unknown> | null => {
            if (!Array.isArray(items)) {
                return null;
            }
            for (const item of items) {
                if (!item || typeof item !== 'object') {
                    continue;
                }
                const toolItem = item as Record<string, unknown>;
                if (toolItem.type === 'layerTree') {
                    const itemId = typeof toolItem.id === 'string' ? toolItem.id : null;
                    const otherCatalog = this.toolId && itemId && itemId !== this.toolId;
                    if (!otherCatalog && Array.isArray(toolItem.tree)) {
                        return toolItem;
                    }
                }
                const nested = search(toolItem.items);
                if (nested) {
                    return nested;
                }
            }
            return null;
        };

        for (const entry of Object.values(tools as Record<string, unknown>)) {
            if (!entry || typeof entry !== 'object') {
                continue;
            }
            const found = search((entry as Record<string, unknown>).items);
            if (found) {
                return found;
            }
        }

        return null;
    }

    /** Reads `showSearch` / `searchThreshold` options from the layerTree tool config */
    private readSearchConfig(config: Record<string, unknown> | null): void {
        const toolItem = this.findLayerTreeToolItem((config as { tools?: unknown } | null)?.tools);
        if (!toolItem) {
            return;
        }

        if (typeof toolItem.showSearch === 'boolean') {
            this.showSearchConfig = toolItem.showSearch;
        }
        if (typeof toolItem.searchThreshold === 'number') {
            this.searchThreshold = toolItem.searchThreshold;
        }
    }

    /** Counts leaf (selectable) nodes in the tree */
    private countLeaves(nodes: LayerNode[]): number {
        let count = 0;
        for (const node of nodes) {
            if (node.separator) continue;
            if (this.isPortolanNode(node)) {
                // How many layers it holds is not known before it is read: enough to search in.
                count += this.searchThreshold + 1;
            } else if (node.children?.length) {
                count += this.countLeaves(node.children);
            } else if (node.layerId) {
                count += 1;
            }
        }
        return count;
    }

    /** Whether the search box should be shown */
    private get showSearch(): boolean {
        if (this.showSearchConfig !== undefined) {
            return this.showSearchConfig;
        }
        return this.countLeaves(this.effectiveTree) > this.searchThreshold;
    }

    /** Returns a copy of the tree containing only nodes whose label/metadata matches the query (or that have a matching descendant) */
    private filterTree(nodes: LayerNode[], query: string, path: string[] = []): LayerNode[] {
        const result: LayerNode[] = [];
        let pendingSeparator: LayerNode | null = null;

        for (const node of nodes) {
            if (node.separator) {
                pendingSeparator = node;
                continue;
            }

            if (this.isPortolanNode(node)) {
                const entry = this.capsCache.get(this.capsKey(node));
                const label = this.resolveNodeLabel(node);
                const found = entry?.status === 'loaded' ? this.filterTree(entry.children, query, [...path, label]) : [];
                // Still being read for this search, failed, or an unopened folder with a matching name.
                const keep = entry?.status === 'loaded'
                    ? found.length > 0
                    : entry !== undefined || [...path, label].join(' ').toLowerCase().includes(query);
                if (keep) {
                    if (pendingSeparator) { result.push(pendingSeparator); pendingSeparator = null; }
                    // As an ordinary group once its content is known, so only what matches is drawn.
                    result.push(entry?.status === 'loaded' ? { label, children: found, expanded: true } : node);
                }
                continue;
            }

            if (node.children?.length) {
                const filteredChildren = this.filterTree(node.children, query, [...path, this.resolveNodeLabel(node)]);
                if (filteredChildren.length > 0) {
                    if (pendingSeparator) { result.push(pendingSeparator); pendingSeparator = null; }
                    result.push({ ...node, children: filteredChildren, expanded: true });
                }
                continue;
            }

            if (this.nodeMatchesQuery(node, query, path)) {
                if (pendingSeparator) { result.push(pendingSeparator); pendingSeparator = null; }
                result.push(node);
            }
        }

        return result;
    }

    /** Whether a leaf node matches the search query, checking label, ancestor path, abstract and attribution */
    private nodeMatchesQuery(node: LayerNode, query: string, path: string[]): boolean {
        if (this.resolveNodeLabel(node).toLowerCase().includes(query)) {
            return true;
        }

        if (path.join(' ').toLowerCase().includes(query)) {
            return true;
        }

        if (!node.layerId) {
            return false;
        }

        const layer = this.getLayerInformationById(node.layerId)?.layer as
            | {
                metadata?: {
                    abstract?: string;
                    attributes?: { translations?: { name?: string; translation?: string; valuemap?: { value?: unknown; label?: string }[] }[] };
                };
                attribution?: string;
                source?: string;
            }
            | undefined;
        if (!layer) {
            return false;
        }

        if (layer.metadata?.abstract?.toLowerCase().includes(query)) {
            return true;
        }

        if (layer.attribution?.toLowerCase().includes(query)) {
            return true;
        }

        for (const translation of layer.metadata?.attributes?.translations ?? []) {
            if (translation.name?.toLowerCase().includes(query) || translation.translation?.toLowerCase().includes(query)) {
                return true;
            }
            for (const entry of translation.valuemap ?? []) {
                if (entry.label?.toLowerCase().includes(query) || String(entry.value ?? '').toLowerCase().includes(query)) {
                    return true;
                }
            }
        }

        if (typeof layer.source === 'string') {
            const sourceAttribution = this.mapHost?.layerDataConfig?.sources?.find((s) => s.id === layer.source)?.attribution;
            if (sourceAttribution?.toLowerCase().includes(query)) {
                return true;
            }
        }

        return false;
    }

    private handleSearchInput(e: Event): void {
        this.searchQuery = (e.target as HTMLInputElement).value;
        if (this.searchQuery.trim()) this.readPortolanNodesForSearch(this.effectiveTree);
    }

    private handleSearchClear(): void {
        this.searchQuery = '';
    }

    private dispatchLayerCheck(detail: LayerCheckDetail): void {
        this.dispatchEvent(new CustomEvent('add-layer', {
            detail,
            bubbles: true,
            composed: true
        }));
    }

    private getExclusiveGroupKey(node: LayerNode, context: SelectionContext): string | null {
        if (context.selectionMode !== 'single') {
            return null;
        }

        return context.exclusiveGroupKey ?? context.selectionGroup ?? (typeof node.layerId === 'string' ? `layer:${node.layerId}` : null);
    }

    private clearExclusiveSelection(
        nodes: LayerNode[],
        activeLayerId: string,
        groupKey: string,
    ): string[] {
        const removedLayerIds: string[] = [];

        const walk = (entries: LayerNode[], currentContext?: SelectionContext): void => {
            for (const entry of entries) {
                const nextContext = this.getChildSelectionContext(entry, currentContext);
                if (entry.children?.length) {
                    walk(entry.children, nextContext);
                    continue;
                }

                if (!entry.layerId || entry.layerId === activeLayerId) {
                    continue;
                }

                const entryGroupKey = this.getExclusiveGroupKey(entry, nextContext);
                if (entryGroupKey !== groupKey || entry.checked !== true) {
                    continue;
                }
                removedLayerIds.push(entry.layerId);
            }
        };

        walk(nodes, undefined);
        return removedLayerIds;
    }

    private capsKey(node: LayerNode): string {
        const load = this.isPortolanNode(node) ? `||${node.load ?? 'auto'}||${JSON.stringify(node.portolanFilter ?? null)}` : '';
        return `${node.url}||${JSON.stringify(node.allowedLayers ?? [])}||${JSON.stringify(node.deniedLayers ?? [])}${load}`;
    }

    private normalizeLayerList(value: string | string[] | undefined): string[] {
        if (!value) return [];
        if (Array.isArray(value)) return value.map(s => s.trim()).filter(Boolean);
        return value.split(',').map(s => s.trim()).filter(Boolean);
    }

    private async fetchCapabilities(node: LayerNode): Promise<void> {
        const key = this.capsKey(node);
        if (this.capsCache.has(key)) return;
        this.capsCache.set(key, { status: 'loading' });
        this.requestUpdate();

        try {
            const { discoverWms } = await import('../utils/layer-discovery');
            const layers: DiscoveredLayer[] = await discoverWms(node.url!);

            const allowed = this.normalizeLayerList(node.allowedLayers);
            const denied = new Set(this.normalizeLayerList(node.deniedLayers));

            // Normalize tilecacheUrl to array (or undefined)
            const tilecacheUrls: string[] | undefined = node.tilecacheUrl
                ? (Array.isArray(node.tilecacheUrl) ? node.tilecacheUrl : [node.tilecacheUrl])
                : undefined;

            const children: LayerNode[] = layers
                .filter(l => {
                    const id = (l.layer as any).id as string;
                    if (denied.has(id)) return false;
                    if (allowed.length > 0 && !allowed.includes(id)) return false;
                    return true;
                })
                .map(l => {
                    const layer = l.layer as any;
                    const source = { ...(l.source as any) };
                    const layerId = layer.id as string;

                    // Apply tilecacheUrl: replace base URL, keep WMS query string
                    if (tilecacheUrls && source.url) {
                        const originalUrl = Array.isArray(source.url) ? source.url[0] : source.url;
                        const qIdx = (originalUrl as string).indexOf('?');
                        const search = qIdx >= 0 ? (originalUrl as string).slice(qIdx) : '';
                        const rewritten = tilecacheUrls.map((u: string) => u + search);
                        source.url = rewritten;
                        // rasterTilesSource() sets `tiles` to the SAME array as `url` (MapLibre's
                        // WMS branch reads `tiles`, other engines read `url`) — reassigning only
                        // `.url` above left `.tiles` pointing at the original, un-rewritten array,
                        // so MapLibre kept hitting the raw WMS endpoint while every other engine
                        // correctly used the tile cache.
                        if (source.tiles) source.tiles = rewritten;
                    }

                    return {
                        label: (layer.title ?? layerId) as string,
                        layerId,
                        layerSpec: { ...layer, sources: { [source.id]: source } } as Record<string, unknown>,
                    };
                });

            // allowedLayers is the category's own list, in the order its author
            // (or the old catalog it was migrated from) gave. Capabilities order
            // is the server's -- GeoServer's is alphabetical across ~800 layers --
            // so filtering alone scrambled every category.
            if (allowed.length > 0) {
                children.sort((a, b) => allowed.indexOf(a.layerId as string) - allowed.indexOf(b.layerId as string));
            }

            this.capsCache.set(key, { status: 'loaded', children });
            // A layer may already be on the map (a permalink, another tool)
            // before its category was first opened.
            if (this.adapter) this.syncCheckedLayersFromStore();
        } catch (e) {
            this.capsCache.set(key, { status: 'error', error: e instanceof Error ? e.message : String(e) });
        }
        this.requestUpdate();
    }

    private isPortolanNode(node: LayerNode): boolean {
        return node.type === 'portolan' && !!node.url;
    }

    /** Reads a portolan node's catalog (or folder) once; after a failure, opening it again retries. */
    private async fetchPortolan(node: LayerNode, opened = false): Promise<void> {
        const key = this.capsKey(node);
        const known = this.capsCache.get(key);
        if (opened && known?.status === 'loaded') this.readCollections(known.children);
        if (known && known.status !== 'error') return;
        this.capsCache.set(key, { status: 'loading' });
        this.requestUpdate();
        try {
            const filter = node.portolanFilter ?? portolanFilter({ ...node, url: node.url! });
            const get = async (url: string): Promise<unknown> => {
                const response = await fetch(url);
                if (!response.ok) throw new Error(`HTTP ${response.status} reading ${url}`);
                return response.json();
            };
            const tree = await readPortolanTree(node.url!, get, { load: node.load, filter });
            const children = tree.children.map((entry) => this.portolanEntryNode(entry, filter));
            this.capsCache.set(key, { status: 'loaded', children, ...(tree.title ? { title: tree.title } : {}) });
            if (this.adapter) this.syncCheckedLayersFromStore();
            if (opened) this.readCollections(children);
        } catch (e) {
            this.capsCache.set(key, { status: 'error', error: e instanceof Error ? e.message : String(e) });
        }
        this.requestUpdate();
    }

    private portolanEntryNode(entry: PortolanEntry, filter: PortolanFilter): LayerNode {
        if (entry.type === 'folder') {
            return entry.children
                ? { label: entry.title, drawWhenOpened: true, children: entry.children.map((child) => this.portolanEntryNode(child, filter)) }
                : { label: entry.title, type: 'portolan', url: entry.url, load: 'on-expand', portolanFilter: filter };
        }
        // The collection's address is the layer's id: unique across libraries, the same after
        // every republication, and enough to restore the layer from a permalink.
        const id = `portolan://${entry.url}`;
        const unavailable = notDrawableKind(entry.kind);
        this.collectionFilters.set(id, filter);
        return {
            label: entry.title,
            layerId: id,
            // `layerId` resolves it like a catalog layer (legend role, order). A tree handed over
            // through the `tree` property is not in the configuration and adds it by its style, and
            // so does a collection the catalog links to elsewhere (a registry lists catalogs of
            // other hosts): by id the map only takes what lies below the node's own address.
            layerSpec: { id, styleUrl: id, ...(this.tree.length > 0 || !entry.url.startsWith(filter.base) ? {} : { layerId: id }) },
            ...(unavailable ? { unavailable } : {}),
            ...(entry.kind ? {} : { unread: entry.url }),
        };
    }

    /**
     * Reads the collections of a folder that was opened, where the catalog does not say what they
     * are, so that a row says beforehand what switching it on would only tell afterwards. A long
     * folder is left alone: there it is found out per layer, when one is switched on.
     */
    private readCollections(children: LayerNode[]): void {
        const unread = children.filter((node) => node.unread && node.layerId);
        if (unread.length > MAX_COLLECTIONS_READ) return;
        for (const node of unread) void this.readCollection(node.layerId!, false);
    }

    /** Turns the row of a collection into a folder when its items are the maps, or says why it cannot be drawn. */
    private async readCollection(layerId: string, open: boolean): Promise<void> {
        const filter = this.collectionFilters.get(layerId);
        if (!filter) return;
        const info = await import('../map/portolan-sources')
            .then(({ loadPortolanCollection }) => loadPortolanCollection(layerId.slice('portolan://'.length)))
            .then((loaded) => loaded.info, () => null); // switching it on tells what is wrong
        if (!info) return;
        const items = itemEntries(info.items ?? [], filter).map((entry) => this.portolanEntryNode(entry, filter));
        const replace = (node: LayerNode): LayerNode => {
            if (node.children?.length) {
                const children = this.mapTreeNodes(node.children, replace);
                return children === node.children ? node : { ...node, children };
            }
            if (node.layerId !== layerId) return node;
            if (items.length) return { label: node.label, children: items, ...(open ? { expanded: true } : {}) };
            if (!node.unread && !info.notDrawable) return node;
            const { unread: _read, ...known } = node;
            return { ...known, ...(info.notDrawable ? { unavailable: info.notDrawable } : {}) };
        };
        this.updateCapsChildren(replace);
        if (items.length && this.adapter) this.syncCheckedLayersFromStore();
    }

    /** A search covers a whole library where that can be read at once, also one never opened. */
    private readPortolanNodesForSearch(nodes: LayerNode[]): void {
        for (const node of nodes) {
            if (this.isPortolanNode(node)) void this.fetchPortolan(node);
            else if (node.children?.length) this.readPortolanNodesForSearch(node.children);
        }
    }

    /** Whether folders are left that no search has looked in, because nobody opened them yet. */
    private hasUnreadFolders(nodes: LayerNode[]): boolean {
        return nodes.some((node) => {
            if (!this.isPortolanNode(node)) return !!node.children && this.hasUnreadFolders(node.children);
            const entry = this.capsCache.get(this.capsKey(node));
            return entry?.status === 'loaded' ? this.hasUnreadFolders(entry.children) : entry?.status !== 'loading';
        });
    }

    private renderPortolanNode(node: LayerNode, context: SelectionContext, nodeKey: string): TemplateResult {
        const entry = this.capsCache.get(this.capsKey(node));
        // `expanded` in the configuration fires no expand event.
        if (node.expanded && !entry) queueMicrotask(() => { void this.fetchPortolan(node, true); });
        let children: TemplateResult;
        if (!entry || entry.status === 'loading') {
            children = html`<sl-tree-item disabled><sl-spinner style="font-size:0.85rem"></sl-spinner> Loading…</sl-tree-item>`;
        } else if (entry.status === 'error') {
            children = html`<sl-tree-item disabled style="color:var(--sl-color-danger-600)">⚠ ${entry.error}</sl-tree-item>`;
        } else if (entry.children.length === 0) {
            children = html`<sl-tree-item disabled>No layers</sl-tree-item>`;
        } else {
            children = html`${entry.children.map((child, i) => this.renderNode(child, context, `${nodeKey}.${i}`))}`;
        }
        return html`
            <sl-tree-item class="group-item" ?expanded=${node.expanded} data-node-key=${nodeKey}
                @sl-expand=${(e: Event) => { if (e.target === e.currentTarget) void this.fetchPortolan(node, true); }}>
                <span @click=${(e: Event) => {
                    const item = (e.currentTarget as HTMLElement).closest('sl-tree-item') as (HTMLElement & { expanded?: boolean }) | null;
                    if (item) { item.expanded = !item.expanded; }
                }} style="cursor:pointer">${this.resolveNodeLabel(node)}</span>
                ${children}
            </sl-tree-item>`;
    }

    private isCapsNode(node: LayerNode): boolean {
        return (node.type === 'getcapabilities' || node.type === 'capabilities') && !!node.url;
    }

    /** The layers of a capabilities node, rendered in place of the node itself. */
    private renderCapsLayers(node: LayerNode, context: SelectionContext, nodeKey: string): TemplateResult {
        const cacheEntry = this.capsCache.get(this.capsKey(node));
        if (!cacheEntry || cacheEntry.status === 'loading') {
            return html`<sl-tree-item disabled><sl-spinner style="font-size:0.85rem"></sl-spinner> Loading…</sl-tree-item>`;
        }
        if (cacheEntry.status === 'error') {
            return html`<sl-tree-item disabled style="color:var(--sl-color-danger-600)">⚠ ${cacheEntry.error}</sl-tree-item>`;
        }
        const nodeContext = this.getChildSelectionContext(node, context, nodeKey);
        return html`${cacheEntry.children.map((child, i) => this.renderNode(child, nodeContext, `${nodeKey}.${i}`))}`;
    }

    renderNode(node: LayerNode, context?: SelectionContext, nodeKey = '0'): TemplateResult {
        // Getcapabilities node: lazy-load WMS layers on first expand
        const isCaps = node.type === 'getcapabilities' || node.type === 'capabilities';
        if (isCaps && node.url) {
            const key = this.capsKey(node);
            const cacheEntry = this.capsCache.get(key);
            const nodeContext = this.getChildSelectionContext(node, context, nodeKey);

            let children: TemplateResult;
            if (!cacheEntry || cacheEntry.status === 'loading') {
                children = html`<sl-tree-item disabled><sl-spinner style="font-size:0.85rem"></sl-spinner> Loading…</sl-tree-item>`;
            } else if (cacheEntry.status === 'error') {
                children = html`<sl-tree-item disabled style="color:var(--sl-color-danger-600)">⚠ ${cacheEntry.error}</sl-tree-item>`;
            } else {
                children = html`${cacheEntry.children.map((child, i) => this.renderNode(child, nodeContext, `${nodeKey}.${i}`))}`;
            }

            return html`
                <sl-tree-item class="group-item" ?expanded=${node.expanded} data-node-key=${nodeKey}
                    @sl-expand=${() => { void this.fetchCapabilities(node); }}>
                    <span style="cursor:pointer">${node.label ?? node.url}</span>
                    ${children}
                </sl-tree-item>`;
        }

        if (node.separator) {
            return html`
                <sl-tree-item class="separator-item" data-node-key=${nodeKey} tabindex="-1" aria-hidden="true">
                    <span class="tree-separator">${this.resolveNodeLabel(node)}</span>
                </sl-tree-item>`;
        }

        const nodeContext = this.getChildSelectionContext(node, context, nodeKey);
        if (this.isPortolanNode(node)) return this.renderPortolanNode(node, nodeContext, nodeKey);
        this.nodeByKey.set(nodeKey, node);

        // Having a children array is what makes a node a group, even an empty one: a group
        // whose layers were all moved out must not turn into a switchable layer.
        if (Array.isArray(node.children)) {
            // A capabilities child stands in for the layers it lists, as the EduGIS
            // viewer replaced it: its layers sit directly in this group. Drawn as a
            // node of its own it repeated the group's name one level down.
            const capsChildren = node.children.filter(child => this.isCapsNode(child));
            const fetchCaps = () => { for (const child of capsChildren) void this.fetchCapabilities(child); };
            if (node.expanded && capsChildren.length > 0) queueMicrotask(fetchCaps);
            // A search result arrives opened.
            const drawn = !node.drawWhenOpened || node.expanded === true || this.openedFolders.has(nodeKey);
            return html`
                <sl-tree-item class="group-item" ?expanded=${node.expanded} data-node-key=${nodeKey}
                    @sl-expand=${(e: Event) => {
                        if (e.target !== e.currentTarget) return;
                        if (!drawn) { this.openedFolders.add(nodeKey); this.requestUpdate(); }
                        this.readCollections(node.children ?? []);
                        fetchCaps();
                    }}>
                    <span @click=${(e: Event) => {
                        const item = (e.currentTarget as HTMLElement).closest('sl-tree-item') as (HTMLElement & { expanded?: boolean }) | null;
                        if (item) { item.expanded = !item.expanded; }
                    }} style="cursor:pointer">${this.resolveNodeLabel(node)}</span>
                    ${!drawn ? html`<sl-tree-item disabled>Loading…</sl-tree-item>` : node.children.map((child, index) => this.isCapsNode(child)
                        ? this.renderCapsLayers(child, nodeContext, `${nodeKey}.${index}`)
                        : this.renderNode(child, nodeContext, `${nodeKey}.${index}`))}
                </sl-tree-item>
            `;
        } else {
            const isExclusive = nodeContext.selectionMode === 'single';
            const selectionGroup = this.getExclusiveGroupKey(node, nodeContext);
            const layerSupportStatus = node.layerSpec
                ? this.supportOfSpec(node.layerSpec)
                : this.getSupportStatus(node.layerId);
            const disabled = layerSupportStatus === 'unsupported' || node.unavailable !== undefined;
            // The label (and the "unsupported" note) is composed by
            // renderLayerLabel, which also derives the swatch.

            const handleLeafKey = (e: KeyboardEvent) => {
                if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    const inner = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('sl-switch, input[type="radio"]');
                    inner?.click();
                }
                // Prevent browser native radio-group arrow-key cycling
                if ((e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') && isExclusive) {
                    e.preventDefault();
                }
            };

            return html`
                <sl-tree-item data-node-key=${nodeKey} @keydown=${handleLeafKey}>
                    ${isExclusive ? html`
                        <label class="layer-radio">
                            <input
                                type="radio"
                                ?checked=${node.checked}
                                ?disabled=${disabled}
                                name=${selectionGroup ?? nodeContext.exclusiveGroupKey ?? ''}
                                data-layer-id=${node.layerId ?? ''}
                                data-selection-group=${selectionGroup ?? ''}
                                @keydown=${(e: KeyboardEvent) => {
                                    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                                        e.preventDefault();
                                    }
                                }}
                                @change=${(e: Event) => this.handleCheck(e, node, nodeContext)}
                            />
                            ${this.renderLayerLabel(node, disabled)}
                        </label>
                    ` : html`
                        <sl-switch
                            ?checked=${node.checked}
                            ?disabled=${disabled}
                            data-layer-id=${node.layerId ?? ''}
                            @sl-change=${(e: Event) => this.handleCheck(e, node, nodeContext)}
                        >
                            ${this.renderLayerLabel(node, disabled)}
                        </sl-switch>
                    `}
                </sl-tree-item>
            `;
        }
    }

    handleCheck(e: Event, node: LayerNode, context: SelectionContext) {
        const target = e.target as EventTarget | null;
        const isChecked = target instanceof HTMLInputElement
            ? target.checked
            : (target as unknown as { checked?: boolean })?.checked === true;

        // Only handle leaf nodes with a layerId
        if (!node.layerId) return;

        this.failedLayers.delete(node.layerId);
        this.setLayerCheckedState(node.layerId, isChecked);

        // Inline layer from capabilities: bypass catalog, dispatch directly
        if (node.layerSpec) {
            if (isChecked) {
                this.dispatchEvent(new CustomEvent('webmapx-add-layer', {
                    detail: node.layerSpec,
                    bubbles: true,
                    composed: true,
                }));
            } else {
                this.dispatchEvent(new CustomEvent('webmapx-remove-layer', {
                    detail: node.layerId,
                    bubbles: true,
                    composed: true,
                }));
            }
            return;
        }

        const layerInformation = this.getLayerInformationById(node.layerId);
        if (!layerInformation) return;

        const groupKey = this.getExclusiveGroupKey(node, context);
        if (isChecked && groupKey) {
            const removedLayerIds = this.clearExclusiveSelection(this.effectiveTree, node.layerId, groupKey);
            removedLayerIds.forEach((layerId) => {
                this.setLayerCheckedState(layerId, false);
                const removedLayerInfo = this.getLayerInformationById(layerId);
                if (!removedLayerInfo) {
                    return;
                }

                this.dispatchLayerCheck({
                    layerInformation: removedLayerInfo,
                    checked: false,
                    selectionGroup: groupKey,
                    selectionMode: 'single',
                    ...(context.stackOrder !== undefined ? { stackOrder: context.stackOrder } : {}),
                });
            });
        }

        if (!isChecked && groupKey && !context.allowNone) {
            this.setLayerCheckedState(node.layerId, true);
            return;
        }

        this.dispatchLayerCheck({
            layerInformation,
            checked: isChecked,
            ...(groupKey ? { selectionGroup: groupKey, selectionMode: 'single' as const } : {}),
            ...(context.stackOrder !== undefined ? { stackOrder: context.stackOrder } : {}),
        });
    }

    render() {
        this.nodeByKey.clear();

        const query = this.searchQuery.trim().toLowerCase();
        const nodes = query ? this.filterTree(this.effectiveTree, query) : this.effectiveTree;

        return html`
            ${this.showSearch ? html`
                <div class="search">
                    <!-- A filter above the list it filters: the magnifier and the
                         placeholder say what it does, so its label is for screen readers. -->
                    <sl-input
                        class="label-hidden"
                        size="small"
                        clearable
                        label="Search layers"
                        spellcheck="false"
                        autocomplete="off"
                        placeholder="Search layers..."
                        .value=${this.searchQuery}
                        @sl-input=${this.handleSearchInput}
                        @sl-clear=${this.handleSearchClear}
                    >
                        <sl-icon name="search" slot="prefix"></sl-icon>
                    </sl-input>
                </div>
            ` : html``}
            <sl-tree @sl-expand=${this.handleTreeExpand}>
                ${nodes.map((node, index) => this.renderNode(node, undefined, `${index}`))}
            </sl-tree>
            ${query && this.hasUnreadFolders(this.effectiveTree) ? html`
                <p class="search-note" role="status">Folders that have not been opened yet are not searched.</p>
            ` : html``}
        `;
    }
}
