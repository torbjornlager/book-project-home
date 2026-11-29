const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const context = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../js/editor-search.js'),'utf8'),context);
const {findMatches,replaceMatches} = context.window.SXMLSearch;
const find = (...args) => JSON.parse(JSON.stringify(findMatches(...args)));
assert.deepEqual(find('a([X]). a([X]).','a([X]).'),[{from:0,to:7},{from:8,to:15}]);
assert.deepEqual(find('State state STATE','state',true),[{from:6,to:11}]);
assert.equal(find('State state STATE','state').length,3);
assert.deepEqual(find('abc',''),[]);
assert.deepEqual(find('aaaaa','aa'),[{from:0,to:2},{from:2,to:4}]);
assert.deepEqual(find('😀\nfoo\nfoo','foo'),[{from:3,to:6},{from:7,to:10}]);
for(const replacement of ['longer value','$&','']) {
  let source='one one one',operations=0;
  const editor={operation:fn=>{operations++;fn();},posFromIndex:i=>i,
    replaceRange:(value,from,to)=>{source=source.slice(0,from)+value+source.slice(to);}};
  replaceMatches(editor,findMatches(source,'one'),replacement,'test');
  assert.equal(source,[replacement,replacement,replacement].join(' '));
  assert.equal(operations,1,'Replace all is one editor operation.');
}
console.log('Checked literal Prolog searches, case matching, Unicode/multiline offsets, and replacement of all original matches in one operation.');
