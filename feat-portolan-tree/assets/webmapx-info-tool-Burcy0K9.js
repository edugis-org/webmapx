const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./cog-point-4CPxG7UZ.js","./cesium-adapter-BAlY0N2B.js","./webmapx-shared-TMiYnH5y.js","./rolldown-runtime-Cyuzqnbw.js","./vendor-allmaps-foundation-Bvm_AJ-H.js","./openlayers-adapter-B8aUCidY.js","./maplibre-adapter-C88x2lv1.js","./maplibre-adapter-B2k4QVOw.css","./openlayers-adapter-c_1sG1-7.css","./vendor-lit-DP8NDNGT.js","./cog-file-BnpgKcnT.js","./vendor-openlayers-core-DMbHqIZu.js","./mosaic-fRT-6HHS.js","./src-CHziTa12.js","./esm-Ch-cKV0h.js","./reproject-tile-BBPjvVWw.js"])))=>i.map(i=>d[i]);
import"./vendor-shoelace-CEoRvBMR.js";import{_ as e,h as t,p as n,x as r,y as i}from"./vendor-lit-DP8NDNGT.js";import{G as a,K as o}from"./webmapx-shared-TMiYnH5y.js";import{W as s,at as c,b as l,j as u,nt as d,st as f,tt as p,x as m}from"./cesium-adapter-BAlY0N2B.js";import{t as h}from"./decorate-CRCdKGN4.js";import{t as g}from"./webmapx-base-tool-DXMb2JSD.js";import{i as _}from"./data-colors-BXVfrRzV.js";import{t as v}from"./help-text-styles-DMkkN2Q2.js";import{t as y}from"./announce-BnK8C14J.js";import{t as b}from"./touch-pointer-CvO0aCw9.js";var x=`data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxNiIgaGVpZ2h0PSIxNiIgZmlsbD0iY3VycmVudENvbG9yIiB2aWV3Qm94PSIwIDAgMTYgMTYiPgogIDwhLS0gQm9vdHN0cmFwIEljb25zJyBwaW4tYW5nbGUgKE1JVCksIHN0cnVjayB0aHJvdWdoOiAidW5waW4iLiBUaGUgbWFzayBjdXRzIGEKICAgICAgIGdhcCBhcm91bmQgdGhlIHN0cm9rZSBzbyB0aGUgbGluZSByZWFkcyBhcyBjcm9zc2luZyB0aGUgcGluLCBub3QgcGFydCBvZiBpdC4gLS0+CiAgPGRlZnM+CiAgICA8bWFzayBpZD0icGluLW9mZi1nYXAiPgogICAgICA8cmVjdCB3aWR0aD0iMTYiIGhlaWdodD0iMTYiIGZpbGw9IndoaXRlIi8+CiAgICAgIDxwYXRoIGQ9Ik0xLjIgMS4yIDE0LjggMTQuOCIgc3Ryb2tlPSJibGFjayIgc3Ryb2tlLXdpZHRoPSIzIi8+CiAgICA8L21hc2s+CiAgPC9kZWZzPgogIDxwYXRoIG1hc2s9InVybCgjcGluLW9mZi1nYXApIiBkPSJNOS44MjguNzIyYS41LjUgMCAwIDEgLjM1NC4xNDZsNC45NSA0Ljk1YS41LjUgMCAwIDEgMCAuNzA3Yy0uNDguNDgtMS4wNzIuNTg4LTEuNTAzLjU4OC0uMTc3IDAtLjMzNS0uMDE4LS40Ni0uMDM5bC0zLjEzNCAzLjEzNGE2IDYgMCAwIDEgLjE2IDEuMDEzYy4wNDYuNzAyLS4wMzIgMS42ODctLjcyIDIuMzc1YS41LjUgMCAwIDEtLjcwNyAwbC0yLjgyOS0yLjgyOC0zLjE4MiAzLjE4MmMtLjE5NS4xOTUtMS4yMTkuOTAyLTEuNDE0LjcwN3MuNTEyLTEuMjIuNzA3LTEuNDE0bDMuMTgyLTMuMTgyLTIuODI4LTIuODI5YS41LjUgMCAwIDEgMC0uNzA3Yy42ODgtLjY4OCAxLjY3My0uNzY3IDIuMzc1LS43MmE2IDYgMCAwIDEgMS4wMTMuMTZsMy4xMzQtMy4xMzNhMyAzIDAgMCAxLS4wNC0uNDYxYzAtLjQzLjEwOC0xLjAyMi41ODktMS41MDNhLjUuNSAwIDAgMSAuMzUzLS4xNDZtLjEyMiAyLjExMnYtLjAwMnptMC0uMDAydi4wMDJhLjUuNSAwIDAgMS0uMTIyLjUxTDYuMjkzIDYuODc4YS41LjUgMCAwIDEtLjUxMS4xMkg1Ljc4bC0uMDE0LS4wMDRhNSA1IDAgMCAwLS4yODgtLjA3NiA1IDUgMCAwIDAtLjc2NS0uMTE2Yy0uNDIyLS4wMjgtLjgzNi4wMDgtMS4xNzUuMTVsNS41MSA1LjUwOWMuMTQxLS4zNC4xNzctLjc1My4xNDktMS4xNzVhNSA1IDAgMCAwLS4xOTItMS4wNTRsLS4wMDQtLjAxM3YtLjAwMWEuNS41IDAgMCAxIC4xMi0uNTEybDMuNTM2LTMuNTM1YS41LjUgMCAwIDEgLjUzMi0uMTE1bC4wOTYuMDIyYy4wODcuMDE3LjIwOC4wMzQuMzQ0LjAzNHEuMTcyLjAwMi4zNDMtLjA0TDkuOTI3IDIuMDI4cS0uMDQyLjE3Mi0uMDQuMzQzYTEuOCAxLjggMCAwIDAgLjA2Mi40NnoiLz4KICA8cGF0aCBkPSJNMS41IDEuNSAxNC41IDE0LjUiIHN0cm9rZT0iY3VycmVudENvbG9yIiBzdHJva2Utd2lkdGg9IjEuMiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIi8+Cjwvc3ZnPgo=`,S=`webmapx-info-pin`,C=8,w=120,T=4,E=6,D=class extends g{constructor(...e){super(...e),this.active=!1,this.features=[],this.touch=new b(this),this.loading=!1,this.mode=`hover`,this.pinnedLocation=null,this.elevation=null,this.streetviewImageUrl=null,this.streetviewPanoId=null,this.streetviewLoading=!1,this.streetviewUnavailable=!1,this.pinnedPixel=null,this.pinMarkerAdded=!1,this.unsubClick=null,this.unsubPointerMove=null,this.unsubViewChange=null,this.unsubViewChangeEnd=null,this.mapIsMoving=!1,this.throttledHoverQuery=u(async(e,t)=>{if(this.mode!==`hover`||!this.active||!this.adapter)return;let n;try{n=await this.adapter.queryService.queryFeatures({pixel:e,lngLat:t},{tolerancePx:T,includeWMS:!1})}catch(e){console.warn(`[info-tool] queryFeatures failed`,e),n=[]}this.mode===`hover`&&(this.features=n)},w),this.unpinByUser=()=>{this.unpin(),y(this,`Unpinned`),this.updateComplete.then(()=>this.shadowRoot?.querySelector(`.info-container`)?.focus())}}get toolTip(){return this.mode===`pinned`?this.touch.isTouch?`Tap the same spot again or choose Unpin to remove the marker.`:`Click the same spot again or choose Unpin to point again.`:this.touch.isTouch?`Tap a feature for more information.`:`Point at a feature for more information, click to keep it in view.`}handleEscape(){return this.mode===`pinned`?(this.unpinByUser(),!0):!1}static{this.styles=[v,r`
        :host {
            display: block;
            pointer-events: auto;
        }

        .info-container {
            display: flex;
            flex-direction: column;
            gap: var(--webmapx-space-md, 0.75rem);
            padding: var(--webmapx-tool-padding, 0);
            font-size: var(--font-size-small, 0.875rem);
            min-width: 200px;
        }

        .info-container:focus {
            outline: none;
        }

        /* Unpin sits at the right, out of the way of the result it acts on. */
        .held-row {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: var(--webmapx-space-sm, 0.5rem);
        }

        .instructions {
            margin: 0;
        }

        .streetview-link {
            font-style: normal;
            color: var(--color-primary, #2b6c8f);
            text-decoration: none;
        }

        .streetview-link:hover {
            text-decoration: underline;
        }

        .streetview-wrap {
            margin: 0.4rem 0;
        }

        .streetview-thumb {
            width: 100%;
            max-width: 300px;
            border-radius: 4px;
            display: block;
            cursor: pointer;
        }

        .streetview-caption {
            font-size: 0.7rem;
            color: var(--color-text-secondary, #5a6773);
            font-style: italic;
            margin: 0.2rem 0 0;
        }

        .layer-group {
            border: 1px solid var(--color-border-light, #e2e7ec);
            border-radius: 4px;
            overflow: hidden;
        }
        .feature-limit-notice {
            padding: 0.2rem 0.5rem;
            font-size: 0.7rem;
            color: var(--color-text-secondary, #5a6773);
            font-style: italic;
            border-top: 1px solid var(--color-border-light, #e2e7ec);
        }

        .feature-index {
            display: flex;
            align-items: center;
            gap: 0.4rem;
            padding: 0.15rem 0.5rem;
            font-size: 0.7rem;
            font-weight: 600;
            color: var(--color-text-secondary, #5a6773);
            background: var(--color-surface-raised, #f4f6f8);
            border-top: 1px solid var(--color-border-light, #e2e7ec);
        }
        .feature-index::before,
        .feature-index::after {
            content: '';
            flex: 1;
            border-top: 1px solid var(--color-text-secondary, #5a6773);
        }

        .layer-title {
            background: var(--color-surface-raised, #f4f6f8);
            padding: 0.25rem 0.5rem;
            font-weight: 600;
            font-size: 0.75rem;
            color: var(--color-text-secondary, #5a6773);
            border-bottom: 1px solid var(--color-border-light, #e2e7ec);
        }

        .props-list {
            display: grid;
            grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr);
            font-size: 0.8rem;
        }

        .props-row {
            display: contents;
        }

        .props-row:nth-child(even) > .props-key,
        .props-row:nth-child(even) > .props-val {
            background: var(--color-surface-raised, #f4f6f8);
        }

        .props-key {
            min-width: 0;
            padding: 0.2rem 0.5rem;
            font-weight: 500;
            color: var(--color-text-secondary, #5a6773);
            overflow-wrap: break-word;
            border-bottom: 1px solid var(--color-border-light, #e2e7ec);
        }

        .props-val {
            min-width: 0;
            overflow-wrap: break-word;
            padding: 0.2rem 0.5rem;
            border-bottom: 1px solid var(--color-border-light, #e2e7ec);
        }

        .img-error {
            font-size: 0.75rem;
            color: var(--sl-color-danger-600, #c0392b);
            font-style: italic;
        }

        .props-val a[href] {
            display: block;
            width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .props-val img {
            max-width: 100%;
            max-height: 120px;
            border-radius: 3px;
            object-fit: cover;
        }

        .raw-value {
            padding: 0.4rem 0.5rem;
            font-size: 0.75rem;
            white-space: pre-wrap;
            overflow: auto;
            max-height: 200px;
        }

        .props-table img {
            max-width: 100%;
            max-height: 120px;
            border-radius: 3px;
            object-fit: cover;
        }

        .sub-layer-title {
            display: flex;
            align-items: center;
            gap: 0.3rem;
            padding: 0.15rem 0.5rem;
            background: var(--color-surface-raised, #f4f6f8);
            border-bottom: 1px solid var(--color-border-light, #e2e7ec);
        }

        .sub-layer-name {
            font-size: 0.75rem;
            font-weight: 500;
            color: var(--color-text-secondary, #5a6773);
        }

        .sub-layer-type {
            font-size: 0.65rem;
            color: var(--color-text-secondary, #5a6773);
            font-style: italic;
        }

        .source-badge.composite {
            background: var(--sl-color-violet-100, #ede9fe);
            color: var(--sl-color-violet-700, #6d28d9);
        }

        .source-badge {
            display: inline-block;
            font-size: 0.65rem;
            padding: 0 0.3rem;
            border-radius: 3px;
            background: var(--color-border-light, #e2e7ec);
            color: var(--color-text-secondary, #5a6773);
            margin-left: 0.25rem;
            vertical-align: middle;
        }

        .source-badge.wms, .source-badge.wfs {
            background: var(--color-primary-soft, #e6f0f5);
            color: var(--color-primary, #2b6c8f);
        }

        .empty-hint {
            margin: 0;
            padding: 0.3rem 0.5rem;
        }

        .elevation-row {
            padding: 0.3rem 0.5rem;
            font-size: 0.8rem;
            color: var(--color-text-secondary, #5a6773);
        }

        sl-spinner {
            font-size: 0.9rem;
        }
    `]}onMapAttached(e){super.onMapAttached(e),this.unsubClick=e.events.on(`click`,this.handleClick.bind(this)),this.unsubPointerMove=e.events.on(`pointer-move`,this.handlePointerMove.bind(this)),this.unsubViewChange=e.events.on(`view-change`,()=>{this.mapIsMoving=!0}),this.unsubViewChangeEnd=e.events.on(`view-change-end`,()=>{this.mapIsMoving=!1}),this.active&&e.setCursor(`crosshair`)}onMapDetached(){this.unsubClick?.(),this.unsubPointerMove?.(),this.unsubViewChange?.(),this.unsubViewChangeEnd?.(),this.unsubClick=null,this.unsubPointerMove=null,this.unsubViewChange=null,this.unsubViewChangeEnd=null,this.mapIsMoving=!1,super.onMapDetached()}disconnectedCallback(){this.removePinMarker(),super.disconnectedCallback()}activate(){this.active=!0,this.style.display=`block`,this.onActivate()}deactivate(){this.active=!1,this.style.display=`none`,this.onDeactivate()}onStateChanged(e){}onActivate(){this.features=[],this.elevation=null,this.mode=`hover`,this.resetStreetview(),this.adapter?.setCursor(`crosshair`)}onDeactivate(){this.features=[],this.elevation=null,this.mode=`hover`,this.resetStreetview(),this.removePinMarker(),this.adapter?.setCursor(``)}handlePointerMove(e){!this.active||this.mode===`pinned`||this.mapIsMoving||this.throttledHoverQuery(e.pixel,e.coords)}async handleClick(e){if(!(!this.active||!this.adapter)){if(this.mode===`pinned`&&this.pinnedPixel){let t=e.pixel[0]-this.pinnedPixel[0],n=e.pixel[1]-this.pinnedPixel[1];if(Math.sqrt(t*t+n*n)<=C){this.unpin(),y(this,`Unpinned`);return}}this.mode=`pinned`,this.resetStreetview(),this.pinnedLocation=e.coords,this.pinnedPixel=e.pixel,this.loading=!0,this.features=[],this.elevation=this.adapter.getElevation?.(e.coords)??null,this.updatePinMarker(e.coords);try{let t=await this.adapter.queryService.queryFeatures({pixel:e.pixel,lngLat:e.coords},{tolerancePx:E,includeWMS:!0}),[n,r,i]=await Promise.all([this.queryGFILayers(e.pixel,e.coords),this.queryWFSLayers(e.coords),this.queryCogLayers(e.coords)]);this.features=[...t.filter(e=>!r.answered.has(e.layerId)),...n,...r.features,...i];let a=this.features.length;y(this,a===0?`Nothing found here`:`${a} ${a===1?`feature`:`features`} found here`)}finally{this.loading=!1}}}async queryWFSLayers(e){let t=new Set;if(!this.adapter)return{features:[],answered:t};let n=this.adapter.store.getState().mapLayers??{},r=this.adapter.getViewportState()?.zoom??0,i=d([e[0],e[1]],r,E);return{features:(await Promise.all(Object.entries(n).map(async([e,n])=>{let r=n;if(typeof r?.wfsQueryUrl!=`string`||r.visible===!1||!m(r))return[];let a=typeof r.featureInfoLimit==`number`?r.featureInfoLimit:10,o=typeof r.wfsVersion==`string`?r.wfsVersion:`2.0.0`;try{let n=await fetch(c(r.wfsQueryUrl,{version:o,pageSize:a+1,box:i}));if(!n.ok)return[];let s=await n.json();t.add(e);let l=typeof r.label==`string`?r.label:e;return(s.features??[]).map(t=>({layerId:e,layerTitle:l,properties:t.properties??{},geometry:t.geometry??void 0,source:`wfs`}))}catch{return[]}}))).flat(),answered:t}}async queryCogLayers(e){if(!this.adapter)return[];let t=this.adapter.getViewportState()?.zoom??0,n=Object.entries(this.adapter.store.getState().mapLayers??{}).filter(([,e])=>typeof e?.cogUrl==`string`&&e.visible!==!1&&m(e));if(n.length===0)return[];let{cogValueAt:r,mosaicValueAt:i}=await p(async()=>{let{cogValueAt:e,mosaicValueAt:t}=await import(`./cog-point-4CPxG7UZ.js`);return{cogValueAt:e,mosaicValueAt:t}},__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]),import.meta.url);return(await Promise.all(n.map(async([n,a])=>{try{let o=[e[0],e[1]],c=typeof a.cogMosaic==`string`?await i(a.cogUrl,a.cogMosaic,o,t):await r(a.cogUrl,o,t,s(a.colormap));return c?[{layerId:n,layerTitle:typeof a.label==`string`?a.label:n,properties:c,source:`raster`}]:[]}catch(e){return console.warn(`[info-tool] ${a.cogUrl} could not be read`,e),[]}}))).flat()}async queryGFILayers(e,t){if(!this.adapter)return[];let n=this.adapter.store.getState().mapLayers??{},r=128*(360/(256*2**(this.adapter.getViewportState()?.zoom??0))),i={west:t[0]-r,south:t[1]-r,east:t[0]+r,north:t[1]+r},s=[],c=[];return await Promise.all(Object.entries(n).map(async([e,n])=>{let r=n,a=typeof r?.getFeatureInfoUrl==`string`?r.getFeatureInfoUrl:null;if(a&&m(r)){if(o(a)){if(r.visible===!1)return;c.push({url:a,layerId:e,layerTitle:typeof r.label==`string`?r.label:e,lngLat:t});return}try{let t=new URL(a),n=e=>{for(let[n,r]of t.searchParams)if(n.toLowerCase()===e)return r;return null},o=await l({sourceConfig:{id:e,type:`raster`,service:`wms`,url:a,version:n(`version`)??`1.1.1`,layers:n(`layers`)??n(`query_layers`)??``,format:typeof r.getFeatureInfoFormat==`string`?r.getFeatureInfoFormat:`application/json`,crs:n(`crs`)??n(`srs`)??`EPSG:3857`},layerId:e,layerTitle:typeof r.label==`string`?r.label:e,bounds:i,containerWidth:256,containerHeight:256,pixelX:128,pixelY:128});s.push(...o)}catch{}}})),s.push(...await a(c)),s}updatePinMarker(e){this.adapter&&(this.pinMarkerAdded?this.adapter.moveMarker(S,e):(this.adapter.addMarker(S,e,{color:_,glyph:`info`}),this.pinMarkerAdded=!0))}removePinMarker(){this.pinMarkerAdded&&=(this.adapter?.removeMarker(S),!1)}unpin(){this.mode=`hover`,this.features=[],this.elevation=null,this.resetStreetview(),this.removePinMarker()}resetStreetview(){this.pinnedLocation=null,this.pinnedPixel=null,this.streetviewImageUrl=null,this.streetviewPanoId=null,this.streetviewLoading=!1,this.streetviewUnavailable=!1}get googleApiKey(){let e=this.toolsConfig?.info?.googleApiKey??null;if(!e)return null;let t=f(e);return t.startsWith(`{key-`)?null:t}async loadStreetview(e){let t=this.googleApiKey,[n,r]=e;if(t){this.streetviewLoading=!0,this.streetviewImageUrl=null,this.streetviewPanoId=null,this.streetviewUnavailable=!1;try{let e=`https://maps.googleapis.com/maps/api/streetview/metadata?location=${r},${n}&key=${t}`,i=await(await fetch(e)).json();i.status===`OK`&&i.pano_id?(this.streetviewPanoId=i.pano_id,this.streetviewImageUrl=`https://maps.googleapis.com/maps/api/streetview?size=300x150&pano=${i.pano_id}&key=${t}`):this.streetviewUnavailable=!0}catch{this.streetviewUnavailable=!0}finally{this.streetviewLoading=!1}}}renderFeatures(){if(this.features.length===0)return e;let t=new Map;for(let e of this.features){let n=t.get(e.layerId);n?n.push(e):t.set(e.layerId,[e])}let n=Object.keys(this.adapter?.store.getState().mapLayers??{}),r=e=>{let t=n.indexOf(e);return t===-1?1/0:n.length-1-t};return i`
            ${[...t.entries()].sort((e,t)=>r(e[0])-r(t[0])).map(([e,t])=>{let n=this.adapter?.store.getState().mapLayers?.[e],r=Array.isArray(n?.sublayers)&&n.sublayers.length>1,a=r?`composite`:t[0].source,o=typeof n?.featureInfoLimit==`number`?n.featureInfoLimit:null,s=o!==null&&t.length>o,c=s?t.slice(0,o):t,l=new Map;for(let e of c){let t=e.subLayerId??``,n=l.get(t);n?n.push(e):l.set(t,[e])}return i`
                <div class="layer-group">
                    <div class="layer-title">
                        ${t[0].layerTitle??e}
                        <span class="source-badge ${r?`composite`:t[0].source}">${a}</span>
                    </div>
                    ${[...l.entries()].map(([e,t])=>i`
                        ${e?i`<div class="sub-layer-title">
                            <span class="sub-layer-name">${e}</span>
                            ${t[0].subLayerType?i`<span class="sub-layer-type">${t[0].subLayerType}</span>`:``}
                        </div>`:``}
                        ${t.length>1?t.map((e,n)=>i`
                                <div class="feature-index">${n+1} / ${t.length}</div>
                                ${this.renderPropsTable(e)}`):t.map(e=>this.renderPropsTable(e))}
                    `)}
                    ${s?i`<div class="feature-limit-notice">Showing ${o} of ${t.length} features</div>`:``}
                </div>`})}
        `}getPropertySchema(e){let t=this.adapter?.store.getState().mapLayers?.[e];return Array.isArray(t?.properties)?t.properties:null}getAttributeMeta(e){let t=this.adapter?.store.getState().mapLayers?.[e],n=t?.attributes&&typeof t.attributes==`object`?t.attributes:{};return{translations:Array.isArray(n.translations)?n.translations:[],allowed:Array.isArray(n.allowedAttributes)?new Set(n.allowedAttributes):null,denied:Array.isArray(n.deniedAttributes)?new Set(n.deniedAttributes):new Set}}renderPropsTable(e){let t=this.getPropertySchema(e.layerId),{translations:n,allowed:r,denied:a}=this.getAttributeMeta(e.layerId),o=e.properties;if(o._raw)return i`<div class="raw-value">${o._raw}</div>`;let s=[],c=new Set;for(let e of n){let n=e.name;if(a.has(n)||r&&!r.has(n)||!(n in o)||o[n]===null||o[n]===void 0)continue;c.add(n);let i=o[n];if(e.multiplier&&!isNaN(parseFloat(String(e.multiplier)))&&(i=parseFloat(String(i))*parseFloat(String(e.multiplier))),e.decimals!==void 0&&!isNaN(parseInt(String(e.decimals)))){let t=10**parseInt(String(e.decimals));i=Math.round(parseFloat(String(i))*t)/t}if(e.valuemap&&Array.isArray(e.valuemap)){let t=e.valuemap.find(e=>e.value===i);t&&(i=t.label)}e.date&&(i&&=new Date(i).toLocaleString());let l=e.unit&&!isNaN(Number(i))?e.unit:``,u=e.translation||n,d=l?`${i}${l}`:typeof i==`object`?JSON.stringify(i):String(i??``);s.push(this.renderPropRow(n,u,d,t))}for(let[e,i]of Object.entries(o)){if(e===`_raw`||c.has(e)||a.has(e)||r&&!r.has(e)||i==null||n.length>0&&!n.find(t=>t.name===e)&&r===null)continue;let o=typeof i==`object`?JSON.stringify(i):String(i??``);s.push(this.renderPropRow(e,e.replace(/_/g,` `),o,t))}return s.length===0?i`<div class="empty-hint help-text">This feature has no details.</div>`:i`<div class="props-list">${s}</div>`}renderPropRow(e,t,n,r){let a=r?.find(t=>t.name===e)?.type??`string`,o=/^https?:\/\/\S+$/.test(n.trim()),s=/^data:image\//i.test(n),c=a===`string`?s?`imageURL`:o?`linkURL`:`string`:a;return i`
            <div class="props-row">
                <span class="props-key" title=${e}>${t}</span>
                <span class="props-val">${(c===`create-time`||c===`update-time`)&&n?new Date(Number(n)).toLocaleString():c===`imageURL`&&n?i`<img src=${n} @error=${e=>{let t=e.target,n=document.createElement(`span`);n.className=`img-error`,n.textContent=`⚠ invalid image`,t.replaceWith(n)}}>`:c===`linkURL`&&n?i`<a href=${n} target="_blank" rel="noopener noreferrer">${n}</a>`:n.split(`,`).map((e,t)=>t===0?i`${e}`:i`,<wbr>${e}`)}</span>
            </div>
        `}render(){let t=this.mode===`pinned`;return i`
            <div class="info-container" tabindex="-1">
                ${t?i`
                    <div class="held-row">
                        ${this.loading?i`<sl-spinner></sl-spinner>`:e}
                        <sl-button size="small" title="Let go of this result (Esc)" @click=${this.unpinByUser}>
                            <sl-icon src=${x} slot="prefix"></sl-icon>
                            Unpin
                        </sl-button>
                    </div>
                `:e}

                ${t&&!this.loading&&this.features.length===0?i`<p class="empty-hint help-text">Nothing here. Try another spot.</p>`:e}

                ${t&&this.elevation!==null?i`<div class="elevation-row">Elevation: <strong>${Math.round(this.elevation)} m</strong></div>`:e}

                ${this.renderFeatures()}

                ${t&&this.pinnedLocation&&this.googleApiKey?i`
                    ${!this.streetviewImageUrl&&!this.streetviewLoading&&!this.streetviewUnavailable?i`
                        <p class="instructions help-text">
                            <a class="streetview-link" href="#"
                               @click=${e=>{e.preventDefault(),this.loadStreetview(this.pinnedLocation)}}>Street View</a>
                        </p>`:e}
                    ${this.streetviewLoading?i`<p class="instructions help-text"><sl-spinner></sl-spinner> Loading Street View…</p>`:e}
                    ${this.streetviewUnavailable?i`<p class="instructions help-text">No Street View here.</p>`:e}
                    ${this.streetviewImageUrl?i`
                        <div class="streetview-wrap">
                            <a href="https://www.google.com/maps/@?api=1&amp;map_action=pano&amp;pano=${this.streetviewPanoId}"
                               target="_blank" rel="noopener noreferrer">
                                <img class="streetview-thumb" src="${this.streetviewImageUrl}" alt="Street View">
                            </a>
                            <p class="streetview-caption">Click the image to open Street View</p>
                        </div>`:e}
                `:e}
            </div>
        `}};h([n()],D.prototype,`features`,void 0),h([n()],D.prototype,`loading`,void 0),h([n()],D.prototype,`mode`,void 0),h([n()],D.prototype,`pinnedLocation`,void 0),h([n()],D.prototype,`elevation`,void 0),h([n()],D.prototype,`streetviewImageUrl`,void 0),h([n()],D.prototype,`streetviewPanoId`,void 0),h([n()],D.prototype,`streetviewLoading`,void 0),h([n()],D.prototype,`streetviewUnavailable`,void 0),D=h([t(`webmapx-info-tool`)],D);export{D as WebmapxInfoTool};