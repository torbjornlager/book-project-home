const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
vm.runInThisContext(fs.readFileSync(require('node:path').join(__dirname, '../js/studio-model.js'), 'utf8'));
const tools = SXMLStudio;
const meta = {descriptions:{a:'two--hyphens <tag>'},notes:['Text --> XML'],scenarios:[{name:'valid',steps:[]}]};
// Older documents can carry notes and metadata no longer editable in the UI.
const data = ' <studio>\n' + JSON.stringify(meta).replace(/-/g,'\\u002d').replace(/</g,'\\u003c') + '\n';
const comment = {nodeType:8,data}, doc = {childNodes:[comment]};
assert.deepEqual(tools.metadata(doc),meta);
assert.equal(comment.data,data,'Reading legacy metadata must never rewrite the source.');
assert.deepEqual(tools.metadata({childNodes:[]}),{descriptions:{},notes:[]});
assert.deepEqual(tools.metadata({childNodes:[{nodeType:8,data:' <studio> broken JSON'}]}),{descriptions:{},notes:[]});
assert.deepEqual(tools.metadata({childNodes:[{nodeType:8,data:' <studio> {"notes":["keep",1,null],"scenarios":[]}'}]}),{notes:['keep'],scenarios:[],descriptions:{}});
assert.equal(tools.description({childNodes:[{nodeType:8,data:' <description> "Order completed"'}]}),'Order completed');
assert.equal(tools.description({childNodes:[{nodeType:8,data:' <description> invalid'}]}),'');
console.log('Checked read-only legacy notes/metadata, malformed metadata, unknown fields and state descriptions.');
