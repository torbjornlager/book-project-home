const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context={XMLSerializer:class{}};context.window=context;
for(const file of ['sxml-model.js','editor-format.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js',file),'utf8'),context);
function el(name,kids=[],attrs={}){
 return {nodeType:1,localName:name,childNodes:kids,children:kids.filter(k=>k.nodeType===1),getAttribute:key=>attrs[key]??null,
 querySelectorAll:()=>kids.filter(k=>k.nodeType===1).flatMap(k=>[k,...k.querySelectorAll('*')])};
}
const text=data=>({nodeType:3,data}),comment={nodeType:8};
const body="\n  writeln('a  b'),\n    output(done)\n ";
const cdata='<![CDATA[\n  p :- X < 3, output(X).\n]]>';
const source='<?xml version="1.0"?>\n<!-- description -->\n<statechart version="0.2"><state id="s0"><go to="s1" if="ok">'+body+'</go><!-- note --> <state id=\'s1\'/><onentry>'+cdata+'</onentry></state></statechart>\n<!-- <example events>\nhello.\n-->\n';
const root=el('statechart',[el('state',[el('go',[text(body)]),comment,el('state'),el('onentry',[{nodeType:4}])])]);
const format=(source,root)=>context.SXMLFormat.format(source,{documentElement:root},context.SXML.locate(source,{documentElement:root}));
const result=format(source,root);
assert.equal(result,'<?xml version="1.0"?>\n<!-- description -->\n<statechart version="0.2">\n    <state id="s0">\n        <go to="s1" if="ok">'+body+'</go>\n        <!-- note -->\n        <state id=\'s1\'/>\n        <onentry>'+cdata+'</onentry>\n    </state>\n</statechart>\n\n<!-- <example events>\nhello.\n-->\n');
assert.equal(format(result,root),result,'Formatting is idempotent.');
for(const kind of ['datamodel','onentry','onexit','go','spawn']){
 const raw='<'+kind+'>'+body+'<!-- script note --></'+kind+'>';
 assert(format('<statechart>'+raw+'</statechart>',el('statechart',[el(kind,[text(body),comment])])).includes(raw));
}
for(const [raw,node] of [
 ['<custom>before <state/> after</custom>',el('custom',[text('before '),el('state'),text(' after')])],
 ['<state xml:space="preserve"> <state/>  </state>',el('state',[text(' '),el('state'),text('  ')],{'xml:space':'preserve'})],
 ['<state>&#10;<state/></state>',el('state',[text('\n'),el('state')])]
])assert(format('<statechart>'+raw+'</statechart>',el('statechart',[node])).includes(raw),'Mixed content, preserved space and explicit whitespace entities stay untouched.');
console.log('Checked structural indentation, stable ordering and attributes, exact Prolog/CDATA/comment preservation, XML declarations, mixed content, preserved space and idempotence.');
