const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const code=app.slice(app.indexOf('async function resetPreferences()'),app.indexOf("$('preferences-reset').disabled = TOUR_DEMO;"));
function setup({demo=false,fail=false}={}) {
 const nodes=new Map(),calls=[],store=new Map([['recovery','unsaved XML'],['unrelated','keep'],['panels','custom']]);
 const node=id=>{if(!nodes.has(id))nodes.set(id,{checked:false,disabled:false,textContent:'',classList:{contains:()=>false},setAttribute(){},focus(){this.focused=true;}});return nodes.get(id);};
 const defaults={fontSize:100,fontWeight:500,theme:'system'},appearance={lineWidth:1.3,headerColor:'#f5f5f5'};
 const documentModel={doc:{xml:'<statechart><!-- unsaved --></statechart>'},layout:{'@direction':'DOWN',p:{'@regions':'RIGHT'}}};
 const runtime={pid:'live-chart',node:{}};
 const context={TOUR_DEMO:demo,$:node,spacingTimer:1,spacingGeneration:4,appearanceTimer:2,appearanceGeneration:7,
  clearTimeout:id=>calls.push(['cancel',id]),SXMLUI:{DEFAULTS:defaults},updateUI:value=>calls.push(['ui',value]),
  diagram:{horizontalSpacing:0,verticalSpacing:100,collapsed:new Set(['p']),applyAppearance:value=>calls.push(['appearance',value]),async setModel(value,options){calls.push(['layout',value,options]);if(fail)throw Error('layout failed');}},
  SXMLDiagram:{APPEARANCE_DEFAULTS:appearance,normalizeExperiments:()=>({compaction:'NONE',padding:'100'})},
  syncAppearanceControls(){},saveAppearance:()=>calls.push(['saveAppearance']),syncSpacingControls(){},saveSpacingPreferences:()=>calls.push(['saveSpacing']),saveLayoutExperiments:value=>calls.push(['saveLayout',value]),
  SXMLWorkspace:{DEFAULTS:{view:'split',side:'inspector'},save:value=>calls.push(['workspace',value])},
  SPLIT_DEFAULTS:{horizontal:36,vertical:38},saveSplitSize:(vertical,value)=>calls.push(['split',vertical,value]),setSplitOrientation:value=>calls.push(['beside',value]),showSide:(...args)=>calls.push(['side',...args]),
  panelWidths:{right:600},PANEL_STORAGE:'panels',localStorage:{removeItem:key=>store.delete(key)},applyPanelWidths:()=>calls.push(['panel']),document:{body:{dataset:{drawer:'inspector'}}},
  applyLogFilters:()=>calls.push(['filters']),SXMLWelcome:{resetPreference:()=>calls.push(['welcome'])},layoutPopoverPosition:{x:100,y:100},SXMLChrome:{resetInspector:()=>calls.push(['disclosures'])},renderInspector(){},
  model:documentModel,run:runtime,showLayoutStatus(){},status:text=>calls.push(['status',text]),console:{warn(){}},editor:{source:'unsaved source',history:['edit']}};
 vm.createContext(context);vm.runInContext(code,context);return {context,nodes,calls,store,node,documentModel,runtime};
}
(async()=>{
 const s=setup(),before=JSON.stringify(s.documentModel),run=s.runtime;
 await s.context.resetPreferences();
 assert(s.calls.some(c=>c[0]==='ui'&&c[1]===s.context.SXMLUI.DEFAULTS));
 assert(s.calls.some(c=>c[0]==='appearance'&&c[1]===s.context.SXMLDiagram.APPEARANCE_DEFAULTS));
 assert.equal(s.context.diagram.horizontalSpacing,50);assert.equal(s.context.diagram.verticalSpacing,50);
 assert.deepEqual(s.calls.filter(c=>c[0]==='split'),[['split',false,36],['split',true,38]]);
 assert(s.calls.some(c=>c[0]==='saveLayout'&&c[1]===false));
 assert.equal(s.context.panelWidths.right,undefined);assert.equal(s.store.has('panels'),false);
 assert.equal(s.store.get('recovery'),'unsaved XML');assert.equal(s.store.get('unrelated'),'keep');
 assert(s.node('log-trace').checked&&s.node('log-output').checked);assert.equal(s.node('export-transparent').checked,false);assert.equal(s.node('editor-match-case').checked,false);
 assert.equal(s.context.diagram.collapsed.size,0);assert.equal(s.context.layoutPopoverPosition,null);
 assert.equal(JSON.stringify(s.documentModel),before,'Document direction, region arrangements and source must survive.');
 assert.equal(s.context.run,run);assert.equal(run.pid,'live-chart');assert.equal(s.context.editor.source,'unsaved source');assert.deepEqual(s.context.editor.history,['edit']);
 assert(s.calls.some(c=>c[0]==='status'&&c[1].includes('All settings reset')));assert.equal(s.node('preferences-reset').disabled,false);
 const failed=setup({fail:true});await failed.context.resetPreferences();assert.equal(failed.node('preferences-reset').disabled,false);assert(failed.calls.some(c=>c[0]==='status'&&c[1].includes('could not finish')));
 const tour=setup({demo:true});await tour.context.resetPreferences();assert.equal(tour.calls.length,0);assert.equal(tour.store.get('panels'),'custom');
 console.log('Checked complete preference reset, persistence boundaries, live runtime/source/history preservation, layout failure and tour isolation.');
})().catch(error=>{console.error(error);process.exitCode=1;});
