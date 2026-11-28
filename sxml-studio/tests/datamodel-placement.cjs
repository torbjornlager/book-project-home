const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = {XMLSerializer:class {}}; context.window=context;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js/sxml-model.js'),'utf8'),context);
const S=context.SXML;
function element(kind,attrs={},children=[]) {
  return {localName:kind,children,attributes:Object.entries(attrs).map(([name,value])=>({name,value})),
    getAttribute:name=>attrs[name]??null,textContent:'',hasAttribute:name=>name in attrs};
}
function node(kind,id,children=[],datamodels=[]) {
  return {kind,id,key:id,initial:children[0]?.id||'',children,datamodels,
    el:element(kind,kind==='statechart'?{version:'0.2'}:{id},[...datamodels.map(d=>d.el),...children.map(c=>c.el)]),
    transitions:[],defers:[],spawns:[]};
}
function validate(root) {return S.validate({root,transitions:[]});}
const dm=()=>({el:element('datamodel')});
const state=node('state','s0');
assert.equal(validate(node('statechart','#root',[state])).length,0,'Datamodel remains optional.');
assert.equal(validate(node('statechart','#root',[state],[dm()])).length,0);
assert(validate(node('statechart','#root',[state],[dm(),dm()])).some(p=>/at most one <datamodel>/.test(p.message)));
for(const kind of ['state','parallel','final']) {
  const child=node(kind,'s0',[],[dm()]);
  assert(validate(node('statechart','#root',[child])).some(p=>/direct child of <statechart>/.test(p.message)),kind);
  assert(!S.CHILDREN[kind].includes('datamodel'));
}
console.log('Checked optional single root datamodel, duplicate declarations and rejection inside states, parallels and finals.');
