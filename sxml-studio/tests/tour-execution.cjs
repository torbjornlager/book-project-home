const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const code=app.slice(app.indexOf('  let demoStart ='),app.indexOf('  let layoutPreview ='));
function setup(start,send) {
  let starts=0,sends=0,stops=0;
  const state={run:{node:null,pid:null},runControls(){},disposeNode(){stops++;state.run.node=null;state.run.pid=null;},
    async startChart(){starts++;state.run.node={};if(start)await start();state.run.pid='demo';},
    window:{studioTools:{async send(term){assert.equal(term,'e');sends++;if(send)await send();return {};}}}};
  vm.createContext(state);vm.runInContext(code,state);
  return {state,counts:()=>({starts,sends,stops})};
}
(async()=>{
  const demo=setup();
  const first=demo.state.startDemo();assert.equal(demo.state.startDemo(),first);
  await first;
  const event=demo.state.sendDemo();assert.equal(demo.state.sendDemo(),event);await event;
  await demo.state.startDemo();await demo.state.sendDemo();
  assert.deepEqual(demo.counts(),{starts:1,sends:1,stops:0},'Back/Next and resize must not restart or resend.');
  demo.state.resetDemo();await demo.state.sendDemo();
  assert.deepEqual(demo.counts(),{starts:2,sends:2,stops:1},'Returning from editing starts a fresh demonstration.');
  let release;
  const starting=setup(()=>new Promise(resolve=>release=resolve));
  const pending=starting.state.sendDemo();const rejected=assert.rejects(pending,/did not start/);
  starting.state.resetDemo();release();await rejected;
  assert.equal(starting.counts().sends,0,'Leaving during startup must not send a later event.');
  let acknowledge;
  const sending=setup(null,()=>new Promise(resolve=>acknowledge=resolve));
  await sending.state.startDemo();const waiting=sending.state.sendDemo();
  await new Promise(resolve=>setImmediate(resolve));
  const cancelled=assert.rejects(waiting,/event failed/);sending.state.resetDemo();acknowledge();await cancelled;
  assert.equal(sending.counts().stops,1,'Leaving during event execution disposes the demo engine.');
  console.log('Checked tour startup/event deduplication, restart after editing, cancellation during startup and cancellation during event execution.');
})().catch(error=>{console.error(error);process.exitCode=1;});
