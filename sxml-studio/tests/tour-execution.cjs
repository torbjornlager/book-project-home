const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const code=app.slice(app.indexOf('  let demoStart ='),app.indexOf('  let layoutPreview ='));
function setup(start,send) {
  let starts=0,sends=0,stops=0,eventsInRun=0;
  const state={run:{node:null,pid:null,done:false},runControls(){},disposeNode(){stops++;state.run.node=null;state.run.pid=null;},
    async startChart(){starts++;eventsInRun=0;state.run.done=false;state.run.node={};if(start)await start();state.run.pid='demo';},
    window:{studioTools:{async send(term){assert.equal(term,'e');sends++;if(send)await send();eventsInRun++;state.run.done=eventsInRun===3;return {};}}}};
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
  const completion=setup();
  await completion.state.sendDemo();
  const completed=completion.state.completeDemo();assert.equal(completion.state.completeDemo(),completed);await completed;
  assert.equal(completion.state.run.done,true);
  assert.deepEqual(completion.counts(),{starts:1,sends:3,stops:0},'Exactly three events complete both regions and the chart.');
  await completion.state.completeDemo();assert.equal(completion.counts().sends,3,'Revisiting completion must not send another event.');
  let releaseCompletion, eventCount=0;
  const interrupted=setup(null,()=>{eventCount++;if(eventCount===2)return new Promise(resolve=>releaseCompletion=resolve);});
  await interrupted.state.sendDemo();const completing=interrupted.state.completeDemo();
  await new Promise(resolve=>setImmediate(resolve));
  const stoppedCompletion=assert.rejects(completing,/completion changed/);
  interrupted.state.resetDemo();releaseCompletion();await stoppedCompletion;
  assert.equal(interrupted.counts().sends,2,'Cancellation must prevent the remaining completion event.');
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
