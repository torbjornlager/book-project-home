const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const code = fs.readFileSync(path.join(__dirname,'../js/studio-tour.js'),'utf8');
const elements = new Map(), listeners = {}, shown = [], restored = [], pending = [];
const document = {activeElement:null, getElementById:id => element(id), querySelector:() => null,
  querySelectorAll:() => [], createElement(){return {style:{},contentWindow:{},addEventListener(){},remove(){this.removed=true;},focus(){document.activeElement=this;}};}, addEventListener(){}};
function element(id) {
  if (!elements.has(id)) elements.set(id,{id,style:{},disabled:false,open:false,
    querySelector(){return null;},replaceChildren(...children){this.children=children;},append(child){this.child=child;},classList:{toggle(){}},getBoundingClientRect:()=>({width:340,height:280}),
    addEventListener(type,fn){this[type]=fn;},showModal(){this.open=true;},close(){this.open=false;},
    focus(){document.activeElement=this;},click(){if(!this.disabled)this.onclick();}});
  return elements.get(id);
}
const context = {document,innerWidth:1280,innerHeight:800,requestAnimationFrame:fn=>{fn();return 1;},cancelAnimationFrame(){},
  URL,location:{href:'https://example.test/index.html?private=draft#07',origin:'https://example.test'},setTimeout:()=>1,clearTimeout(){},ResizeObserver:class{observe(){}},addEventListener(type,fn){listeners[type]=fn;}};
context.window = context;
vm.runInNewContext(code,context);
const {placeCard,exampleWithOutput,chooseState,chooseParallel,renderDescription,attach,launchDemo,steps} = context.SXMLTour;
function rect(left,top,width,height){return {left,top,right:left+width,bottom:top+height};}
for(const viewport of [{width:1280,height:800},{width:768,height:1024},{width:375,height:667},{width:667,height:375}]) {
  const card={width:Math.min(360,viewport.width-24),height:Math.min(300,viewport.height-24)};
  for(const target of [null,rect(0,0,viewport.width,viewport.height),rect(0,0,40,40),rect(viewport.width-40,viewport.height-40,40,40),rect(100,150,100,100)]) {
    const p=placeCard(target,card,viewport);
    assert(p.left>=12 && p.top>=12);
    assert(p.left+card.width<=viewport.width-12 && p.top+card.height<=viewport.height-12,'Tour buttons must remain within the viewport.');
  }
}
const target=rect(10,100,400,500), point=placeCard(target,{width:340,height:280},{width:1280,height:800});
assert(point.left>=target.right,'Put the card beside the highlighted area when there is room.');
const nodes=[{key:'root',kind:'statechart',children:[]},{key:'compound',kind:'state',children:[{}]},
  {key:'hidden',kind:'state',children:[]},{key:'nested',kind:'state',children:[],scope:'child'},
  {key:'final',kind:'final',children:[]},{key:'leaf',kind:'state',children:[]}];
