const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
global.window = global;
global.document = {
  createElement: () => ({getContext: () => ({})}),
  createElementNS: () => ({setAttribute() {}, remove() {}})
};
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../js/sxml-diagram.js'), 'utf8'));
const listeners = {}, selected = [], connected = [];
const windowListeners = {};
global.addEventListener = (type, listener) => { windowListeners[type] = listener; };
let edits = 0;
const svgClasses = new Set();
const svg = {
  addEventListener: (type, listener) => listeners[type] = listener,
  focus() {}, setPointerCapture() {}, releasePointerCapture() {},
  classList: {add(...names) {names.forEach(n=>svgClasses.add(n));}, remove(...names) {names.forEach(n=>svgClasses.delete(n));}}
};
const diagram = {
  svg, tx: 0, ty: 0, k: 1, running: false, readOnly: true,
  h: {onSelect: key => selected.push(key), onMove: () => edits++, onMoveLabel: () => edits++, onRetarget: () => edits++, onConnect: (a,b) => connected.push([a,b])},
  overlay: {appendChild() {}}, nodeEls: new Map(),
  _point: event => ({x: event.clientX, y: event.clientY}),
  _stateAt: () => 'target', _apply() {}
};
SXMLDiagram.Diagram.prototype._bind.call(diagram);
function target(key, state = false, note = false, label = false) {
  return {getAttribute: () => key, closest(selector) {
    return selector === '[data-key]' || (state && selector === '[data-state]') || (note && selector === '[data-note]') || (label && selector === '[data-edge]') ? this : null;
  }};
}
function gesture(object, moved = true, cancel = false) {
  const event = {button: 0, pointerId: 1, clientX: 10, clientY: 10, target: object, preventDefault() {}};
  listeners.pointerdown(event);
  if (moved) listeners.pointermove({...event, clientX: 110, clientY: 70});
  const type = cancel ? 'pointercancel' : 'pointerup';
  listeners[type]({...event, type, clientX: moved ? 110 : 10, clientY: moved ? 70 : 10});
}
for (const running of [false, true]) {
  diagram.running = running;
  for (const object of [target('state', true), target('transition'), target('label'), target('note')]) {
    const count = selected.length;
    gesture(object);
    gesture(object, true, true);
    assert.equal(selected.length, count, 'Dragging must not select or send an event.');
    assert.equal(diagram.tx, 0);
    assert.equal(diagram.ty, 0);
    gesture(object, false);
    assert.equal(selected.at(-1), object.getAttribute());
  }
}
assert.equal(edits, 0, 'Read-only or running object drags must not edit anything.');
diagram.running = false;
diagram.readOnly = false;
diagram.geo = {boxes: new Map([['state', {x: 10, y: 20, w: 100, h: 50}], ['note', {x: 0, y: 0, w: 80, h: 40}]])};
diagram.k = 2;
for (const object of [target('state', true), target('note', false, true), target('label', false, false, true)]) {
  gesture(object);
  gesture(object, true, true);
}
assert.equal(edits, 0, 'State, note and label drags must remain inert while editing, including at other zoom levels.');
gesture(target('transition'));
assert.equal(edits, 0, 'Transition retargeting must remain disabled.');
diagram.k = 1;
gesture({closest(selector) { return selector === '.edge' ? this : null; }});
assert.equal(diagram.tx, 0, 'Initial transition arrows must not pan when dragged.');
diagram.running = false;
gesture({closest: () => null});
assert.equal(diagram.tx, 100, 'Empty-canvas dragging must still pan.');
assert.equal(diagram.ty, 60);
const scroller = {closest: selector => selector === '.note-scroll' ? {} : null};
const selectionCount = selected.length;
gesture(scroller);
assert.equal(diagram.tx, 100, 'Dragging a note scrollbar must leave the canvas in place.');
assert.equal(selected.length, selectionCount, 'Using note content must not select another object.');
let prevented = false, shortcuts = 0;
diagram.h.onKey = () => shortcuts++;
listeners.wheel({target:scroller, preventDefault() {prevented = true;}});
listeners.keydown({target:scroller, key:'End'});
assert(!prevented, 'Scrolling inside the note must retain native scrolling.');
assert.equal(shortcuts, 0, 'Native note keyboard navigation must bypass canvas shortcuts.');
let zoomed = 0;
diagram.host = {getBoundingClientRect:()=>({left:0,top:0})};
diagram.closeEditor = () => {};
diagram.zoomBy = () => zoomed++;
const beforeWheel = {tx:diagram.tx,ty:diagram.ty};
listeners.wheel({target:{closest:()=>null},deltaX:50,deltaY:80,clientX:20,clientY:20,preventDefault(){}});
assert.deepEqual({tx:diagram.tx,ty:diagram.ty},beforeWheel,'Wheel and trackpad scrolling must not pan the chart.');
listeners.wheel({target:{closest:()=>null},ctrlKey:true,deltaY:10,clientX:20,clientY:20,preventDefault(){}});
assert.equal(zoomed,1,'Modified-wheel zoom must remain available.');
const commandWheel = () => listeners.wheel({target:{closest:()=>null},metaKey:true,deltaY:30,clientX:20,clientY:20,preventDefault(){}});
windowListeners.keydown({key:'Meta',metaKey:true});
commandWheel();
assert.equal(zoomed,2);
windowListeners.keyup({key:'Meta',metaKey:false});
commandWheel();
listeners.wheel({target:{closest:()=>null},deltaX:30,deltaY:40,preventDefault(){}});
assert.equal(zoomed,2,'Releasing Command must stop wheel zoom, including stale-modifier events.');
assert.deepEqual({tx:diagram.tx,ty:diagram.ty},beforeWheel,'Ordinary wheel scrolling after zoom must not pan.');
windowListeners.keydown({key:'Meta',metaKey:true});
commandWheel();
assert.equal(zoomed,3,'Pressing Command again must re-enable wheel zoom.');
windowListeners.blur();commandWheel();
assert.equal(zoomed,3,'Losing window focus must clear the modifier state.');
const note = {getAttribute:()=> '#root/datamodel0'};
const content = {offsetWidth:100,clientWidth:90,clientHeight:80,getBoundingClientRect:()=>({left:0,top:0,width:100})};
const noteText = {closest(selector) { return selector === '.note-scroll' ? {} : selector === '.note-content' ? content : selector === '[data-note]' || selector === '[data-key]' ? note : null; }};
gesture(noteText,false);
assert.equal(selected.at(-1),'#root/datamodel0','A click on datamodel text must select its note.');
const beforeDrag=selected.length;
gesture(noteText,true);
assert.equal(selected.length,beforeDrag,'Selecting text by dragging must not open the Inspector.');
content.clientWidth=5;
gesture(noteText,false);
assert.equal(selected.length,beforeDrag,'Clicks in the scrollbar area must remain native.');
diagram.tool = 'connect';
gesture(target('source', true));
assert.deepEqual(connected, [['source', 'target']], 'The explicit Transition tool must still create transitions.');
const spaceEvent = {key:' ',code:'Space',target:{closest:()=>null},preventDefault(){}};
const beforeSpaceSelection=selected.length, beforeConnections=connected.length;
for(const object of [target('state',true),target('transition'),noteText]) {
  const previous={x:diagram.tx,y:diagram.ty};
  windowListeners.keydown(spaceEvent);
  assert(svgClasses.has('pan-ready'));
  gesture(object);
  assert.equal(diagram.tx,previous.x+100);
  assert.equal(diagram.ty,previous.y+60);
  assert(!svgClasses.has('panning'),'Releasing the pointer must clear the grabbing cursor.');
  windowListeners.keyup(spaceEvent);
  assert(!svgClasses.has('pan-ready'));
}
assert.equal(selected.length,beforeSpaceSelection,'Space-drag must not select objects.');
assert.equal(connected.length,beforeConnections,'Space-drag must override the connection tool without creating transitions.');
windowListeners.keydown(spaceEvent);gesture(target('state',true),false);windowListeners.keyup(spaceEvent);
assert.equal(selected.length,beforeSpaceSelection,'Space-click must not select or edit.');
windowListeners.keydown({...spaceEvent,target:{closest:()=>({})}});
assert(!svgClasses.has('pan-ready'),'Typing Space in an input or activating a button must retain its normal action.');
windowListeners.keydown(spaceEvent);
const press={button:0,pointerId:1,clientX:10,clientY:10,target:target('state',true),preventDefault(){}};
listeners.pointerdown(press);
assert(svgClasses.has('panning'),'The grabbing cursor begins on pointerdown.');
windowListeners.blur();
const afterBlur={x:diagram.tx,y:diagram.ty};
listeners.pointermove({...press,clientX:100,clientY:100});
assert.deepEqual({x:diagram.tx,y:diagram.ty},afterBlur,'Losing window focus must cancel panning.');
assert(!svgClasses.has('pan-ready')&&!svgClasses.has('panning'));
windowListeners.keydown(spaceEvent);listeners.pointerdown(press);listeners.lostpointercapture({...press,type:'lostpointercapture'});windowListeners.keyup(spaceEvent);
assert(!svgClasses.has('panning'),'Lost pointer capture must clear panning.');
console.log('Checked inert state/note/label drags, zoom, cancellation, disabled transition retargeting, read-only runs, panning and transition creation.');
