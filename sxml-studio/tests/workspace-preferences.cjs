const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const code = fs.readFileSync(path.join(__dirname,'../js/studio-workspace.js'),'utf8');
let stored;
function load(value, fail = false) {
  const context = {localStorage:{getItem(){if(fail)throw Error('blocked');return value;},setItem(key,text){if(fail)throw Error('blocked');stored=text;}}};
  context.window=context; vm.runInNewContext(code,context); return context.SXMLWorkspace;
}
const plain = value => JSON.parse(JSON.stringify(value));
const defaults = {view:'split',side:'inspector'};
assert.deepEqual(plain(load(null).preferences),defaults);
assert.deepEqual(plain(load(JSON.stringify({...defaults,consoleOpen:true,timelineOpen:false})).preferences),defaults,'Ignore retired Run-section preferences.');
assert.deepEqual(plain(load(JSON.stringify({...defaults,section:'structure'})).preferences),defaults,'Ignore the retired Structure selection.');
const first = load(null);
first.save({view:'source',side:'run'});
assert.deepEqual(plain(load(stored).preferences),{view:'source',side:'run'});
const second = load(stored); second.save({view:'diagram'});
assert.equal(load(stored).preferences.view,'diagram');
assert.equal(load(stored).preferences.side,'run','Changing the view must not discard panel choices.');
second.save({view:'bad',side:[],focus:'yes'});
assert.equal(load(stored).preferences.view,'diagram');
assert(!('focus' in load(stored).preferences));
assert.deepEqual(plain(load('{invalid').preferences),defaults);
assert.deepEqual(plain(load('null').preferences),defaults);
const blocked=load(null,true);blocked.save({view:'source'});assert.equal(blocked.preferences.view,'source');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
assert(app.includes('setView(SXMLWorkspace.preferences.view);'));
assert(app.includes('showSide(SXMLWorkspace.preferences.side);'));
assert(!app.includes("setView('diagram');\nconst wanted"));
console.log('Checked workspace defaults, all saved choices across reloads, partial updates, invalid/storage failures and restored startup view/panel.');

assert.deepEqual(plain(load(JSON.stringify({...defaults,files:false})).preferences),defaults,'Ignore the retired explorer visibility preference.');

assert.deepEqual(plain(load(JSON.stringify({...defaults,focus:true})).preferences),defaults,'Ignore the retired Focus canvas preference, including an active saved setting.');

// Tour previews use these same controls without changing saved preferences.
const nodes = new Map(), changes = [];let fits=0;
const node=id=>{if(!nodes.has(id))nodes.set(id,{setAttribute(){},dataset:{view:id}});return nodes.get(id);};
const preview={SXMLWorkspace:{save:value=>changes.push(value)},document:{body:{dataset:{}},querySelectorAll:()=>['source','split','diagram'].map(node)},
  $:node,editor:{refresh(){}},requestAnimationFrame:fn=>fn(),diagram:{fit(){fits++;}}};
vm.createContext(preview);
vm.runInContext(app.match(/function setView\(view, remember = true\) \{[\s\S]*?\n\}/)[0],preview);
vm.runInContext(app.match(/function showSide\(name, remember = true\) \{[\s\S]*?\n\}/)[0],preview);
preview.setView('source',false);preview.showSide('run',false);
assert.equal(changes.length,0);assert.equal(fits,0);
assert.equal(preview.document.body.dataset.view,'source');assert.equal(node('run').hidden,false);
preview.setView('diagram');preview.showSide('inspector');
assert.equal(changes.length,2);assert.equal(fits,1);
console.log('Checked temporary tour views/panels preserve saved preferences and normal controls still save.');

let demoWrites=0;
const demoContext={location:{search:'?tour=demo'},localStorage:{getItem:()=>JSON.stringify(defaults),setItem(){demoWrites++;}}};
demoContext.window=demoContext;vm.runInNewContext(code,demoContext);
demoContext.SXMLWorkspace.save({view:'diagram'});
assert.equal(demoContext.SXMLWorkspace.preferences.view,'diagram');

assert.equal(demoWrites,0,'The isolated tour must not write workspace preferences.');
