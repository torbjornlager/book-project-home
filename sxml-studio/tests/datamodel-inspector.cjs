const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
for(const running of [false,true]) for(const narrow of [false,true]) {
 const calls=[],section={open:false},field={closest:()=>section,scrollIntoView(){calls.push('reveal');}};
 const context={diagram:{},model:{root:{key:'#root'}},run:{pid:running?'running':null},
   entryByKey:()=>({kind:'datamodel',key:'#root/datamodel0'}),select:key=>calls.push(key),showSide:name=>calls.push(name),
   $:id=>id==='inspector'?{querySelector:()=>field}:{setAttribute(){}},matchMedia:()=>({matches:narrow}),
   document:{body:{dataset:{}}}};
 vm.runInNewContext(app.match(/function onDiagramClick\(key\) \{[\s\S]*?\n\}/)[0],context);
 context.onDiagramClick('#root/datamodel0');
 assert.deepEqual(calls,['#root','inspector','reveal']);assert(section.open);
 assert.equal(context.document.body.dataset.drawer,narrow?'inspector':undefined);
}
console.log('Checked chart-root selection and opening a closed Datamodel section while stopped/running and in narrow layouts.');
