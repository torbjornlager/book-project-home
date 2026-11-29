const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
class Element {
 constructor(localName){this.localName=localName;this.nodeType=1;this.childNodes=[];this.attrs={};this.classList={add(){}};}
 get children(){return this.childNodes.filter(n=>n.nodeType===1);}
 get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}));}
 get firstChild(){return this.childNodes[0]||null;}
 get firstElementChild(){return this.children[0]||null;}
 get textContent(){return this.childNodes.map(n=>n.nodeType===1?n.textContent:n.data).join('');}
 setAttribute(k,v){this.attrs[k]=v;}
 getAttribute(k){return this.attrs[k]??null;}
 appendChild(n){if(n.parentNode)n.remove();n.parentNode=this;this.childNodes.push(n);return n;}
 append(...items){items.forEach(n=>this.appendChild(typeof n==='string'?{nodeType:3,data:n}:n));}
 insertBefore(n,anchor){if(!anchor)return this.appendChild(n);if(n.parentNode)n.remove();n.parentNode=this;this.childNodes.splice(this.childNodes.indexOf(anchor),0,n);return n;}
 after(n){const siblings=this.parentNode.childNodes;this.parentNode.insertBefore(n,siblings[siblings.indexOf(this)+1]);}
 remove(){if(this.parentNode){const siblings=this.parentNode.childNodes;siblings.splice(siblings.indexOf(this),1);this.parentNode=null;}}
 removeChild(n){n.remove();}
}
const context={XMLSerializer:class{}};context.window=context;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js/sxml-model.js'),'utf8'),context);
const S=context.SXML;
const doc={createElement:name=>new Element(name),createTextNode:data=>({nodeType:3,data}),querySelector:()=>null};
for(const kind of ['state','parallel']) {
 const owner=new Element(kind);owner.setAttribute('id','parent');
 const exit=S.addItem(doc,owner,'onexit');
 S.addTransition(doc,owner,'target');S.addState(doc,owner,'state');const entry=S.addItem(doc,owner,'onentry');
 assert.deepEqual(owner.children.map(n=>n.localName),['onentry','state','go','onexit']);
 assert.equal(entry.textContent,'');assert.equal(exit.textContent,'');
 assert.equal(S.addItem(doc,owner,'onentry'),entry);assert.equal(S.addItem(doc,owner,'onexit'),exit);
 assert.equal(owner.children.length,4,'The tool must not create repeated action blocks.');
 S.addState(doc,owner,'history');
 assert.equal(owner.children[0],entry,'Adding history must not precede entry actions.');
 assert.equal(owner.children.at(-1),exit);
}
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const owner=new Element('state');
Object.assign(context,{model:{doc},run:{pid:null,starting:false},focusItem:null,edit:fn=>fn(),
 h:(tag,attrs,...children)=>{const el=new Element(tag);Object.assign(el.attrs,attrs);el.append(...children);return el;},
 area:(key,value,change)=>{const el=new Element('textarea');el.value=value;el.change=change;return el;}});
vm.runInNewContext(app.match(/function stateActionField\(box, n, list, name, title\) \{[\s\S]*?\n\}/)[0],context);
function fields(){const box=new Element('div');const list=owner.children.map((el,i)=>({key:'s/onentry'+i,el,body:el.textContent}));context.stateActionField(box,{key:'s',el:owner},list,'onentry','ENTRY ACTIONS');return box.children.filter(n=>n.localName==='textarea');}
let control=fields()[0];assert.equal(control.value,'');control.change('  ');assert.equal(owner.children.length,0);
control.change('writeln(hello)');assert.equal(owner.children.length,1);assert.equal(owner.children[0].textContent,'writeln(hello)');
fields()[0].change('');assert.equal(owner.children.length,0,'Clearing the optional action must remove its XML element.');
const first=S.addItem(doc,owner,'onentry');S.setScript(doc,first,'first(X)');
const extra=new Element('onentry');owner.appendChild(extra);S.setScript(doc,extra,'second(X)');
assert.equal(fields().length,2,'Existing repeated blocks remain separately editable.');assert.equal(owner.children.length,2);
const node={kind:'state',id:'s',key:'s',el:owner,initial:'',children:[],datamodels:[],transitions:[],defers:[],spawns:[]};
assert(!S.validate({root:{kind:'statechart',key:'#root',el:{attributes:[],children:[owner],getAttribute:()=> '0.2'},initial:'s',children:[node],datamodels:[],transitions:[],defers:[],spawns:[]},transitions:[]}).some(p=>p.severity==='error'),'Repeated blocks and noncanonical order are not validation errors.');
context.run.pid='running';assert(fields().every(f=>f.disabled));
console.log('Checked optional blank action fields, creation/removal, single blocks, XML insertion order, history placement and valid legacy repetitions.');
