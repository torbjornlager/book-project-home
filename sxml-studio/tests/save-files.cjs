const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
const saving = app.slice(app.indexOf('async function saveFile('), app.indexOf("$('undo').onclick"));
function setup(picker) {
  const calls = [], buttons = {}, files = [{name: '↳ example.xml', source: '<old/>'}, {name: 'second.xml', source: '<second/>'}];
  let source = '<edited/>', drawing = 'drawing-A';
  const context = {
    window: {isSecureContext: true}, Blob,
    $: id => buttons[id] ||= {hidePopover(){},focus(){},getAttribute(){return this.checked?'true':'false';}}, programs: files, current: 0,
    editor: {getValue: () => source},
    download: (...args) => calls.push(['download', ...args]),
    status: text => calls.push(['status', text]),
    updateChrome: () => calls.push(['chrome']), saveRecovery: () => calls.push(['recovery']),
    console: {warn: () => {}},
    getComputedStyle: () => ({getPropertyValue: () => '#fff'}),
    diagram: {geo: {}, svg: {}, exportSVG: css => {calls.push(['snapshot', drawing]); return drawing + css;}},
    fetch: async () => {calls.push(['fetch']); return {ok: true, text: async () => 'svg.chart { color: red; }'};},
    DOMParser: class {parseFromString(text) {calls.push(['parse', text]); const style = {textContent: ''}; return {documentElement: {text, style, getAttribute:name=>name==='width'?'400':'300'}, querySelector: name => name === 'parsererror' ? null : style};}},
    SXMLImage:{async toPNG(source,width,height,background){calls.push(['png',source,width,height,background]);return new Blob([new Uint8Array([137,80,78,71,13,10,26,10])],{type:'image/png'});}},
    XMLSerializer: class {serializeToString(el) {return el.text + el.style.textContent;}}
  };
  if (picker) context.window.showSaveFilePicker = options => {calls.push(['picker', options]); return picker(options);};
  vm.runInNewContext(saving, context);
  return {context, calls, buttons, files, source: value => source = value, drawing: value => drawing = value};
}
function writableHandle(calls, failAt) {
  return {name: 'chosen.xml', async createWritable() {
    calls.push(['create']);
    if (failAt === 'create') throw Error('denied');
    return {async write(blob) {calls.push(['write', blob.type, await blob.text()]); if (failAt === 'write') throw Error('disk full');},
      async close() {calls.push(['close']); if (failAt === 'close') throw Error('disk full');}, async abort() {calls.push(['abort']);}};
  }};
}
(async () => {
  const io = [], native = setup(() => Promise.resolve(writableHandle(io)));
  await native.buttons.save.onclick();
  const options = native.calls.find(c => c[0] === 'picker')[1];
  assert.equal(options.suggestedName, 'example.xml');
  assert.equal(options.types[0].accept['application/xml'][0], '.xml');
  assert.deepEqual(io, [['create'], ['write', 'application/xml;charset=utf-8', '<edited/>'], ['close']]);
  assert.equal(native.files[0].source, '<edited/>');
  assert.equal(native.files[0].name, 'chosen.xml', 'Use the filename chosen in Save As.');
  assert.equal(native.files[0].url, undefined, 'Saved documents are independent of hosted originals.');
  assert.equal(native.files[0].local, true);
  assert(!native.calls.some(c => c[0] === 'download'));
  for (const name of ['AbortError', 'NotAllowedError']) {
    const cancelled = setup(() => Promise.reject(Object.assign(Error(name), {name})));
    await cancelled.buttons.save.onclick();
    assert.equal(cancelled.files[0].source, '<old/>');
    assert(!cancelled.calls.some(c => ['download', 'recovery'].includes(c[0])));
    await cancelled.buttons['export-svg'].onclick();
    assert(!cancelled.calls.some(c => ['fetch', 'download'].includes(c[0])), 'Cancelling SVG saving must not generate or download a file.');
  }
  for (const failAt of ['create', 'write', 'close']) {
    const io = [], failed = setup(() => Promise.resolve(writableHandle(io, failAt)));
    await failed.buttons.save.onclick();
    assert.equal(failed.files[0].source, '<old/>', 'Mark saved only after the file has been closed successfully.');
    assert(!failed.calls.some(c => ['download', 'recovery'].includes(c[0])));
    if (failAt !== 'create') assert(io.some(c => c[0] === 'abort'));
  }
  for (const name of [null, 'SecurityError', 'NotSupportedError']) {
    const fallback = setup(name && (() => Promise.reject(Object.assign(Error(name), {name}))));
    await fallback.buttons.save.onclick();
    assert.deepEqual(fallback.calls.find(c => c[0] === 'download').slice(1), ['example.xml', '<edited/>', 'application/xml;charset=utf-8']);
    assert.equal(fallback.files[0].source, '<edited/>');
  }
  const insecure = setup(() => {throw Error('Picker must not be called');});
  insecure.context.window.isSecureContext = false;
  await insecure.buttons.save.onclick();
  assert(insecure.calls.some(c => c[0] === 'download'));
  let resolve;
  const delayed = setup(() => new Promise(r => resolve = r));
  const pending = delayed.buttons.save.onclick();
  delayed.source('<changed during save/>'); delayed.context.current = 1;
  resolve(writableHandle([])); await pending;
  assert.equal(delayed.files[0].source, '<edited/>', 'Save the source captured when the button was clicked.');
  assert.equal(delayed.files[1].source, '<second/>', 'Do not mark a different document as saved.');
  let resolveSVG;
  const svgIO = [], svg = setup(() => new Promise(r => resolveSVG = r));
  const svgPending = svg.buttons['export-svg'].onclick();
  assert(!svg.calls.some(c => c[0] === 'fetch'), 'Open the picker before fetching SVG styles to preserve user activation.');
  const svgOptions = svg.calls.find(c => c[0] === 'picker')[1];
  assert.equal(svgOptions.suggestedName, 'example.svg');
  assert.equal(svgOptions.types[0].accept['image/svg+xml'][0], '.svg');
  svg.drawing('drawing-B'); svg.context.current = 1;
  resolveSVG(writableHandle(svgIO)); await svgPending;
  const output = svgIO.find(c => c[0] === 'write');
  assert.equal(output[1], 'image/svg+xml');
  assert(output[2].includes('drawing-A') && !output[2].includes('drawing-B'));
  assert(output[2].includes('svg { color: red; }'), 'The saved SVG must embed chart styles.');
  assert(output[2].includes('--font-ui:') && output[2].includes('--font-mono:'), 'Standalone exports must carry both shared font definitions.');
  assert.equal(svg.files[0].source, '<old/>', 'Saving SVG must not mark XML source as saved.');
  const fallbackSVG = setup(); await fallbackSVG.buttons['export-svg'].onclick();
  assert.equal(fallbackSVG.calls.find(c => c[0] === 'download')[1], 'example.svg');
  const pngIO=[], png=setup(()=>Promise.resolve({name:'chosen.png',async createWritable(){return {
    async write(blob){pngIO.push({type:blob.type,bytes:[...new Uint8Array(await blob.arrayBuffer())]});},async close(){}
  };}}));
  await png.buttons['export-png'].onclick();
  const pngOptions=png.calls.find(c=>c[0]==='picker')[1];
  assert.equal(pngOptions.suggestedName,'example.png');assert.equal(pngOptions.types[0].accept['image/png'][0],'.png');
  assert.deepEqual(pngIO,[{type:'image/png',bytes:[137,80,78,71,13,10,26,10]}],'Binary PNG bytes must survive saving.');
  assert.deepEqual(png.calls.find(c=>c[0]==='png').slice(2),[400,300,'#fff']);
  assert.equal(png.files[0].source,'<old/>');
  const pngFallback=setup();await pngFallback.buttons['export-png'].onclick();
  const pngDownload=pngFallback.calls.find(c=>c[0]==='download');
  assert.equal(pngDownload[1],'example.png');assert.equal(pngDownload[2].type,'image/png');
  const transparent=setup();transparent.context.$('export-transparent').checked=true;
  await transparent.buttons['export-png'].onclick();assert.equal(transparent.calls.find(c=>c[0]==='png')[4],'transparent');
  await transparent.buttons['export-svg'].onclick();assert(transparent.calls.find(c=>c[0]==='download'&&c[1]==='example.svg')[2].includes('background:transparent'));
  const pngCancel=setup(()=>Promise.reject(Object.assign(Error('cancel'),{name:'AbortError'})));
  await pngCancel.buttons['export-png'].onclick();assert(!pngCancel.calls.some(c=>['png','fetch'].includes(c[0])));
  console.log('Checked XML/SVG/PNG save dialogs, file types, cancellation, failures, download fallbacks, user activation and snapshots during asynchronous saves.');
})().catch(error => {console.error(error); process.exitCode = 1;});
