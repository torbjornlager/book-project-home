const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../js/diagram-image.js'),'utf8');
function setup(failure) {
  const calls=[];let canvas;
  const context={Blob,URL:{createObjectURL(blob){assert.equal(blob.type,'image/svg+xml;charset=utf-8');calls.push('create');return 'blob:test';},revokeObjectURL(url){assert.equal(url,'blob:test');calls.push('revoke');}},
    Image:class{set src(value){assert.equal(value,'blob:test');queueMicrotask(()=>failure==='load'?this.onerror():this.onload());}},
    document:{createElement(tag){assert.equal(tag,'canvas');canvas={getContext(){if(failure==='context')return null;return {set fillStyle(value){calls.push(['background',value]);},fillRect(...args){calls.push(['fill',...args]);},drawImage(image,...args){if(failure==='draw')throw Error('Draw failed');calls.push(['draw',...args]);}};},toBlob(callback,type){assert.equal(type,'image/png');callback(failure==='encode'?null:new Blob(['png'],{type}));}};return canvas;}}};
  context.window=context;vm.runInNewContext(source,context);return {...context.SXMLImage,calls,canvas:()=>canvas};
}
(async()=>{
  const normal=setup();assert.deepEqual(JSON.parse(JSON.stringify(normal.pngSize(400,300))),{width:800,height:600});
  for(const [width,height] of [[1,1],[10000,20000],[1000000,1],[1,1000000],[9000,9000],[2000,3000]]) {
    const size=normal.pngSize(width,height);assert(size.width>=1&&size.height>=1);assert(size.width<=4096&&size.height<=4096);assert(size.width*size.height<=16000000);
  }
  for(const width of [0,-1,NaN,Infinity])assert.throws(()=>normal.pngSize(width,100),/Invalid/);
  const blob=await normal.toPNG('<svg/>',400,300,'#123456');assert.equal(blob.type,'image/png');
  assert.deepEqual(normal.calls,['create',['background','#123456'],['fill',0,0,800,600],['draw',0,0,800,600],'revoke']);
  const transparent=setup();await transparent.toPNG('<svg/>',400,300,'transparent');
  assert(!transparent.calls.some(c=>Array.isArray(c)&&['fill','background'].includes(c[0])),'Transparent PNGs must retain the empty canvas alpha channel.');
  for(const failure of ['load','context','draw','encode']) {
    const bad=setup(failure);await assert.rejects(bad.toPNG('<svg/>',400,300,'#fff'));
    assert.equal(bad.calls.at(-1),'revoke','Always release the source image after a rasterization error.');
  }
  console.log('Checked PNG resolution, mobile canvas bounds, background, rendering/encoding errors and resource cleanup.');
})().catch(error=>{console.error(error);process.exitCode=1;});
