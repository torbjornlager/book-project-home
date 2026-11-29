const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const code=app.slice(app.indexOf('  let demoStart ='),app.indexOf('  let layoutPreview ='));
function setup(start,send,halt) {
  let starts=0,sends=0,stops=0,eventsInRun=0;
  const state={run:{node:null,pid:null,done:false},runControls(){},disposeNode(){stops++;state.run.node=null;state.run.pid=null;},
    async haltChart(){if(halt)await halt();state.disposeNode();},
    async startChart(){starts++;eventsInRun=0;state.run.done=false;state.run.node={};if(start)await start();state.run.pid='demo';},
    window:{studioTools:{async send(term){assert.equal(term,'e');sends++;if(send)await send();eventsInRun++;state.run.done=eventsInRun===3;return {};}}}};
  vm.createContext(state);vm.runInContext(code,state);
  return {state,counts:()=>({starts,sends,stops})};
}
(async()=>{
  let finishHalt, stoppedNewRun=false;
  const haltState={run:{node:{},pid:'old',busy:false,done:false,generation:1},
    runGoal:()=>new Promise(resolve=>finishHalt=resolve),setTimeout:fn=>fn(),
    stopRun:()=>{stoppedNewRun=true;}};
  vm.createContext(haltState);
  vm.runInContext(app.slice(app.indexOf('async function haltChart()'),app.indexOf('function sendTransition(')),haltState);
  const oldHalt=haltState.haltChart();haltState.run.generation++;haltState.run.pid='new';
  finishHalt();await oldHalt;
  assert.equal(stoppedNewRun,false,'A pending halt must never stop a newer run after navigating Back.');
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
  const restarted=completion.state.restartDemo();
  assert.equal(completion.state.restartDemo(),restarted);await restarted;
  assert.equal(completion.state.run.done,false);
  assert.deepEqual(completion.counts(),{starts:2,sends:3,stops:0},'Restart starts a fresh run after completion without sending events.');
  await completion.state.restartDemo();
  assert.equal(completion.counts().starts,2,'Resize and revisiting must not restart again.');
  completion.state.resetDemo();await completion.state.restartDemo();
  assert.deepEqual(completion.counts(),{starts:4,sends:6,stops:1},'After reset, replay completion before restarting.');
  const stopping=setup();
  const stopped=stopping.state.stopDemo();assert.equal(stopping.state.stopDemo(),stopped);await stopped;
  assert.equal(stopping.state.run.node,null);assert.equal(stopping.state.run.pid,null);
  assert.deepEqual(stopping.counts(),{starts:2,sends:3,stops:1},'Stop follows completion and restart, then disposes the engine.');
  await stopping.state.stopDemo();
  assert.equal(stopping.counts().stops,1,'Revisiting Stop must not halt again.');
  stopping.state.resetDemo();await stopping.state.stopDemo();
  assert.deepEqual(stopping.counts(),{starts:4,sends:6,stops:2},'Reset replays the demonstration through Stop.');
  let releaseStop;
  const halting=setup(null,null,()=>new Promise(resolve=>releaseStop=resolve));
  await halting.state.restartDemo();const stopPending=halting.state.stopDemo();
  await new Promise(resolve=>setImmediate(resolve));
  const cancelledStop=assert.rejects(stopPending,/did not stop/);
  halting.state.resetDemo();releaseStop();await cancelledStop;
  let releaseRestart;
  const restarting=setup(()=>restarting.counts().starts===2 ? new Promise(resolve=>releaseRestart=resolve) : undefined);
  await restarting.state.completeDemo();const restartPending=restarting.state.restartDemo();
  await new Promise(resolve=>setImmediate(resolve));
  const cancelledRestart=assert.rejects(restartPending,/did not restart/);
  restarting.state.resetDemo();releaseRestart();await cancelledRestart;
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
  console.log('Checked tour startup, events, completion, restart/stop deduplication and cancellation during startup, events, restart and stop.');
})().catch(error=>{console.error(error);process.exitCode=1;});
