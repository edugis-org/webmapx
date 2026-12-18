import"./vendor-shoelace-CEoRvBMR.js";import{_ as e,h as t,p as n,x as r,y as i}from"./vendor-lit-DP8NDNGT.js";import{$ as a,J as o,Jr as s,Q as c,X as l,Y as u,Z as d,at as f,en as p,et as m,it as h,nt as g,ot as _,qr as v,rt as y,tt as b}from"./webmapx-shared-TMiYnH5y.js";import{t as x}from"./decorate-CRCdKGN4.js";import{t as S}from"./webmapx-modal-tool-DWdmgyBe.js";import{t as C}from"./control-surface-styles-WAx9bflO.js";import{t as w}from"./accent-control-styles-bfMM63ZQ.js";import{t as T}from"./form-label-styles-2ZYFAdeB.js";import{t as E}from"./announce-BnK8C14J.js";var D=new Set([`fill`,`line`,`circle`,`symbol`,`geojson`,`vector`,`label`,`fill-extrusion`,`style`]);function O(){return{field:``,kind:`string`,operator:`==`,value:``}}var k=class extends S{constructor(...e){super(...e),this.toolId=`filter`,this.layerId=``,this.sourceLayer=``,this.match=`all`,this.conditions=[O()],this.fields=[],this.reading=!1,this.busy=!1,this.error=null,this.result=``,this.inPlace=!1,this.filters=new Map,this.pending=new Map,this.originals=new Map,this.counts=new Map,this.lastAdapter=null,this.mapLayers={},this.catalog={},this.sample={features:[],complete:!1},this.readToken=0,this.wasBusy=!1,this.work=Promise.resolve()}get permalinkKey(){return`filter`}static{this.styles=[w,T,C,r`
        :host { display: block; }
        :host(:not([active])) .tool-content { display: none; }
        .tool-content {
            padding: var(--webmapx-tool-padding, var(--sl-spacing-medium));
            display: flex;
            flex-direction: column;
            gap: var(--webmapx-space-md, 0.75rem);
            font-size: var(--sl-font-size-small);
        }
        fieldset {
            margin: 0;
            min-width: 0;
            padding: 0.5rem;
            border: 1px solid var(--color-border, #d5dce3);
            border-radius: var(--webmapx-radius-md, 6px);
            display: flex;
            flex-direction: column;
            gap: 0.4rem;
        }
        legend { padding: 0 0.25rem; color: var(--color-text-secondary, #5a6773); }
        .value { display: block; }
        .value input {
            box-sizing: border-box;
            width: 100%;
            min-height: 30px;
            padding: 0 0.6rem;
            font: inherit;
            color: inherit;
            background: var(--sl-input-background-color, transparent);
            border: 1px solid var(--color-border, #d5dce3);
            border-radius: var(--webmapx-radius-sm, 4px);
        }
        .value input:focus-visible {
            outline: 2px solid var(--webmapx-focus-color, var(--color-primary, #1b6ec2));
            outline-offset: 1px;
        }
        .actions { display: flex; gap: 0.5rem; }
        .actions .main-action { flex: 1; }
        .note, .result { color: var(--color-text-secondary, #5a6773); }
        .error { color: var(--color-danger, #b3261e); }
    `]}onMapAttached(e){if(super.onMapAttached(e),this.lastAdapter&&this.lastAdapter!==e){let e=new Map;for(let[t,n]of this.filters)n.mode===`layer`?e.set(t,n):this.pending.set(t,n);this.filters=e,this.originals.clear(),this.counts.clear()}this.lastAdapter=e}onActivate(){this.layerId?this.readFields():this.selectLayer(this.defaultLayerId())}onStateChanged(e){super.onStateChanged(e),this.catalog=e.attributeMetadata??{};let t=e.mapBusy===!0,n=this.wasBusy&&!t;this.wasBusy=t,e.mapLayers!==this.mapLayers&&(this.mapLayers=e.mapLayers??{},this.busy||(this.dropLost(),this.applyPending(),this.layerId&&!(this.layerId in this.mapLayers)&&this.selectLayer(``))),n&&this.active&&this.layerId&&this.fields.length===0&&this.readFields(),this.active&&!this.layerId&&this.layers.length>0&&!this.busy&&this.selectLayer(this.defaultLayerId())}dropLost(){let e=[...this.filters].filter(([e,t])=>{if(!(e in this.mapLayers))return!1;if(t.mode===`render`){let n=this.adapter?.getSubLayers(e);return!!n&&!u(n,t.filter)}return t.mode===`data`&&!this.stillCut(e)}).map(([e])=>e);if(e.length===0)return;let t=new Map(this.filters);for(let n of e)t.delete(n),this.originals.delete(n),this.counts.delete(n);e.includes(this.layerId)&&(this.conditions=[O()]),this.filters=t,this.publish()}stillCut(e){for(let[t,n]of this.counts.get(e)??[]){let e=this.adapter?.getSourceData(t);if(e&&typeof e==`object`&&e.features.length!==n)return!1}return!0}applyPending(){for(let[e,t]of[...this.pending]){if(t.mode===`layer`){if(e in this.mapLayers){this.pending.delete(e),this.record(e,t);continue}let n=t.from;if(!(n in this.mapLayers)||!this.adapter?.getSubLayers(n))continue;this.pending.delete(e),this.run(()=>this.apply(n,t.filter,`layer`,{id:e,keepOriginal:!0}));continue}!(e in this.mapLayers)||!this.adapter?.getSubLayers(e)||(this.pending.delete(e),this.run(()=>this.apply(e,t.filter,t.mode)))}}applyToolState(e){for(let[t,n]of Object.entries(e)){let e=h(n);e&&this.pending.set(t,e)}this.applyPending()}record(e,t){let n=new Map(this.filters);t?n.set(e,t):n.delete(e),this.filters=n,this.publish()}publish(){let e=Object.fromEntries([...this.filters].filter(([e])=>e in this.mapLayers));this.publishToolState(Object.keys(e).length>0?e:null)}inPlaceFilter(e){let t=this.filters.get(e);return t&&t.mode!==`layer`?t:null}get layers(){return Object.entries(this.mapLayers).filter(([e,t])=>(!t.layerType||D.has(t.layerType))&&this.adapter?.canRebuildLayer(e)===!0).map(([e,t])=>({id:e,label:t.label??e})).reverse()}defaultLayerId(){let e=this.layers;return(e.find(e=>this.mapLayers[e.id]?.visible!==!1)??e[0])?.id??``}sourceLayersOf(e){let t=(this.adapter?.getSubLayers(e)??[]).map(e=>e[`source-layer`]);return[...new Set(t.filter(e=>typeof e==`string`&&e!==``))]}selectLayer(e){let t=this.inPlaceFilter(e)?.filter;this.layerId=e,this.sourceLayer=t?.sourceLayer??this.sourceLayersOf(e)[0]??``,this.match=t?.match??`all`,this.conditions=t?t.conditions.map(e=>({...e})):[O()],this.error=null,this.result=``,this.fields=[],e&&this.active&&this.readFields()}async readFields(){let e=++this.readToken,t=this.layerId;if(!this.adapter||!t)return;this.reading=!0,await this.updateComplete,await new Promise(e=>requestAnimationFrame(()=>e(null)));let n=await p(this.adapter,t,{sourceId:this.mapLayers[t]?.sourceId,sourceLayer:this.sourceLayer||void 0});if(e!==this.readToken)return;this.reading=!1;let r=d(n.features??[]);this.sample={features:n.features??[],complete:n.complete},r.length>0&&!(this.filters.has(t)&&this.fields.length>0&&!n.complete)&&(this.fields=r)}run(e){let t=this.work.then(async()=>{this.busy=!0;try{return await e()}finally{this.busy=!1}});return this.work=t.catch(e=>{console.warn(`[webmapx-filter-tool] filter failed`,e)}),t.catch(()=>!1)}geojsonRefs(e){return b(e,this.mapLayers[e]).filter(e=>this.adapter?.getSourceConfig(e.engineId)?.type===`geojson`)}async fullData(e,t,n){let r=this.adapter?.getSourceData(t);if(r&&typeof r==`object`&&Array.isArray(r.features))return r;if(n!==1||!this.adapter)return null;let i=await this.adapter.queryLayerFeatures(e).catch(()=>null);return i&&Array.isArray(i.features)?i:null}async rebuild(e,t){let n=this.adapter;if(!n)return!1;let{visible:r,transparency:i}=this.mapLayers[e]??{};if(!await n.setSubLayers(e,t))return!1;let a=n.store.getState().mapLayers?.[e];return r===!1&&a?.visible!==!1&&n.setLayerVisibility(e,!1),typeof i==`number`&&(a?.transparency??0)!==i&&n.setLayerOpacity(e,(100-i)/100),!0}async apply(e,t,n,r={}){if(n===`layer`){let i=await this.makeLayer(e,t,r.id);return i?(r.keepOriginal||this.adapter?.setLayerVisibility(e,!1),this.record(i.id,{filter:t,mode:n,from:e}),i):!1}if(n===`data`){let r=await this.cutData(e,t);return r?(this.record(e,{filter:t,mode:n}),{id:e,...r}):!1}let i=this.adapter?.getSubLayers(e);return!i||!await this.rebuild(e,f(i,this.inPlaceFilter(e)?.filter??null,t))?!1:(this.record(e,{filter:t,mode:n}),{id:e,kept:null,total:null})}async makeLayer(e,t,n){let r=this.adapter,i=this.mapHost,a=r?.getSubLayers(e),o=this.mapLayers[e];if(!r||!a?.length||!i?.addLayerRequest)return!1;let s=b(e,o),u={},d=new Set,p=null,m=null;for(let n of s){let{id:i,...a}=r.getSourceConfig(n.engineId)??{};if(a.type===`geojson`){let r=await this.fullData(e,n.engineId,s.length);if(!r)return!1;let i=c(r,t);u[n.key]={...a,data:i},p=(p??0)+i.features.length,m=(m??0)+r.features.length}else if(typeof a.type==`string`)u[n.key]=a,d.add(n.key);else return!1}if(Object.keys(u).length===0)return!1;let h=n??this.freshId(e),g=f(a,null,t),_=a.map((e,t)=>({...d.has(e.source)?g[t]:e,id:`${h}-${t}`})),v=`${o?.label??e}: ${l(t)}`,y={id:h,type:`style`,version:8,sources:u,layers:_,metadata:{label:v,title:v,ownerTool:this.permalinkKey,...o?.attributes?{attributes:o.attributes}:{}}},x=Object.keys(this.mapLayers),S=x[x.indexOf(e)+1];return await i.addLayerRequest(y,void 0,S?{beforeLayerId:S}:void 0)?{id:h,kept:p,total:m}:!1}freshId(e){let t=e=>e in this.mapLayers||this.filters.has(e)||this.pending.has(e),n=`${e}-filtered`;for(let r=2;t(n);r+=1)n=`${e}-filtered-${r}`;return n}async cutData(e,t){let n=this.adapter;if(!n)return!1;let r=this.originals.get(e);if(!r){if(!t)return{kept:0,total:0};let n=this.geojsonRefs(e);if(n.length===0)return!1;r=new Map;for(let t of n){let i=await this.fullData(e,t.engineId,n.length);if(!i)return!1;r.set(t.engineId,i)}this.originals.set(e,r)}let i=[...r.keys()].filter(t=>_(t,e,this.mapLayers));if(t&&i.length>0){let a=new Map(b(e,this.mapLayers[e]).map(e=>[e.key,e.engineId])),o=new Map(i.map(e=>{let{id:i,...a}=n.getSourceConfig(e)??{type:`geojson`};return[e,{...a,data:c(r.get(e),t)}]})),s=n.getSubLayers(e)??[],l=s.map(e=>{let t=typeof e.source==`string`?a.get(e.source):void 0;return t&&o.has(t)?{...e,source:o.get(t)}:e});if(!await this.rebuild(e,l))return!1;let u=n.getSubLayers(e)??[];for(let t of i){let n=s.find(e=>typeof e.source==`string`&&a.get(e.source)===t),i=u.find(e=>e.id===n?.id)?.source;if(typeof i!=`string`)return!1;r.set(`${e}:${i}`,r.get(t)),r.delete(t)}}let a=0,o=0,s=new Map,l=[];for(let[e,n]of r){let r=t?c(n,t):n;s.set(e,r.features.length),l.push([e,r]),a+=r.features.length,o+=n.features.length}t?this.counts.set(e,s):(this.counts.delete(e),this.originals.delete(e));for(let[e,t]of l)if(!n.setSourceData(e,t))return!1;return{kept:a,total:o}}get draft(){return{match:this.match,conditions:this.conditions.filter(m).map(e=>({...e})),...this.sourceLayer&&this.sourceLayersOf(this.layerId).length>1?{sourceLayer:this.sourceLayer}:{}}}async handleApply(){let e=this.layerId,t=this.draft;if(!a(t))return;this.error=null;let n=this.inPlace?this.geojsonRefs(e).length>0?`data`:`render`:`layer`,r=await this.run(()=>this.apply(e,t,n));if(!r){this.error=n===`layer`?`No filtered layer could be made from this layer.`:`This layer could not be filtered.`;return}let i=r.kept!==null&&r.total!==null?`${r.kept} of ${r.total} features match.`:``;this.result=n===`layer`?`Added the layer “${this.mapLayers[r.id]?.label??r.id}”. ${i}`.trim():i||`Filter applied.`,E(this,this.result),n!==`layer`&&this.readFields()}async handleClear(){let e=this.layerId,t=this.inPlaceFilter(e);if(t&&!await this.run(async()=>{if(t.mode===`data`){if(!await this.cutData(e,null))return!1}else{let n=this.adapter?.getSubLayers(e);if(!n||!await this.rebuild(e,f(n,t.filter,null)))return!1}return this.record(e,null),!0})){this.error=`The filter could not be removed.`;return}this.conditions=[O()],this.match=`all`,this.error=null,this.result=`Filter removed.`,E(this,this.result),this.readFields()}edit(e,t){this.conditions=this.conditions.map((n,r)=>r===e?{...n,...t}:n),this.result=``}chooseField(e,t){let n=this.fields.find(e=>e.name===t);if(!n)return;let r=y(n.kind),{operator:i}=this.conditions[e];this.edit(e,{field:t,kind:n.kind,operator:r.includes(i)?i:r[0],value:n.kind===`boolean`?`true`:``})}get toolTip(){return!this.layerId||this.result?``:this.conditions.some(m)?this.inPlace?`Press Filter to keep only the matching features in this layer.`:`Press Filter to add a layer with only the matching features.`:`Choose an attribute and a value to filter by.`}renderSelect(e,t,n,r,a,o=!1){let s=t.indexOf(r);return i`
            <sl-select size="small" hoist label=${e} placeholder="Choose…"
                .value=${s>=0?String(s):``}
                ?disabled=${o||this.busy}
                @sl-change=${e=>{let n=t[Number(e.target.value)];n!==void 0&&n!==r&&a(n)}}>
                ${t.map((e,t)=>i`<sl-option value=${String(t)}>${n[t]}</sl-option>`)}
            </sl-select>`}renderCondition(t,n){let r=s(this.mapLayers[this.layerId]?.attributes,this.catalog),a=this.fields.map(e=>e.name);t.field&&!a.includes(t.field)&&a.unshift(t.field);let c=y(t.kind),l=this.fields.find(e=>e.name===t.field)?.values??[];return i`
            <fieldset>
                <legend>Condition ${n+1}</legend>
                ${this.renderSelect(`Attribute`,a,a.map(e=>v(e,r)),t.field,e=>this.chooseField(n,e),a.length===0)}
                ${t.field?this.renderSelect(`Test`,c,c.map(e=>o[e]),t.operator,e=>this.edit(n,{operator:e})):e}
                ${t.field&&g(t.operator)?t.kind===`boolean`?this.renderSelect(`Value`,[`true`,`false`],[`true`,`false`],t.value,e=>this.edit(n,{value:e})):i`
                    <label class="value">Value
                        <input type="text" list="values-${n}" autocomplete="off"
                            inputmode=${t.kind===`number`?`decimal`:`text`}
                            .value=${t.value}
                            @input=${e=>this.edit(n,{value:e.target.value})}
                            @keydown=${e=>{e.key===`Enter`&&this.handleApply()}}>
                        <datalist id="values-${n}">${l.map(e=>i`<option value=${e}></option>`)}</datalist>
                    </label>`:e}
                ${this.conditions.length>1?i`
                    <sl-button size="small" @click=${()=>{this.conditions=this.conditions.filter((e,t)=>t!==n)}}>
                        Remove condition ${n+1}
                    </sl-button>`:e}
            </fieldset>`}render(){let t=this.layers;if(t.length===0)return i`<div class="tool-content">Add a layer with points, lines or areas to the map first.</div>`;let n=this.sourceLayersOf(this.layerId),r=this.fields.length>0&&!this.sample.complete;return i`
            <div class="tool-content">
                ${this.renderSelect(`Layer`,t.map(e=>e.id),t.map(e=>this.inPlaceFilter(e.id)?`${e.label} (filtered)`:e.label),this.layerId,e=>this.selectLayer(e))}
                ${n.length>1?this.renderSelect(`Sub-layer`,n,n,this.sourceLayer,e=>{this.sourceLayer=e,this.conditions=[O()],this.fields=[],this.readFields()},this.inPlaceFilter(this.layerId)?.mode===`render`):e}

                ${this.conditions.length>1?i`
                    <sl-radio-group size="small" label="Show features that meet" .value=${this.match}
                        @sl-change=${e=>{this.match=e.target.value===`any`?`any`:`all`,this.result=``}}>
                        <sl-radio-button value="all">All conditions</sl-radio-button>
                        <sl-radio-button value="any">Any condition</sl-radio-button>
                    </sl-radio-group>`:e}

                ${this.conditions.map((e,t)=>this.renderCondition(e,t))}

                ${this.reading?i`<div class="note">Reading attributes…</div>`:e}
                ${!this.reading&&this.fields.length===0?i`
                    <div class="note">No features to read attributes from. Zoom or pan to where the layer is drawn.</div>`:e}
                ${r?i`<div class="note">Attributes and suggested values come from the current view only.</div>`:e}

                <sl-button size="small" ?disabled=${this.fields.length===0||this.busy}
                    @click=${()=>{this.conditions=[...this.conditions,O()]}}>
                    <sl-icon slot="prefix" name="plus-lg"></sl-icon>Add condition
                </sl-button>
                <sl-checkbox size="small" .checked=${this.inPlace} ?disabled=${this.busy}
                    @sl-change=${e=>{this.inPlace=e.target.checked,this.result=``}}>
                    Filter this layer itself
                </sl-checkbox>
                ${this.inPlace?i`
                    <div class="note">Features that do not match are gone from this layer, for every tool, until you press Clear.</div>`:e}
                <div class="actions">
                    <sl-button class="main-action" size="small" variant="primary"
                        ?disabled=${this.busy||!this.conditions.some(m)}
                        @click=${()=>void this.handleApply()}>
                        <sl-icon slot="prefix" name="funnel"></sl-icon>Filter
                    </sl-button>
                    ${this.inPlaceFilter(this.layerId)?i`
                        <sl-button class="clear" size="small" ?disabled=${this.busy}
                            @click=${()=>void this.handleClear()}>Clear</sl-button>`:e}
                </div>
                ${this.result?i`<div class="result">${this.result}</div>`:e}
                ${this.error?i`<div class="error" role="alert">${this.error}</div>`:e}
            </div>`}};x([n()],k.prototype,`layerId`,void 0),x([n()],k.prototype,`sourceLayer`,void 0),x([n()],k.prototype,`match`,void 0),x([n()],k.prototype,`conditions`,void 0),x([n()],k.prototype,`fields`,void 0),x([n()],k.prototype,`reading`,void 0),x([n()],k.prototype,`busy`,void 0),x([n()],k.prototype,`error`,void 0),x([n()],k.prototype,`result`,void 0),x([n()],k.prototype,`inPlace`,void 0),x([n()],k.prototype,`filters`,void 0),x([n()],k.prototype,`mapLayers`,void 0),k=x([t(`webmapx-filter-tool`)],k);export{k as WebmapxFilterTool};