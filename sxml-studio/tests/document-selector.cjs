const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const parent={name:'parent.xml',source:'saved'};
const context={programs:[parent,{name:'01 example.xml',url:'examples/01.xml',source:null},
 {name:'changed.xml',url:'examples/02.xml',source:'old',draft:'draft'},
 {name:'↳ child.xml',parent,source:'nested'},{name:'downloaded.xml',url:'examples/03.xml',local:true,source:'saved'}],
 current:0,loadedIndex:0,editor:{getValue:()=> 'unsaved current'}};
vm.runInNewContext(app.match(/function documentChoices\(\) \{[\s\S]*?\n\}/)[0],context);
let choices=JSON.parse(JSON.stringify(context.documentChoices()));
assert.deepEqual(choices.map(c=>c.group),['Drafts','Examples','Drafts','Nested charts','Documents']);
assert.equal(choices[3].label,'child.xml · in parent.xml');
assert.deepEqual(choices.map(c=>c.value),['0','1','2','3','4'],'Grouping must retain original document identities.');
context.editor.getValue=()=> 'saved';
assert.equal(context.documentChoices()[0].group,'Documents');
context.current=1;context.loadedIndex=0;
assert.equal(context.documentChoices()[1].group,'Examples','Loading another document must not apply the old editor draft to it.');
console.log('Checked document grouping, active/inactive drafts, original identities, nested parent context and pristine/saved examples.');
