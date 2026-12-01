const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../js/ui-preferences.js'), 'utf8');
function boot(saved, blocked = false, dark = false) {
  const styles = {}, classes = new Set(['light']);
  const buttons=['system','light','dark'].map(theme=>({dataset:{theme},setAttribute(key,value){this[key]=value;}}));
  let changed;
  const media={matches:dark,addEventListener(type,fn){assert.equal(type,'change');changed=fn;}};
  let stored = saved;
  const sandbox = {
    console: { warn() {} },
    matchMedia:query=>{assert.equal(query,'(prefers-color-scheme: dark)');return media;},
    localStorage: {
      getItem() { if (blocked) throw new Error('Storage unavailable'); return stored; },
      setItem(key, value) { if (blocked) throw new Error('Storage unavailable'); stored = value; }
    },
    document: {
      documentElement: { style: { setProperty: (key, value) => styles[key] = value } },
      body: { style: {}, classList: { toggle: (key, on) => on ? classes.add(key) : classes.delete(key) } },
      querySelectorAll: () => buttons
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(source, sandbox);
  return { ui: sandbox.SXMLUI, styles, classes, buttons, changeSystem(value){media.matches=value;changed();}, stored: () => stored };
}
const defaults = boot(null);
assert(defaults.classes.has('light'));
assert.equal(defaults.styles['--ui-font-scale'], 1);
assert.equal(defaults.styles['--ui-font-weight'], 500);
assert.equal(defaults.ui.preferences.theme,'system');
assert.equal(defaults.buttons[0]['aria-pressed'], 'true');
const darkDefault=boot(null,false,true);
assert.equal(darkDefault.ui.theme,'dark');
assert.equal(darkDefault.ui.preferences.theme,'system');
defaults.ui.apply({fontSize: 150, fontWeight: 700, theme: 'dark'});
assert.equal(defaults.styles['--ui-font-scale'], 1.5);
assert.equal(defaults.styles['--ui-font-weight'], 700);
assert(!defaults.classes.has('light'));
assert.equal(defaults.buttons[2]['aria-pressed'], 'true');
const restored = boot(defaults.stored());
assert.equal(restored.ui.preferences.fontSize, 150);
assert.equal(restored.ui.preferences.fontWeight, 700);
assert.equal(restored.ui.preferences.theme, 'dark');
for (const saved of ['invalid json', JSON.stringify({fontSize: 10000, fontWeight: 9999, theme: 'bad'}), null]) {
  const result = boot(saved);
  assert.equal(result.ui.preferences.fontSize, 100);
  assert.equal(result.ui.preferences.fontWeight, 500);
  assert(result.classes.has('light'));
  assert.equal(result.ui.preferences.theme,'system');
}
const blocked = boot(null, true);
blocked.ui.apply({fontSize: 120, fontWeight: 500, theme: 'dark'});
assert.equal(blocked.styles['--ui-font-scale'], 1.2);
console.log('Checked System default, font preferences, reload restoration, invalid data and unavailable storage.');

const system=boot(JSON.stringify({theme:'system'}),false,true);
assert.equal(system.ui.theme,'dark');
assert.equal(system.ui.preferences.theme,'system');
assert(!system.classes.has('light'));
assert.equal(system.buttons[0]['aria-pressed'],'true');
let updates=0;system.ui.onThemeChange=()=>updates++;
system.changeSystem(false);
assert.equal(system.ui.theme,'light');assert(system.classes.has('light'));assert.equal(updates,1);
assert.equal(JSON.parse(system.stored()).theme,'system');
system.ui.apply({theme:'dark'});system.changeSystem(false);
assert.equal(system.ui.theme,'dark');assert.equal(updates,1,'Explicit modes ignore device changes.');
assert.equal(boot(system.stored()).ui.theme,'dark');
console.log('Checked System mode follows device changes, explicit modes override it, selected buttons and reload persistence.');

for(const mode of ['light','dark']) {
 const explicit=boot(JSON.stringify({theme:mode}),false,mode==='light');
 assert.equal(explicit.ui.preferences.theme,mode);assert.equal(explicit.ui.theme,mode);
 explicit.ui.apply(explicit.ui.DEFAULTS);
 assert.equal(explicit.ui.preferences.theme,'system');
 assert.equal(explicit.buttons[0]['aria-pressed'],'true');
}
console.log('Checked existing explicit choices remain intact and resetting preferences restores System.');
