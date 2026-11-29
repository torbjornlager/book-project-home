const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const app = fs.readFileSync(require('node:path').join(__dirname, '../js/app.js'), 'utf8');
const source = app.slice(app.indexOf('function saveRecovery()'), app.indexOf('/* ---------- source editor'));
let stored, draft = '<statechart/>', messages = [];
const file = {name:'example.xml',url:'examples/example.xml',source:draft,workspaceId:'stable-id'};
const sandbox = {TOUR_DEMO:false,programs:[file], current:0, loadedIndex:0, editor:{getValue:()=>draft}, RECOVERY_STORAGE:'test',
  localStorage:{setItem(key,value){stored=JSON.parse(value);}}, console:{warn(){}}, status:message=>messages.push(message)};
vm.createContext(sandbox); vm.runInContext(source,sandbox);
sandbox.saveRecovery();
assert.equal(stored.files[0].source,null,'Pristine examples must refresh from the server.');
draft = '<statechart><!-- <studio> {"scenarios":[]} --></statechart>';
sandbox.saveRecovery();
assert.equal(stored.files[0].draft,draft,'Unsaved annotations must survive reload.');
file.source = draft; file.local = true;
sandbox.saveRecovery();
assert.equal(stored.files[0].source,draft,'Downloading a modified example must not discard its annotations on reload.');
assert.equal(stored.files[0].draft,null);
file.name='renamed.xml'; sandbox.saveRecovery();
assert.equal(stored.files[0].workspaceId,'stable-id','Existing workspace identity must survive renaming.');
sandbox.localStorage.setItem=()=>{throw new Error('quota');};
assert.equal(sandbox.saveRecovery(),false);
assert.equal(messages.length,1);
console.log('Checked pristine refresh, draft persistence, saved example annotations, workspace identity and storage failure reporting.');

// Recovery stores the active parent chain, excluding other documents.
const parent = {name:'parent.xml',source:'parent original',draft:'parent edited'};
const child = {name:'child.xml',source:'child original',parent,spawnIndex:2};
sandbox.programs = [parent,{name:'unrelated.xml',source:'other'},child];
sandbox.current = sandbox.loadedIndex = 2;
sandbox.localStorage.setItem=(key,value)=>{stored=JSON.parse(value);};
draft = '<unfinished'; sandbox.saveRecovery();
assert.equal(stored.files.length,2);
assert.equal(stored.files[0].draft,'parent edited');
assert.equal(stored.files[1].draft,'<unfinished','Even malformed XML must be recovered verbatim.');
assert.equal(stored.files[1].parentIndex,0);
assert.equal(stored.selected,1);
const restore = app.match(/function restoreRecovery\(\) \{[\s\S]*?\n\}/)[0];
sandbox.LEGACY_STORAGE='legacy';sandbox.examplePrograms=()=>[{url:'examples/example.xml'}];
let saved=stored;
sandbox.localStorage.getItem=key=>key==='test' ? JSON.stringify(saved) : null;
vm.runInContext(restore,sandbox);
let recovered=sandbox.restoreRecovery();
assert.equal(recovered[1].parent,recovered[0]);
assert.equal(recovered[1].draft,'<unfinished');
assert.equal(recovered[1].spawnIndex,2);
// Migrate only the selected old document and its ancestors.
saved={files:[{name:'unrelated.xml',source:'other'},...stored.files.map((p,i)=>({...p,parentIndex:i?1:null}))],selected:2};
sandbox.localStorage.getItem=key=>key==='legacy'?JSON.stringify(saved):null;
recovered=sandbox.restoreRecovery();
assert.equal(recovered.length,2);assert.equal(recovered[0].name,'parent.xml');
saved.files[2].parentIndex=2;
assert.equal(sandbox.restoreRecovery(),null,'Reject cyclic recovery data.');
saved={files:[{name:'bad.xml',url:'https://untrusted.example/file'}],selected:0};
assert.equal(sandbox.restoreRecovery(),null,'Only bundled example URLs may be fetched during recovery.');
console.log('Checked active-only recovery, nested relationships, unfinished XML, legacy migration and invalid recovery data.');

const operations = app.slice(app.indexOf('function hasUnsavedChanges()'),app.indexOf('async function selectFile(index)'));
const opened=[], root={name:'old.xml',source:'old'};
const session={location:{hash:''},programs:[root],current:0,loadedIndex:0,editor:{getValue:()=> 'edited'},run:{},
  confirm:()=>false,clearTimeout(){},parseTimer:1,selectFile:index=>opened.push(index)};
vm.createContext(session);vm.runInContext(operations,session);
assert.equal(session.replaceDocument({name:'new.xml',source:'new'}),false);
assert.equal(session.programs[0],root);assert.equal(opened.length,0);
session.confirm=()=>true;
assert.equal(session.replaceDocument({name:'new.xml',source:'new'}),true);
assert.equal(session.programs.length,1);assert.equal(session.programs[0].name,'new.xml');
assert.equal(session.loadedIndex,-1,'The old editor must not become the new document’s draft.');
assert.equal(opened[0],0);
console.log('Checked cancellation and confirmation before replacing unsaved work.');

session.loadedIndex=0;session.editor.getValue=()=> 'new';
session.programs.push({name:'child.xml',source:'old child',draft:'edited child',parent:session.programs[0]});
assert.equal(session.hasUnsavedChanges(),false,'Saving a parent also saves edits already embedded from inactive nested views.');
(async () => {
  const root={name:'root.xml',source:'original root'};
  const middle={name:'middle.xml',source:'original middle',parent:root};
  const child={name:'child.xml',source:'original child',parent:middle};
  let shown;const flushed=[];
  const nested={TOUR_DEMO:false,programs:[root,middle,child],current:2,loadedIndex:2,editor:{getValue:()=> 'latest child',setValue:text=>shown=text,clearHistory(){}},
    run:{},window:{},updateFileSelection(){},writeBack(p,text){flushed.push(p.name);p.parent.draft='embedded '+text;},
    clearTimeout(){},parseTimer:1,diagram:{},$:()=>({replaceChildren(){}}),reparse(){},showSide(){},runControls(){},saveRecovery(){},SXMLWorkspace:{preferences:{side:'inspector'}}};
  vm.createContext(nested);vm.runInContext(app.match(/async function selectFile\(index\) \{[\s\S]*?\n\}/)[0],nested);
  await nested.selectFile(0);
  assert.deepEqual(flushed,['child.xml','middle.xml']);
  assert.equal(shown,'embedded embedded latest child','Navigation must flush the latest nested edits through every ancestor before loading the parent.');
  console.log('Checked nested navigation before the parse debounce and saved-parent dirty state.');
})().catch(error=>{console.error(error);process.exitCode=1;});

const beforeTour=JSON.stringify(stored);
sandbox.TOUR_DEMO=true;draft='temporary tour example';
assert.equal(sandbox.saveRecovery(),true);
assert.equal(JSON.stringify(stored),beforeTour,'The temporary example must never replace the user’s recovery data.');
sandbox.TOUR_DEMO=false;
