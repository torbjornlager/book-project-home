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
assert.equal(result,'<?xml version="1.0"?>\n<!--\n\ndescription\n\n-->\n\n<statechart version="0.2">\n    <state id="s0">\n        <go to="s1" if="ok">'+body+'</go>\n        <!-- note -->\n        <state id=\'s1\'/>\n        <onentry>'+cdata+'</onentry>\n    </state>\n</statechart>\n\n<!-- <example events>\nhello.\n-->\n');
assert.equal(format(result,root),result,'Formatting is idempotent.');
for(const kind of ['datamodel','onentry','onexit','go','spawn']){
 const raw='<'+kind+'>'+body+'<!-- script note --></'+kind+'>';
 assert(format('<statechart>'+raw+'</statechart>',el('statechart',[el(kind,[text(body),comment])])).includes(raw));
 const spaced='\n    first.\n\n  \n    second.\n';
 const compact='\n    first.\n    second.\n';
 assert(format('<statechart><'+kind+'>'+spaced+'</'+kind+'></statechart>',el('statechart',[el(kind,[text(spaced)])])).includes('<'+kind+'>'+compact+'</'+kind+'>'));
}
const literals="output('first\n\nsecond'), output(\"first\n\nsecond\"), output(`first\n\nsecond`).\n\n/* note\n\nkept */\n\n<!-- note\n\nkept -->\n\n<![CDATA[first\n\nsecond]]>";
assert.equal(context.SXMLFormat.withoutBlankLines(literals),literals.replace(/\.\n\n/,'.\n').replace(/\*\/\n\n/,'*/\n').replace(/-->\n\n/,'-->\n'));
const nestedComment='/* outer /* nested */\n\nouter again */';
assert.equal(context.SXMLFormat.withoutBlankLines(nestedComment+'\n\nnext.'),nestedComment+'\nnext.');
assert.equal(context.SXMLFormat.withoutBlankLines("X = 0'a.\n\noutput('first\n\nsecond')."),"X = 0'a.\noutput('first\n\nsecond').");
const spacedState=el('state',[text('\n\n')]);
assert.equal(format('<statechart>\n\n<state>\n\n</state>\n\n</statechart>',el('statechart',[spacedState])), '<statechart>\n    <state>\n</state>\n</statechart>\n');
for(const [raw,node] of [
 ['<custom>before <state/> after</custom>',el('custom',[text('before '),el('state'),text(' after')])],
 ['<state xml:space="preserve"> <state/>  </state>',el('state',[text(' '),el('state'),text('  ')],{'xml:space':'preserve'})],
 ['<state>&#10;<state/></state>',el('state',[text('\n'),el('state')])]
])assert(format('<statechart>'+raw+'</statechart>',el('statechart',[node])).includes(raw),'Mixed content, preserved space and explicit whitespace entities stay untouched.');
const prose='This opening description contains enough words to require several shorter lines while keeping paragraphs separate and preserving all the original words.';
for(const gap of ['', '\n', '\n\n\n\n']) {
 const formatted=format('<!-- '+prose+'\n\nSecond paragraph with `code` and <tags>. -->'+gap+'<statechart/>',el('statechart'));
 const opening=formatted.match(/^(<!--[\s\S]*?-->)(\s*)<statechart/);
 assert.equal(opening[2],'\n\n','Exactly one blank line separates the comment and root element.');
 assert(opening[1].split('\n').every(line=>line.length<=60));
 assert.equal(opening[1].slice(4,-3).trim().replace(/\s+/g,' '),(prose+' Second paragraph with `code` and <tags>.'));
 assert(opening[1].includes('\n\nSecond paragraph'));
 assert.equal(format(formatted,el('statechart')),formatted);
}
for(const marker of ['<example events>','<examples>','<studio>','<layout>']) {
 const comment='<!-- '+marker+'\n'+prose+' -->';
 assert(format(comment+'<statechart/>',el('statechart')).startsWith(comment+'\n\n'));
}
for(const gap of ['', '\n', '\n\n', '\n\n\n\n', ' \r\n\t\r\n\r\n']) {
 const comment='<!-- <example events>\n\ninput([blue]).\n\n-->';
 const formatted=format('<statechart></statechart>'+gap+comment,el('statechart'));
 assert.equal(formatted,'<statechart></statechart>\n\n'+comment+'\n',
   'Exactly one blank line precedes the trailing comment; its contents stay unchanged.');
 assert.equal(format(formatted,el('statechart')),formatted);
}
const examples=fs.readdirSync(path.join(__dirname,'../examples')).filter(name=>name.endsWith('.xml'));
assert.equal(examples.length,17);
for(const name of examples) {
 const source=fs.readFileSync(path.join(__dirname,'../examples',name),'utf8');
 const opening=source.match(/^(<!--[\s\S]*?-->)(\s*)<statechart/);
 assert(opening,name);
 assert.equal(opening[2],'\n\n',name);
 assert(opening[1].split('\n').every(line=>line.length<=60),name);
 assert.equal(context.SXMLFormat.formatDescription(opening[1]),opening[1],name);
 const trailing=source.match(/<\/statechart>(\s*)<!--/);
 if(trailing) assert.equal(trailing[1],'\n\n',name);
 const chart=source.slice(source.indexOf('<statechart'),source.lastIndexOf('</statechart>'));
 assert(chart.trimEnd().split('\n').every(line=>line.trim()),'No blank lines inside '+name);
}
console.log('Checked 60-character opening descriptions in all 17 examples, paragraph and metadata preservation, one blank line before XML and formatter idempotence.');
console.log('Checked structural indentation, stable ordering and attributes, blank-line removal and Prolog literal/CDATA/comment preservation, XML declarations, mixed content, preserved space and idempotence.');
