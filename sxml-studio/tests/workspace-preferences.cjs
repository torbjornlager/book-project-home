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
const defaults = {view:'split',side:'inspector',focus:false,files:null};
assert.deepEqual(plain(load(null).preferences),defaults);
assert.deepEqual(plain(load(JSON.stringify({...defaults,consoleOpen:true,timelineOpen:false})).preferences),defaults,'Ignore retired Run-section preferences.');
assert.deepEqual(plain(load(JSON.stringify({...defaults,section:'structure'})).preferences),defaults,'Ignore the retired Structure selection.');
const first = load(null);
first.save({view:'source',side:'run',focus:true,files:null});
assert.deepEqual(plain(load(stored).preferences),{view:'source',side:'run',focus:true,files:null});
const second = load(stored); second.save({view:'diagram'});
assert.equal(load(stored).preferences.view,'diagram');
assert.equal(load(stored).preferences.side,'run','Changing the view must not discard panel choices.');
second.save({view:'bad',side:[],focus:'yes'});
assert.equal(load(stored).preferences.view,'diagram');assert.equal(load(stored).preferences.focus,true);
assert.deepEqual(plain(load('{invalid').preferences),defaults);
assert.deepEqual(plain(load('null').preferences),defaults);
const blocked=load(null,true);blocked.save({view:'source'});assert.equal(blocked.preferences.view,'source');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
assert(app.includes('setView(SXMLWorkspace.preferences.view);'));
assert(app.includes('showSide(SXMLWorkspace.preferences.side);'));
assert(!app.includes("setView('diagram');\nconst wanted"));
console.log('Checked workspace defaults, all saved choices across reloads, partial updates, invalid/storage failures and restored startup view/panel.');

for (const files of [false,true]) {
  second.save({files});
  assert.equal(load(stored).preferences.files,files,'Files visibility must survive reloads.');
  second.save({view:'source',files:'invalid'});
  assert.equal(load(stored).preferences.files,files,'Partial updates preserve Files visibility.');
}