const visible=new Set(['root','compound','nested','final','leaf']);
assert.equal(chooseState(nodes,visible).key,'leaf','Prefer a visible editable leaf so the state and toolbar fit together.');
visible.delete('leaf');assert.equal(chooseState(nodes,visible).key,'compound');
visible.delete('compound');assert.equal(chooseState(nodes,visible),null,'Ignore hidden, nested and final states that lack the described controls.');
const parallelNodes=[{key:'nested',kind:'parallel',scope:'child'},{key:'hidden',kind:'parallel'},{key:'visible',kind:'parallel'}];
assert.equal(chooseParallel(parallelNodes,new Set(['visible'])).key,'visible');
assert.equal(chooseParallel(parallelNodes,new Set()).key,'hidden');
assert.equal(chooseParallel(nodes,visible),null);
const description=element('description-test');
const icon={classList:{add(){}},setAttribute(name,value){this[name]=value;}};
renderDescription(description,'Use {save} Save <xml> & keep your text.',name=>{assert.equal(name,'save');return icon;});
assert.equal(description.children[1],icon);assert.equal(icon['aria-hidden'],'true');
assert.equal(description.children[2],' Save <xml> & keep your text.','Description text must never be interpreted as HTML.');
renderDescription(description,'Use {save} Save.',()=>null);
assert.equal(description.children.join(''),'Use  Save.','Labels remain available if an icon is missing.');
const originalExample=fs.readFileSync(path.join(__dirname,'../examples/06 parallel.xml'),'utf8');
const liveExample=exampleWithOutput(originalExample);
assert(liveExample.includes("writeln('The tour received event e.')"));
assert(liveExample.includes("writeln('Both regions completed. The tour chart reached final state f.')"));
assert(liveExample.includes("on=\"done(p)\">\n            writeln("),'Tour actions should be on indented lines.');
assert.equal(steps.length,15);
assert.equal(steps[2].view,'split');
assert.equal(steps[6].target,'#layout-selection');
assert(!steps[6].also,'Only the parallel-state section should be highlighted.');
assert(steps[5].also.includes('toolbar-group-layout'));
assert(steps[7].also.includes('Save diagram'));
assert(!steps.some(step=>step.restartDemo));
assert.equal(exampleWithOutput(liveExample),liveExample,'The live demo action must be added only once.');
assert(!originalExample.includes('The tour received event e.'));
const original={view:'split',side:'run',drawer:'',viewport:{tx:123,ty:456,k:1.2}};
attach({capture:()=>original,show:async (step,isCurrent)=>{shown.push(step.title);pending.push(isCurrent);},restore:saved=>restored.push(saved)});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  element('start-tour').click();await flush();
  assert(element('studio-tour').open);
  assert.equal(element('tour-title').textContent,steps[0].title);
  assert(element('tour-back').disabled);
  element('tour-next').click();await flush();
  element('tour-back').click();await flush();
  assert.equal(element('tour-title').textContent,steps[0].title);
  element('tour-skip').click();assert(!element('studio-tour').open);
  assert.equal(restored[0],original,'Skip restores the captured workspace.');
  element('start-tour').click();await flush();
  for(let i=0;i<steps.length+1;i++){
    const before=element('tour-count').textContent;
    const running=element('tour-next').textContent==='Run example';
    const rerunning=element('tour-next').textContent==='Rerun example';
    element('tour-next').click();await flush();
    if(running || rerunning){
      assert.equal(element('tour-count').textContent,before,'Rerun is demonstrated within step 10.');
      assert(shown.at(-1)==='Run, rerun and stop');
      assert.equal(element('tour-next').textContent,running ? 'Rerun example' : 'Next');
    }
  }
  assert.equal(element('tour-next').textContent,'Finish');
  element('tour-next').click();assert.equal(restored[1],original);
  element('start-tour').click();await flush();
  let prevented=false;element('studio-tour').cancel({preventDefault(){prevented=true;}});
  assert(prevented);assert.equal(restored[2],original,'Escape uses the same restoration path.');
  element('start-tour').click();element('tour-skip').click();await flush();
  assert.equal(pending.at(-1)(),false,'An abandoned step must not change the selection after restoration.');
  assert(!element('studio-tour').open,'Skipping while a step is preparing must not reopen the tour.');
  assert.equal(restored.length,4);
  attach({capture:()=>original,show:async()=>{},restore(){}});
  element('start-tour').click();await flush();
  assert.equal(element('tour-progress').max,steps.length,'The isolated example must always show every step.');
  element('tour-skip').click();
  launchDemo();element('start-tour').click();
  const shell=element('tour-demo-shell'), demo=shell.child;
  assert(shell.open);assert.equal(demo.src,'https://example.test/index.html?tour=demo#06');
  listeners.message({source:{},origin:context.location.origin,data:{type:'sxml-tour-done'}});
  assert(shell.open,'Ignore messages from another frame.');
  listeners.message({source:demo.contentWindow,origin:context.location.origin,data:{type:'sxml-tour-ready'}});
  assert.equal(element('tour-demo-loading').hidden,true);assert.equal(demo.style.visibility,'');
  listeners.message({source:demo.contentWindow,origin:'https://untrusted.test',data:{type:'sxml-tour-done'}});
  assert(shell.open,'Ignore messages from a different origin.');
  listeners.message({source:demo.contentWindow,origin:context.location.origin,data:{type:'sxml-tour-done'}});
  assert(!shell.open);assert(demo.removed);assert.equal(document.activeElement.id,'start-tour');
  element('start-tour').click();listeners.message({source:shell.child.contentWindow,origin:context.location.origin,data:{type:'sxml-tour-error'}});
  assert.equal(element('tour-demo-retry').hidden,false);
  element('tour-demo-close').click();assert(!shell.open);
  console.log('Checked tour placement on desktop/tablet/phone, navigation, restart, finish, skip, Escape and skipping during an asynchronous step.');
})().catch(error=>{console.error(error);process.exitCode=1;});
