const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../js/studio-welcome.js'),'utf8');
function setup({seen=false,blocked=false,search=''}={}) {
  const saved=new Map(seen?[['trinity-sxml-studio.welcome.v1','seen']]:[]);
  let tours=0,opens=0,writes=0;
  const elements={
    'studio-welcome':{open:false,showModal(){this.open=true;opens++;},close(){this.open=false;}},
    'start-tour':{focus(){},click(){assert.equal(elements['studio-welcome'].open,false,'Close welcome before opening the tour.');tours++;}},
    'welcome-tour':{focus(){this.focused=true;}},'welcome-edit':{}
  };
  const context={URLSearchParams,location:{search},document:{getElementById:id=>elements[id]},localStorage:{
    getItem(key){if(blocked)throw Error('Blocked');return saved.get(key);},
    setItem(key,value){if(blocked)throw Error('Blocked');writes++;saved.set(key,value);}
  }};
  context.window=context;vm.runInNewContext(code,context);
  return {show:context.SXMLWelcome.show,elements,saved,counts:()=>({tours,opens,writes})};
}
const first=setup();first.show();first.show();
assert.equal(first.elements['studio-welcome'].open,true);assert(first.elements['welcome-tour'].focused);
assert.deepEqual(first.counts(),{tours:0,opens:1,writes:0},'First visit invites rather than automatically starting a tour.');
first.elements['welcome-tour'].onclick();first.show();
assert.deepEqual(first.counts(),{tours:1,opens:1,writes:1});
const returning=setup({seen:true});returning.show();assert.equal(returning.counts().opens,0);
const editing=setup();editing.show();editing.elements['welcome-edit'].onclick();editing.show();
assert.deepEqual(editing.counts(),{tours:0,opens:1,writes:1});
const escaped=setup();escaped.show();let prevented=false;
escaped.elements['studio-welcome'].oncancel({preventDefault(){prevented=true;}});
assert(prevented);assert.equal(escaped.elements['studio-welcome'].open,false);assert.equal(escaped.counts().writes,1);
const blocked=setup({blocked:true});blocked.show();blocked.elements['welcome-edit'].onclick();blocked.show();
assert.deepEqual(blocked.counts(),{tours:0,opens:1,writes:0},'Unavailable storage must not trap the user or reopen the screen this visit.');
const demo=setup({search:'?tour=demo'});demo.show();assert.deepEqual(demo.counts(),{tours:0,opens:0,writes:0});
console.log('Checked first-use welcome, tour handoff, returning visitors, editing, Escape, blocked storage and tour isolation.');
