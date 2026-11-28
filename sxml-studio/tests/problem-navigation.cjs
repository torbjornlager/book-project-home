const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const owner = {}, offending = {}, calls = [];
let text = 'current';
const context = {
  document:{body:{dataset:{view:'split'}}}, errLine:null, locatedText:'current',
  located:{map:new Map([[owner,{start:0}],[offending,{start:40}]])},
  entryByKey:()=>({key:'parent',el:owner}), select:(...args)=>calls.push(['select',...args]),
  setView:view=>{context.document.body.dataset.view=view;},
  editor:{getValue:()=>text,posFromIndex:pos=>({line:pos/10,ch:2}),lineCount:()=>10,
    getLineHandle:line=>line,removeLineClass:(...args)=>calls.push(['remove',...args]),
    addLineClass:(...args)=>calls.push(['highlight',...args]),setCursor:(...args)=>calls.push(['cursor',...args]),
    focus:()=>calls.push(['focus']),scrollIntoView:(...args)=>calls.push(['scroll',...args])}
};
vm.runInNewContext(app.match(/function revealProblem\(problem\) \{[\s\S]*?\n\}/)[0],context);
context.revealProblem({key:'parent',el:offending});
assert.deepEqual(calls.find(c=>c[0]==='cursor'),['cursor',4,2],'Use the offending element, not its owner.');
assert.deepEqual(calls.find(c=>c[0]==='highlight'),['highlight',4,'background','err-line']);
assert(calls.some(c=>c[0]==='focus')); assert(calls.some(c=>c[0]==='scroll'));
calls.length=0;
context.revealProblem({line:8});
assert.deepEqual(calls.find(c=>c[0]==='remove'),['remove',4,'background','err-line']);
assert.deepEqual(calls.find(c=>c[0]==='cursor'),['cursor',7,0],'Parser lines are one-based.');
calls.length=0; text='edited';
context.revealProblem({key:'parent',el:offending});
assert.equal(calls.length,0,'Do not follow stale source ranges after an edit.');
context.document.body.dataset.view='diagram';
context.revealProblem({line:3});
assert.equal(context.document.body.dataset.view,'split');
console.log('Checked exact-element navigation, parser lines, line highlights, focus/scroll, stale ranges and source visibility.');
