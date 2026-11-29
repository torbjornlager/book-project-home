const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = {XMLSerializer: class {}}; context.window = context;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/sxml-model.js'), 'utf8'), context);
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
vm.runInNewContext(app.match(/function setTransitionTrigger\(el, mode, value\) \{[\s\S]*?\n\}/)[0], context);
const el = {attrs: {to: 'a b', on: 'reset', if: 'ready(X)'}, textContent: 'writeln(done)',
  setAttribute(k,v) {this.attrs[k]=v;}, removeAttribute(k) {delete this.attrs[k];}};
context.setTransitionTrigger(el, 'after', '0.5');
assert.equal(el.attrs.after, '0.5'); assert(!('on' in el.attrs));
context.setTransitionTrigger(el, 'event', 'start(Job)');
assert.equal(el.attrs.on, 'start(Job)'); assert(!('after' in el.attrs));
context.setTransitionTrigger(el, 'always', '');
assert(!('on' in el.attrs)); assert(!('after' in el.attrs));
context.setTransitionTrigger(el, 'after', '0');
assert.equal(el.attrs.after, '0', 'Zero-second transitions must remain timed transitions.');
assert.equal(el.attrs.to, 'a b', 'Mode changes must preserve multiple targets.');
assert.equal(el.attrs.if, 'ready(X)', 'Mode changes must preserve guards.');
assert.equal(el.textContent, 'writeln(done)', 'Mode changes must preserve action bodies.');
console.log('Checked exclusive trigger modes, fractional/zero delays, and preservation of guards, actions and multiple targets.');

// Priorities stay visible above Actions, with every sibling listed.
function element(tag,attrs={},...children) {
  return {tag,attrs,children:children.flat(),append(...items){this.children.push(...items);},setAttribute(name,value){this.attrs[name]=value;}};
}
const inspector={run:{pid:null,starting:false},transitionInspectorState:new WeakMap(),model:{nodes:[]},
  h:element,pathOf:()=>({childElementCount:0}),input:()=>element('input'),selectBox:()=>element('select'),
  area:(key,value,change,rows)=>Object.assign(element('textarea',{'data-f':key,rows}),{value}),
  summary:t=>t.key,removeSelected(){}};
vm.runInNewContext(app.match(/function transitionInspector\(box, t\) \{[\s\S]*?\n\}/)[0],inspector);
for(const count of [1,3]) for(const running of [false,true]) {
  inspector.run.pid=running?'live':null;
  const state={id:'s',kind:'state',transitions:[]};
  for(let i=0;i<count;i++)state.transitions.push({key:'go'+i,index:i,source:state,el:{},to:['target'],on:'event',body:''});
  if(count===3)state.transitions[0].cond='ready(X),\npermitted(X)';
  const box=element('div');inspector.transitionInspector(box,state.transitions[0]);
  const priority=box.children.find(e=>e.attrs?.class?.includes('transition-priorities'));
  const actions=box.children.find(e=>e.tag==='details');
  assert(priority&&priority.tag==='section','Priorities must be a permanently visible section.');
  assert(box.children.indexOf(priority)<box.children.indexOf(actions),'Priorities precedes Actions.');
  const rows=priority.children.filter(e=>e.attrs?.class==='trow');
  assert.equal(rows.length,count,'Show all sibling transitions.');
  assert.equal(rows[0].children[0].attrs['aria-current'],'true');
  assert.equal(rows[0].children[1].attrs.disabled,true,'First transition cannot move up.');
  assert.equal(rows.at(-1).children[2].attrs.disabled,true,'Last transition cannot move down.');
  if(running)assert(rows.every(row=>row.children[1].attrs.disabled&&row.children[2].attrs.disabled));
  const guard=box.children.find(e=>e.attrs?.class==='field transition-guard-row');
  assert.equal(guard.children[0].children[0],'Guard');
  const controls=guard.children[1].children;
  assert.equal(controls.at(-1).attrs['aria-label'],count===3?'Remove guard':'Add guard');
  assert.equal(controls.at(-1).children[0],count===3?'−':'+');
  assert.equal(controls.at(-1).attrs.disabled,running);
  if(count===3){
    assert.equal(controls[0].tag,'textarea');
    assert.equal(controls[0].attrs.rows,2);
    assert.equal(controls[0].value,state.transitions[0].cond);
    assert.equal(controls[0].disabled,running);
  }else assert.equal(controls.length,1,'Absent guards have just the addition button.');
}
console.log('Checked always-visible priority lists before Actions, single/multiple transitions, selection and disabled ordering controls during runs.');
context.h=element;context.SXMLDiagram={trigger:t=>t.on};
vm.runInNewContext(app.match(/function summary\(t\) \{[\s\S]*?\n\}/)[0],context);
const text=parts=>parts.map(p=>typeof p==='string'?p:text(p.children)).join('');
assert.equal(text(context.summary({on:'h',to:['f']})),'h · to f');
assert.equal(text(context.summary({on:'reset',to:[]})),'reset · stay');
console.log('Checked optional two-line guard fields and event/target summaries without source arrows.');
