/* SXML Studio — application: documents, source editor, inspector, live run. */
'use strict';
const $ = id => document.getElementById(id);
const EXAMPLES = [
  '01 pause-and-resume', '02 spaghetti', '03 emotions', '04 clock', '05 pingpong', '06 parallel',
  '07 deferred-events', '08 closure', '09 gcd', '10 shared-database', '11 boxshop-1', '12 boxshop-2',
  '13 spawn-actor', '14 spawn-toplevel', '15 spawn-server', '16 spawn-supervisor', '17 spawn-statechart'
];
const TOUR_DEMO = new URLSearchParams(location.search).get('tour') === 'demo';
const RECOVERY_STORAGE = 'trinity-sxml-studio.recovery.v1';
// Read-only fallback for drafts saved before the Files explorer was removed.
const LEGACY_STORAGE = 'trinity-sxml-studio.explorer.v1';
const examplePrograms = () => EXAMPLES.map(name => ({ name: name + '.xml', url: 'examples/' + encodeURIComponent(name + '.xml'), source: null }));

// Keep only the current document and its parent chain, never a browser file library.
function restoreRecovery() {
  try {
    const saved = JSON.parse(localStorage.getItem(RECOVERY_STORAGE) || localStorage.getItem(LEGACY_STORAGE));
    if (!saved || !Array.isArray(saved.files) || !saved.files.length) return null;
    const urls = new Set(examplePrograms().map(p => p.url));
    const selected = Number.isInteger(saved.selected) && saved.files[saved.selected] ? saved.selected : 0;
    const chain = [], seen = new Set();
    let index = selected;
    while (index != null) {
      if (!Number.isInteger(index) || index < 0 || !saved.files[index] || seen.has(index)) throw new Error('Invalid recovery chain');
      seen.add(index);
      const p = saved.files[index];
      if (typeof p.name !== 'string' || (p.url != null && !urls.has(p.url)) ||
          (p.source != null && typeof p.source !== 'string') ||
          (p.draft != null && typeof p.draft !== 'string') || (!p.url && p.source == null) ||
          (p.parentIndex != null && !Number.isInteger(p.spawnIndex))) throw new Error('Invalid recovery document');
      chain.unshift({name:p.name, url:p.url, source:p.source ?? null, draft:p.draft ?? null,
        spawnIndex:p.spawnIndex, workspaceId:p.workspaceId, local:!!p.local});
      index = p.parentIndex;
    }
    chain.forEach((p, i) => { if (i) p.parent = chain[i - 1]; });
    return chain;
  } catch (e) {
    console.warn('Could not restore the document:', e);
    return null;
  }
}
const recoveredDocuments = TOUR_DEMO ? null : restoreRecovery();
const programs = recoveredDocuments || [{name:'untitled.xml', source:null}];

function saveRecovery() {
  if (TOUR_DEMO) return true;
  try {
    const chain = [];
    for (let p = programs[current]; p; p = p.parent) chain.unshift(p);
    const files = chain.map((p, i) => {
      const draft = p === programs[current] && loadedIndex === current ? editor.getValue() : p.draft;
      const modified = draft != null && draft !== p.source;
      return {name:p.name, url:p.url, source:p.url && !modified && !p.local ? null : p.source,
        draft:modified ? draft : null, parentIndex:i ? i - 1 : null,
        spawnIndex:p.spawnIndex, workspaceId:p.workspaceId, local:!!p.local};
    });
    localStorage.setItem(RECOVERY_STORAGE, JSON.stringify({files, selected:files.length - 1}));
    return true;
  } catch (e) {
    console.warn('Could not save recovery data:', e);
    status('Automatic recovery unavailable · Save your document before leaving');
    return false;
  }
}

/* ---------- source editor ---------- */

CodeMirror.defineMode('sxml', () => ({
  startState: () => ({ ctx: 'text' }),
  token(stream, st) {
    if (st.ctx === 'comment') {
      if (stream.skipTo('-->')) { stream.match('-->'); st.ctx = 'text'; } else stream.skipToEnd();
      return 'comment';
    }
    if (st.ctx === 'cdata') {
      if (stream.match(']]>')) { st.ctx = 'text'; return 'atom'; }
      if (stream.match(/^<\/?[A-Za-z][\w-]*/)) return 'tag';
      if (stream.match(/^"[^"]*"/)) return 'string';
      stream.next(); return null;
    }
    if (st.ctx === 'tag') {
      if (stream.eatSpace()) return null;
      if (stream.match(/^\/?>/)) { st.ctx = 'text'; return 'tag'; }
      if (stream.match(/^"[^"]*"?/) || stream.match(/^'[^']*'?/)) return 'string';
      if (stream.match(/^[\w:.-]+/)) return 'attribute';
      stream.next(); return null;
    }
    if (stream.match('<!--')) { st.ctx = 'comment'; return 'comment'; }
    if (stream.match('<![CDATA[')) { st.ctx = 'cdata'; return 'atom'; }
    if (stream.match(/^<\/?[A-Za-z][\w.-]*/)) { st.ctx = 'tag'; return 'tag'; }
    if (stream.eatSpace()) return null;
    if (stream.match(/^'(?:[^'\\]|\\.|'')*'/)) return 'string';
    if (stream.match(/^[a-z]\w*/)) return null;
    if (stream.match(/^[A-Z_]\w*/)) return 'variable-2';
    if (stream.match(/^\d+(?:\.\d+)?/)) return 'number';
    stream.next(); return null;
  }
}));
const editor = CodeMirror.fromTextArea($('source'), { lineNumbers: true, mode: 'sxml', indentUnit: 4, tabSize: 4, lineWrapping: false, extraKeys: {
  Tab: cm => cm.execCommand('insertSoftTab'),
  'Ctrl-Z': () => changeHistory('undo'), 'Cmd-Z': () => changeHistory('undo'),
  'Shift-Ctrl-Z': () => changeHistory('redo'), 'Shift-Cmd-Z': () => changeHistory('redo'),
  'Ctrl-Y': () => changeHistory('redo'), 'Cmd-Y': () => changeHistory('redo'),
  'Ctrl-F': () => editorSearch.open(), 'Cmd-F': () => editorSearch.open(),
  'Ctrl-H': () => editorSearch.open(true), 'Cmd-Alt-F': () => editorSearch.open(true)
} });
editor.getInputField().setAttribute('aria-label', 'SXML source');
const editorSearch = SXMLSearch.attach(editor);

/* ---------- state ---------- */

let current = 0, loadedIndex = -1;
let model = null;            // last model built from well-formed source
let located = null;          // element -> source range
let selEl = null;            // selected DOM element
let selKey = '#root';
let silent = false;          // suppress editor change handling during programmatic updates
let parseTimer = null;
let focusItem = null;        // item key to highlight in the inspector
let selectionLines = [], errLine = null, locatedText = null;
let snap = null;             // source text of every element, for format-preserving edits
let nextConnectionEdit = 0;

const diagram = new SXMLDiagram.Diagram($('chart'), {
  onSelect(key) { onDiagramClick(key); },
  onOpen(key) { openInInspector(key); },
  onDouble(key, info) { diagramDouble(key, info); },
  stateActions(key) { return stateActions(key); },
  onStateAction(key, action) { stateAction(key, action); },
  onConnect(source, target, opts) { connect(source, target, opts); },
  onZoom(k) { $('zoom').textContent = Math.round(k * 100) + '%'; },
  onKey(ev) { diagramKey(ev); }
});

function status(text) { $('status').textContent = '● ' + text; }
const SPACING_STORAGE = 'trinity-sxml-studio.spacing.v1';
try {
  const saved = JSON.parse(localStorage.getItem(SPACING_STORAGE));
  for (const axis of ['horizontal', 'vertical']) {
    const value = saved && saved[axis];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 && value % 5 === 0) diagram[axis + 'Spacing'] = value;
  }
} catch (e) { console.warn('Could not restore spacing preferences:', e); }

const EXPERIMENTS_STORAGE = 'trinity-sxml-studio.layout-experiments.v1';
try {
  diagram.layoutExperiments = SXMLDiagram.normalizeExperiments(JSON.parse(localStorage.getItem(EXPERIMENTS_STORAGE)));
} catch (e) { console.warn('Could not restore layout preferences:', e); }

function syncSpacingControls() {
  for (const axis of ['horizontal', 'vertical']) {
    const value = diagram[axis + 'Spacing'];
    $('spacing-' + axis).value = value;
    $('spacing-' + axis + '-value').textContent = value + '%';
  }
  for (const key of ['compaction', 'labels', 'order', 'loops', 'alignment', 'effort', 'padding', 'sides']) $('layout-' + key).value = diagram.layoutExperiments[key];
}
function showLayoutStatus() {
  $('spacing-status').textContent = diagram.geo?.fallbackNotes?.join(' ') || '';
  requestAnimationFrame(positionLayoutPopover);
}
let spacingTimer = null, spacingGeneration = 0;
function saveSpacingPreferences() {
  try { localStorage.setItem(SPACING_STORAGE, JSON.stringify({ horizontal: diagram.horizontalSpacing, vertical: diagram.verticalSpacing })); }
  catch (e) { console.warn('Could not save spacing preferences:', e); }
}
function changeSpacing() {
  syncSpacingControls();
  saveSpacingPreferences();
  clearTimeout(spacingTimer);
  const generation = ++spacingGeneration;
  spacingTimer = setTimeout(async () => {
    if (run.pid || run.starting || !model || $('chart').classList.contains('stale')) return;
    $('spacing-status').textContent = 'Laying out…';
    try {
      await diagram.setModel(model, { preserveViewport: true });
      if (generation === spacingGeneration) showLayoutStatus();
    } catch (e) {
      if (generation === spacingGeneration) $('spacing-status').textContent = 'Could not apply layout. Try resetting the layout or spacing.';
      console.warn('Spacing layout failed:', e);
      requestAnimationFrame(positionLayoutPopover);
    }
  }, 120);
}
for (const axis of ['horizontal', 'vertical']) $('spacing-' + axis).oninput = e => {
  if (run.pid || run.starting) return;
  diagram[axis + 'Spacing'] = Number(e.target.value);
  changeSpacing();
};
for (const axis of ['horizontal', 'vertical']) $('spacing-reset-' + axis).onclick = () => {
  if (run.pid || run.starting) return;
  diagram[axis + 'Spacing'] = 50;
  changeSpacing();
};
/* The toolbar's spacing sliders open just below their buttons. */
for (const [pop, btn] of [['spacing-h-popover', 'spacing-h-toggle'], ['spacing-v-popover', 'spacing-v-toggle']]) {
  $(pop).addEventListener('toggle', ev => {
    if (ev.newState !== 'open') return;
    const b = $(btn).getBoundingClientRect(), panel = $(pop).getBoundingClientRect();
    $(pop).style.left = Math.max(12, Math.min(b.left, window.innerWidth - panel.width - 12)) + 'px';
    $(pop).style.top = Math.max(12, Math.min(b.bottom + 6, window.innerHeight - panel.height - 12)) + 'px';
  });
}
function saveLayoutExperiments(relayout = true) {
  try { localStorage.setItem(EXPERIMENTS_STORAGE, JSON.stringify(diagram.layoutExperiments)); }
  catch (e) { console.warn('Could not save layout preferences:', e); }
  if (relayout) changeSpacing();
}
for (const key of ['compaction', 'labels', 'order', 'loops', 'alignment', 'effort', 'padding', 'sides']) $('layout-' + key).onchange = e => {
  if (run.pid || run.starting) return;
  diagram.layoutExperiments = SXMLDiagram.normalizeExperiments(Object.assign({}, diagram.layoutExperiments, { [key]: e.target.value }));
  saveLayoutExperiments();
};
$('layout-reset').onclick = () => {
  if (run.pid || run.starting) return;
  diagram.layoutExperiments = SXMLDiagram.normalizeExperiments();
  saveLayoutExperiments();
};
syncSpacingControls();

/* Region arrangement belongs to the selected parallel state, not browser preferences. */
function syncRegionArrangement() {
  const entry = entryFor(selEl);
  const node = entry && entry.kind === 'parallel' ? entry : null;
  const control = $('layout-region-arrangement');
  $('layout-selection-title').textContent = 'Selected parallel state' + (node ? ' — ' + node.id : '');
  $('layout-region-options').hidden = !node;
  control.disabled = !node || !!run.pid || run.starting;
  if (!node) {
    $('layout-region-hint').textContent = 'Select a parallel state in the diagram to arrange its regions.';
    return;
  }
  const safe = SXMLDiagram.canArrangeRegions(model, node);
  const saved = model.layout && model.layout[node.key] && model.layout[node.key]['@regions'];
  control.value = saved || (safe ? 'DOWN' : 'AUTO');
  for (const option of control.options) option.disabled = option.value !== 'AUTO' && !safe;
  $('layout-region-hint').textContent = safe ? 'Applies to this state’s regions. Saved with this diagram.'
    : 'Regions follow the chart direction because transitions cross region boundaries. Saved with this diagram.';
}
function changeRegionArrangement(value) {
  if (run.starting || !guard()) return;
  const node = entryFor(selEl);
  if (!node || node.kind !== 'parallel' || !['DOWN', 'RIGHT', 'AUTO'].includes(value)) return;
  if (value !== 'AUTO' && !SXMLDiagram.canArrangeRegions(model, node)) return;
  const layout = Object.assign({}, model.layout || {});
  const hints = Object.assign({}, layout[node.key] || {});
  if (value !== 'DOWN') hints['@regions'] = value;
  else delete hints['@regions'];
  if (Object.keys(hints).length) layout[node.key] = hints;
  else delete layout[node.key];
  SXML.setLayout(model.doc, layout);
  diagram.userMoved = false;
  commit();
  diagram.pending.then(showLayoutStatus);
}
$('layout-region-arrangement').onchange = event => changeRegionArrangement(event.target.value);

let layoutPopoverPosition = null;
function positionLayoutPopover() {
  const popover = $('layout-popover');
  if (!popover.matches(':popover-open')) return;
  const button = $('layout-toggle').getBoundingClientRect();
  const panel = popover.getBoundingClientRect();
  const desired = layoutPopoverPosition || { x: button.left, y: button.bottom + 6 };
  const x = Math.max(12, Math.min(desired.x, window.innerWidth - panel.width - 12));
  const y = Math.max(12, Math.min(desired.y, window.innerHeight - panel.height - 12));
  popover.style.left = x + 'px';
  popover.style.top = y + 'px';
  if (layoutPopoverPosition) layoutPopoverPosition = { x, y };
}
function enableLayoutDragging() {
  const heading = $('layout-title'), popover = $('layout-popover');
  let drag = null;
  heading.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    const panel = popover.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: panel.left, top: panel.top };
    heading.setPointerCapture(event.pointerId);
    heading.classList.add('dragging');
    event.preventDefault();
  });
  heading.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    layoutPopoverPosition = { x: drag.left + event.clientX - drag.x, y: drag.top + event.clientY - drag.y };
    positionLayoutPopover();
  });
  const end = event => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
    heading.classList.remove('dragging');
    if (heading.hasPointerCapture(event.pointerId)) heading.releasePointerCapture(event.pointerId);
  };
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) heading.addEventListener(name, end);
  heading.addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!directions[event.key]) return;
    event.preventDefault();
    const panel = popover.getBoundingClientRect(), step = event.shiftKey ? 40 : 10;
    layoutPopoverPosition = { x: panel.left + directions[event.key][0] * step, y: panel.top + directions[event.key][1] * step };
    positionLayoutPopover();
  });
}
enableLayoutDragging();
$('layout-popover').addEventListener('toggle', event => {
  if (event.newState === 'open') {
    syncSpacingControls();
    syncRegionArrangement();
    syncAppearanceControls();
    showLayoutStatus();
    requestAnimationFrame(positionLayoutPopover);
  }
});
window.addEventListener('resize', positionLayoutPopover);

const APPEARANCE_STORAGE = 'trinity-sxml-studio.appearance.v1';
const APPEARANCE_RANGES = ['lineWidth', 'arrowSize', 'borderWidth', 'labelSize'];
function restoreAppearance() {
  try {
    const saved = JSON.parse(localStorage.getItem(APPEARANCE_STORAGE));
    const migrate = saved && !saved.headerColorDefaultVersion &&
      typeof saved.headerColor === 'string' && saved.headerColor.toLowerCase() === '#e5e7eb';
    if (migrate) saved.headerColor = '#f5f5f5';
    diagram.applyAppearance(saved);
    if (migrate) {
      try { localStorage.setItem(APPEARANCE_STORAGE, JSON.stringify(Object.assign({}, saved, { headerColorDefaultVersion: 2 }))); }
      catch (e) { console.warn('Could not save migrated appearance:', e); }
    }
  } catch (e) { console.warn('Could not restore diagram appearance:', e); }
}
diagram.appearanceTheme = SXMLUI.theme;
restoreAppearance();
function syncAppearanceControls() {
  const a = diagram.appearance;
  for (const key of APPEARANCE_RANGES) {
    $('appearance-' + key).value = a[key];
    $('appearance-' + key + '-value').textContent = a[key] + ' px';
  }
  const dark = SXMLUI.theme === 'dark';
  $('appearance-headerColor').value = a[dark ? 'darkHeaderColor' : 'headerColor'];
  $('appearance-activeHeaderColor').value = a[dark ? 'darkActiveHeaderColor' : 'activeHeaderColor'];
}
function saveAppearance() {
  try { localStorage.setItem(APPEARANCE_STORAGE, JSON.stringify(Object.assign({}, diagram.appearance, { headerColorDefaultVersion: 2 }))); }
  catch (e) { console.warn('Could not save diagram appearance:', e); }
}
let appearanceTimer = null, appearanceGeneration = 0;
function changeAppearance(settings) {
  const old = diagram.appearance;
  diagram.applyAppearance(settings);
  syncAppearanceControls(); saveAppearance();
  if (old.labelSize !== diagram.appearance.labelSize || old.lineWidth !== diagram.appearance.lineWidth) {
    clearTimeout(appearanceTimer);
    const generation = ++appearanceGeneration;
    appearanceTimer = setTimeout(async () => {
      appearanceTimer = null;
      if (!model || $('chart').classList.contains('stale')) return;
      $('appearance-status').textContent = 'Updating diagram…';
      try {
        await diagram.setModel(model, { preserveViewport: true });
        if (generation === appearanceGeneration) {
          $('appearance-status').textContent = 'Updated. Use Fit if needed.';
          showLayoutStatus();
        }
      } catch (e) {
        if (generation === appearanceGeneration) {
          const previous = diagram.geo && diagram.geo.appearance;
          if (previous) {
            diagram.applyAppearance(Object.assign({}, diagram.appearance, { lineWidth: previous.lineWidth, labelSize: previous.labelSize }));
            syncAppearanceControls(); saveAppearance();
          }
          $('appearance-status').textContent = 'Could not update layout; previous text size and line thickness restored.';
        }
        console.warn('Appearance layout failed:', e);
      }
      requestAnimationFrame(positionLayoutPopover);
    }, 120);
  } else if (!appearanceTimer) $('appearance-status').textContent = '';
}
for (const key of APPEARANCE_RANGES) $('appearance-' + key).oninput = e => changeAppearance(Object.assign({}, diagram.appearance, { [key]: Number(e.target.value) }));
for (const key of ['headerColor', 'activeHeaderColor']) $('appearance-' + key).oninput = e => {
  const property = SXMLUI.theme === 'dark' ? (key === 'headerColor' ? 'darkHeaderColor' : 'darkActiveHeaderColor') : key;
  changeAppearance(Object.assign({}, diagram.appearance, { [property]: e.target.value }));
};
$('appearance-reset').onclick = () => {
  const keep = SXMLUI.theme === 'dark' ? ['headerColor', 'activeHeaderColor'] : ['darkHeaderColor', 'darkActiveHeaderColor'];
  changeAppearance(Object.assign({}, SXMLDiagram.APPEARANCE_DEFAULTS, Object.fromEntries(keep.map(key => [key, diagram.appearance[key]]))));
};
syncAppearanceControls();

const SPLIT_STORAGE = 'trinity-sxml-studio.split.v1';
const SPLIT_DEFAULTS = Object.freeze({ horizontal: 36, vertical: 38 });
const splitSizes = {...SPLIT_DEFAULTS};
try {
  const saved = JSON.parse(localStorage.getItem(SPLIT_STORAGE));
  for (const orientation of ['horizontal', 'vertical']) {
    const value = saved && saved[orientation];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 100) splitSizes[orientation] = value;
  }
} catch (e) { console.warn('Could not restore split sizes:', e); }
document.documentElement.style.setProperty('--source-height', splitSizes.horizontal + '%');
document.documentElement.style.setProperty('--source-width', splitSizes.vertical + '%');

/* The split between diagram and source has its own orientation, chosen
   with the toolbar button beside the view switch and remembered here;
   it no longer follows the diagram's layout direction. */
const SPLIT_ORIENTATION_STORAGE = 'trinity-sxml-studio.split-orientation.v1';
let splitBeside = true;
try { splitBeside = localStorage.getItem(SPLIT_ORIENTATION_STORAGE) !== 'below'; } catch (e) { /* default: source beside diagram */ }
const splitVertical = () => splitBeside;

function saveSplitSize(vertical, percent) {
  if (!Number.isFinite(percent) || percent <= 0 || percent >= 100) return;
  splitSizes[vertical ? 'vertical' : 'horizontal'] = percent;
  document.documentElement.style.setProperty(vertical ? '--source-width' : '--source-height', percent + '%');
  try { localStorage.setItem(SPLIT_STORAGE, JSON.stringify(splitSizes)); }
  catch (e) { console.warn('Could not save split sizes:', e); }
}

const PANEL_STORAGE = 'trinity-sxml-studio.panels.v1';
const panelWidths = {};
try {
  const saved = JSON.parse(localStorage.getItem(PANEL_STORAGE));
  for (const [name, min, max] of [['right', 224, 640]]) {
    // Reduce previously remembered widths once, along with the new defaults.
    const value = typeof saved?.[name] === 'number' ? saved[name] * (saved.widthVersion === 2 ? 1 : .8) : null;
    if (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max) panelWidths[name] = value;
  }
  if (panelWidths.right != null && saved.widthVersion !== 2 && !TOUR_DEMO)
    localStorage.setItem(PANEL_STORAGE, JSON.stringify({...panelWidths, widthVersion:2}));
} catch (e) { console.warn('Could not restore panel widths:', e); }

function applyPanelWidths() {
  const root = document.documentElement;
  root.style.removeProperty('--right');
  const styles = getComputedStyle(root);
  let right = panelWidths.right ?? parseFloat(styles.getPropertyValue('--right'));
  // Fit a smaller window without overwriting the user's preferred widths.
  const available = root.clientWidth - 280;
  right = Math.max(224, Math.min(right, available));
  if (panelWidths.right != null || right !== parseFloat(styles.getPropertyValue('--right'))) root.style.setProperty('--right', right + 'px');
  $('right-divider').setAttribute('aria-valuenow', right);
}
function savePanelWidth(value) {
  panelWidths.right = value;
  try { localStorage.setItem(PANEL_STORAGE, JSON.stringify({...panelWidths, widthVersion:2})); }
  catch (e) { console.warn('Could not save panel widths:', e); }
}
applyPanelWidths();
window.addEventListener('resize', () => { applyPanelWidths(); editor.refresh(); });

/* ---------- model lifecycle ---------- */

function entryFor(el) {
  if (!model || !el) return null;
  for (const n of model.nodes) if (n.el === el) return n;
  for (const it of model.items.values()) if (it.el === el) return it;
  return null;
}
function entryByKey(key) { return model ? (model.byKey.get(key) || model.items.get(key) || null) : null; }
function ownerNode(entry) { return entry && entry.owner ? entry.owner : entry; }

/* Parse the editor text and rebuild everything. */
function reparse(opts) {
  const text = editor.getValue();
  const { doc, error } = SXML.parse(text);
  if (errLine != null) { editor.removeLineClass(errLine, 'background', 'err-line'); errLine = null; }
  if (error) {
    $('chart').classList.add('stale');
    showProblems([{ severity: 'error', message: 'Not well-formed XML: ' + error.message, line: error.line }]);
    if (error.line) { errLine = editor.getLineHandle(error.line - 1); if (errLine) editor.addLineClass(errLine, 'background', 'err-line'); }
    status('XML error · the diagram shows the last valid source');
    updateChrome();
    return;
  }
  adopt(doc, text, opts);
}

/* Install a DOM as the current document. */
function adopt(doc, text, opts) {
  let sourceSnapshot = SXML.snapshot(text, doc);
  if (SXML.discardManualPositions(doc)) {
    text = SXML.serialize(doc, { snapshot: sourceSnapshot });
    sourceSnapshot = SXML.snapshot(text, doc);
    silent = true;
    const scroll = editor.getScrollInfo();
    editor.setValue(text);
    editor.scrollTo(scroll.left, scroll.top);
    silent = false;
  }
  const wasRunning = run.pid && SXML.machineSource(run.source) !== SXML.machineSource(text);
  if (run.pid && !wasRunning) run.source = text;
  model = SXML.build(doc);
  located = SXML.locate(text, doc);
  locatedText = text;
  snap = sourceSnapshot;
  $('chart').classList.remove('stale');
  let entry = entryFor(selEl) || entryByKey(selKey) || model.root;
  selEl = entry.el; selKey = entry.key;
  focusItem = entry.owner && entry.kind !== 'go' ? entry.key : null;
  diagram.direction = model.layout && model.layout['@direction'] === 'DOWN' ? 'DOWN' : 'RIGHT';
  syncSplitOrientation();
  const directionButton = $('direction');
  directionButton.dataset.icon = diagram.direction === 'RIGHT' ? 'flow-down' : 'flow-right';
  directionButton.title = diagram.direction === 'RIGHT' ? 'Arrange the diagram vertically' : 'Arrange the diagram horizontally';
  directionButton.setAttribute('aria-label', directionButton.title);
  directionButton.dataset.originalAria = directionButton.title;
  if (window.SXMLChrome) SXMLChrome.decorate(directionButton.parentNode);
  showProblems(model.problems);
  diagram.setModel(model, opts).then(() => { diagram.select(selKey); });
  if (programs[current].parent) writeBack(programs[current], text);
  renderInspector();
  window.studioTools?.adopt();
  markSelection(false);
  updateChrome();
  if (wasRunning) stopRun('Source changed · run the chart again to apply');
  else if (!run.pid) status(model.problems.some(p => p.severity === 'error') ? 'Problems found · see the list below the source editor' : 'Ready · ' + programs[current].name);
  saveRecovery();
}

/* Write the (edited) DOM back to the editor and refresh the views. */
function commit(historyOrigin) {
  const spaceSlash = (editor.getValue().match(/" \/>/g) || []).length > (editor.getValue().match(/"\/>/g) || []).length;
  const text = SXML.serialize(model.doc, { spaceSlash, snapshot: snap });
  silent = true;
  const scroll = editor.getScrollInfo();
  if (historyOrigin) editor.replaceRange(text, { line: 0, ch: 0 }, editor.posFromIndex(editor.getValue().length), historyOrigin);
  else editor.setValue(text);
  editor.scrollTo(scroll.left, scroll.top);
  silent = false;
  adopt(model.doc, text);
}

function showProblems(list) {
  const box = $('problems');
  box.replaceChildren();
  box.hidden = !list.length;
  for (const p of list) {
    const b = document.createElement('button');
    b.className = p.severity; b.textContent = p.message;
    b.onclick = () => {
      if (p.key) select(p.key, { reveal: true, scroll: true });
      else if (p.line) { editor.setCursor(p.line - 1, 0); editor.focus(); }
    };
    box.append(b);
  }
  requestAnimationFrame(() => { editor.refresh(); if (diagram.fit && !diagram.userMoved) diagram.fit(); });
}

function updateChrome() {
  $('source-format').disabled = !!run.pid || run.starting;
  const p = programs[current];
  updateFileSelection();
  $('dirty').textContent = p.source != null && editor.getValue() !== p.source ? '*' : '';
  if (model) {
    const states = model.nodes.filter(n => n.kind !== 'statechart').length;
    $('stats').textContent = 'SXML 0.2 · ' + states + ' state' + (states === 1 ? '' : 's') + ' · ' + model.transitions.length + ' transition' + (model.transitions.length === 1 ? '' : 's');
  }
  syncHistoryControls();
  $('direction').disabled = !!run.pid || run.starting;
  $('layout-toggle').disabled = !!run.pid || run.starting;
  if ((run.pid || run.starting) && $('layout-popover').matches(':popover-open')) $('layout-popover').hidePopover();
  /* All diagrams use automatic layout; spacing is always available while editing. */
  for (const id of ['spacing-h-toggle', 'spacing-v-toggle']) {
    $(id).disabled = !!run.pid || run.starting;
    $(id).title = (id === 'spacing-h-toggle' ? 'Horizontal' : 'Vertical') + ' spacing';
  }
  for (const id of ['spacing-horizontal', 'spacing-vertical', 'spacing-reset-horizontal', 'spacing-reset-vertical', 'layout-compaction', 'layout-labels', 'layout-order', 'layout-loops', 'layout-alignment', 'layout-effort', 'layout-padding', 'layout-sides', 'layout-reset']) $(id).disabled = !!run.pid || run.starting;
  $('layout-run-hint').hidden = !(run.pid || run.starting);
  syncRegionArrangement();
  diagram.readOnly = !!run.pid;
}

editor.on('change', () => {
  if (silent) return;
  clearSelectionMarker();
  clearTimeout(parseTimer);
  parseTimer = setTimeout(() => reparse(), 280);
  updateChrome();
  saveRecovery();
});

/* ---------- selection ---------- */

function select(key, opts) {
  const entry = entryByKey(key) || model.root;
  selEl = entry.el; selKey = entry.key;
  focusItem = entry.owner && entry.kind !== 'go' ? entry.key : null;
  diagram.select(selKey);
  if (!opts?.preserveCollapsed) window.studioTools?.selection(entry);
  if (opts && opts.reveal) diagram.reveal(ownerNode(entry).key);
  renderInspector();
  markSelection(!opts || opts.scroll !== false);
  updateChrome();
}

function clearSelectionMarker() {
  editor.operation(() => {
    for (const line of selectionLines) editor.removeLineClass(line, 'gutter', 'source-selection-gutter');
    selectionLines = [];
  });
}

function markSelection(scroll) {
  clearSelectionMarker();
  const r = located && located.map.get(selEl);
  if (!r || selEl === model.doc.documentElement) return;
  const from = editor.posFromIndex(r.start), to = editor.posFromIndex(r.end);
  const lastLine = to.line > from.line && to.ch === 0 ? to.line - 1 : to.line;
  editor.operation(() => {
    for (let line = from.line; line <= lastLine; line++) {
      selectionLines.push(editor.addLineClass(line, 'gutter', 'source-selection-gutter'));
    }
  });
  if (scroll && !editor.hasFocus()) {
    const view = editor.getScrollInfo();
    if (!view.clientHeight) return; // The source pane may be hidden.
    const top = editor.charCoords(from, 'local').top;
    const bottom = editor.charCoords({ line: lastLine, ch: 0 }, 'local').bottom;
    // Keep the view still whenever any part of the selected element is visible.
    if (bottom <= view.top || top >= view.top + view.clientHeight) {
      editor.scrollTo(null, Math.max(0, top - Math.min(60, view.clientHeight / 4)));
    }
  }
}

/* Cursor in the source selects the enclosing element in the diagram. */
editor.on('cursorActivity', () => {
  if (silent || !editor.hasFocus() || !located || !located.ranges.length || locatedText !== editor.getValue()) return;
  const at = editor.indexFromPos(editor.getCursor());
  let best = -1;
  located.ranges.forEach((r, i) => { if (r.start <= at && at <= r.end) best = i; });
  if (best < 0) return;
  let el = located.els[best], entry = null;
  while (el && el.nodeType === 1 && !(entry = entryFor(el))) el = el.parentNode;
  if (entry && entry.key !== selKey) {
    selEl = entry.el; selKey = entry.key;
    focusItem = entry.owner && entry.kind !== 'go' ? entry.key : null;
    diagram.select(selKey); window.studioTools?.selection(entry); diagram.reveal(ownerNode(entry).key);
    renderInspector(); markSelection(false); updateChrome();
  }
});

function onDiagramClick(key) {
  if (diagram.tool === 'connect' && diagram.connectSource) {
    const source = diagram.connectSource, target = model.byKey.get(key);
    if (!target || !['state', 'parallel', 'final', 'history'].includes(target.kind)) {
      status('Choose a target state · Escape cancels');
      return;
    }
    setTool(null);
    connect(source, key, { inPlace: true });
    return;
  }
  const entry = entryByKey(key);
  if (entry?.kind === 'datamodel') {
    select(model.root.key, { reveal: false });
    showSide('inspector');
    const field = $('inspector').querySelector('[aria-label="Datamodel Prolog source"]');
    const section = field?.closest('details');
    if (section) section.open = true;
    field?.scrollIntoView({ block: 'nearest' });
    if (matchMedia('(max-width:860px)').matches) {
      document.body.dataset.drawer = 'inspector';
      $('toggle-inspector')?.setAttribute('aria-pressed', 'true');
    }
    return;
  }
  if (run.pid && entry && entry.kind === 'go' && entry.on != null) { sendTransition(entry); return; }
  select(key, { reveal: false });
  if (!run.pid && $('settings').hidden) showSide('inspector');
}

function openInInspector(key) {
  if (model.nested.has(key)) { openNested(key); return; }
  select(key, { reveal: false });
  showSide('inspector');
  const f = $('inspector').querySelector('.card.focus textarea, .card.focus input, input[data-f="id"], input[data-f="on"]');
  if (f) f.focus();
}

/* ---------- on-canvas editing ---------- */

/* Double-click: rename a state from its name, edit a transition's trigger and
   guard from its label, or add a state to empty canvas or a compound body. */
function diagramDouble(key, info) {
  if (!model) return;
  if (model.nested.has(key)) { openNested(key); return; }
  if (run.pid) { if (key !== '#root') openInInspector(key); return; }
  const entry = entryByKey(key) || model.root;
  if (entry === model.root) { quickAdd(model.root, info.point); return; }
  if (entry.kind === 'go') {
    if (entry.source.kind === 'history') openInInspector(key);
    else editTransitionInPlace(entry, info.anchor);
    return;
  }
  if (!model.byKey.has(key)) { openInInspector(key); return; }
  const intent = SXMLDiagram.doubleClickIntent(entry, diagram.geo && diagram.geo.boxes.get(key), info.point, info.onName, diagram.collapsed.has(key));
  if (intent === 'rename') renameInPlace(entry);
  else if (intent === 'add') quickAdd(entry, info.point);
  else openInInspector(key);
}

/* An in-place edit applies only if its element still belongs to the current model. */
const live = el => !!(model && el && model.doc.documentElement.contains(el));

function renameInPlace(n, historyOrigin) {
  if (!guard()) return;
  select(n.key, { reveal: false });
  const nameEl = diagram.nodeEls.get(n.key)?.querySelector('.name');
  const where = n.kind === 'final' && nameEl ? nameEl : diagram.boxRect(n.key, true);
  diagram.editInPlace(where, n.id || '', {
    label: 'State id', placeholder: 'state id', widthScale: 0.5,
    onCommit(value) {
      const v = value.trim();
      if (!v || v === n.id || !live(n.el)) return;
      if (/\s/.test(v)) { status('A state id cannot contain spaces'); return; }
      if (model.doc.querySelector('[id="' + CSS.escape(v) + '"]')) { status('Another element already has the id “' + v + '”'); return; }
      if (!guard()) return;
      SXML.renameState(model.doc, n.el, v);
      selEl = n.el; commit(historyOrigin);
      status('Renamed ' + n.id + ' → ' + v + ' · references updated');
    }
  });
}

function editTransitionInPlace(t, anchor, historyOrigin) {
  if (!guard()) return;
  select(t.key, { reveal: false });
  const label = (diagram.edgeEls.get(t.key) || []).find(g => g.classList.contains('tlabel'));
  const where = label || (anchor && anchor.getBoundingClientRect ? anchor : diagram.boxRect(t.source.key, true));
  diagram.editInPlace(where, SXMLDiagram.editableTrigger(t), {
    label: 'Transition trigger and guard', placeholder: 'event [guard]', minWidth: 110,
    onCommit(value) {
      if (!live(t.el)) return;
      const next = SXMLDiagram.parseTrigger(value), el = t.el;
      const same = (a, b) => (a == null ? '' : String(a).replace(/\s+/g, ' ').trim()) === (b == null ? '' : b);
      if (same(t.on, next.on) && same(t.after, next.after) && same(t.cond, next.cond)) return;
      if (!guard()) return;
      if (!same(t.on, next.on)) SXML.setAttr(el, 'on', next.on);
      if (!same(t.after, next.after)) SXML.setAttr(el, 'after', next.after);
      if (!same(t.cond, next.cond)) SXML.setAttr(el, 'if', next.cond);
      selEl = el; commit(historyOrigin);
      status('Transition updated · the action is edited in the Inspector');
    }
  });
}

/* Floating toolbar of the selected state. */
function stateActions(key) {
  const n = model && model.byKey.get(key);
  if (!n || n.kind === 'statechart' || run.pid) return [];
  const list = [];
  if (n.kind === 'state' || n.kind === 'parallel') {
    list.push({ id: 'child', icon: 'plus', label: 'Add a child state' });
    list.push({ id: 'transition', icon: 'transition', label: 'New transition to a new state' });
    list.push({ id: 'connect', icon: 'connect', label: 'Connect to existing state', pressed: diagram.tool === 'connect' && diagram.connectSource === key });
  }
  list.push({ id: 'delete', icon: 'trash', label: 'Delete ' + n.kind });
  return list;
}

function stateAction(key, action) {
  const n = model.byKey.get(key);
  if (!n) return;
  if (action === 'child') quickAdd(n);
  else if (action === 'transition') extendFrom(key);
  else if (action === 'connect') {
    if (!guard()) return;
    setTool('connect', key);
    diagram.svg.focus({ preventScroll: true });
  }
  else if (action === 'delete') { select(key, { reveal: false }); removeSelected(); }
}

function uniqueEvent(doc) {
  const used = new Set(Array.from(doc.getElementsByTagName('go')).map(g => g.getAttribute('on')));
  let i = 0;
  while (used.has('e' + i)) i++;
  return 'e' + i;
}

/* The new-transition action creates a sibling state and transition. Automatic layout
   chooses its position; the placeholder event is edited on the canvas. */
async function extendFrom(key) {
  if (!guard()) return;
  const s = model.byKey.get(key);
  if (!s || s.kind === 'final' || s.kind === 'history' || !s.parent) return;
  const parent = s.parent;
  if (parent.kind === 'parallel') { status('Each child of a parallel state is a region · add the new state inside a region instead'); return; }
  const el = SXML.addState(model.doc, parent.el, 'state');
  const id = el.getAttribute('id');
  const go = SXML.addTransition(model.doc, s.el, id);
  go.setAttribute('on', uniqueEvent(model.doc));
  const historyOrigin = '*new-state-transition-' + (++nextConnectionEdit);
  selEl = go; commit(historyOrigin);
  await diagram.pending;
  const t = entryFor(go);
  if (t) editTransitionInPlace(t, null, historyOrigin);
  status('New state ' + id + ' added · name the event, then double-click ' + id + ' to rename it');
}

/* Add a state inside `parent` and name it straight away on the canvas. */
async function quickAdd(parent, point) {
  if (!guard()) return;
  const el = SXML.addState(model.doc, parent.el, 'state');
  const historyOrigin = '*child-state-' + (++nextConnectionEdit);
  selEl = el; commit(historyOrigin);
  await diagram.pending;
  const n = entryFor(el);
  if (n && diagram.nodeEls.get(n.key)) { diagram.reveal(n.key); renameInPlace(n, historyOrigin); }
}

/* ---------- editing ---------- */

function guard() {
  if (run.pid) { status('Halt the running chart before editing'); return false; }
  if (!model || $('chart').classList.contains('stale')) { status('Fix the XML error in the source first'); return false; }
  return true;
}

async function connect(sourceKey, targetKey, opts) {
  if (!guard()) return;
  const s = model.byKey.get(sourceKey), t = model.byKey.get(targetKey);
  if (!s || !t || !t.id) return;
  if (s.kind === 'final') { status('A final state cannot have transitions'); return; }
  if (s.kind === 'history' && s.transitions.length) { s.transitions[0].el.setAttribute('to', t.id); selEl = s.transitions[0].el; commit(); return; }
  const go = SXML.addTransition(model.doc, s.el, t.id);
  selEl = go;
  if (opts && opts.inPlace) {
    // CodeMirror's * origin groups creation and naming even after a long pause.
    // Each connection gets its own origin; intervening edits break the group.
    const historyOrigin = '*connect-' + (++nextConnectionEdit);
    go.setAttribute('on', uniqueEvent(model.doc));
    commit(historyOrigin);
    await diagram.pending;
    const entry = entryFor(go);
    if (entry) editTransitionInPlace(entry, null, historyOrigin);
    status('Transition ' + s.id + ' → ' + t.id + ' added · name its event');
    return;
  }
  commit();
  showSide('inspector');
  const f = $('inspector').querySelector('input[data-f="on"]');
  if (f) f.focus();
  status('Transition ' + s.id + ' → ' + t.id + ' added · give it an event, guard or delay');
}

function removeSelected() {
  if (!guard()) return;
  const entry = entryFor(selEl);
  if (!entry || entry === model.root) return;
  const parent = ownerNode(entry) === entry ? entry.parent : entry.owner;
  SXML.removeElement(model.doc, entry.el);
  selEl = parent ? parent.el : model.doc.documentElement;
  commit();
}

/* Undo/redo change source edits, never the running interpreter. */
function syncHistoryControls() {
  const locked = !!run.pid || run.starting, history = editor.historySize();
  for (const command of ['undo', 'redo']) {
    $(command).disabled = locked || !history[command];
    $(command).title = locked ? 'Stop the chart to ' + command + ' edits'
      : (command === 'undo' ? 'Undo edit (Ctrl or Command + Z)' : 'Redo edit (Ctrl or Command + Shift + Z)');
  }
}
function changeHistory(command) {
  if (run.pid || run.starting || !['undo', 'redo'].includes(command)) return;
  if (!editor.historySize()[command]) return;
  editor[command]();
  updateChrome();
}

function diagramKey(ev) {
  const mod = ev.ctrlKey || ev.metaKey;
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && !mod) { ev.preventDefault(); removeSelected(); }
  else if (ev.key === 'Escape') { setTool(null); select('#root'); }
  else if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); changeHistory(ev.shiftKey ? 'redo' : 'undo'); }
  else if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); changeHistory('redo'); }
  else if (ev.key === 't' && !mod) setTool(diagram.tool === 'connect' ? null : 'connect');
  else if (ev.key === '0' && !mod) diagram.fit();
}

function setTool(tool, sourceKey) {
  diagram.tool = tool;
  diagram.connectSource = tool === 'connect' ? sourceKey || null : null;
  $('chart').classList.toggle('connect', tool === 'connect');
  diagram._renderStateBar();
  if (tool === 'connect') status(sourceKey ? 'Click the target state · Escape cancels' : 'Transition tool · drag from the source state to the target state');
}

/* ---------- nested charts as documents ---------- */

const chartSpawns = doc => Array.from(doc.querySelectorAll('spawn')).filter(e => e.getAttribute('type') === 'statechart');

/* Open the inline chart of a <spawn type="statechart"> as a document of its own. */
function openNested(spawnKey) {
  const s = model.items.get(spawnKey);
  if (!s || s.kind !== 'spawn') return;
  if (run.pid) { status('Halt the running chart before opening the nested one'); return; }
  const parent = programs[current], index = chartSpawns(model.doc).indexOf(s.el), nm = model.nested.get(spawnKey);
  let i = programs.findIndex(p => p.parent === parent && p.spawnIndex === index);
  const source = s.body + '\n';
  if (i < 0) { programs.push({ name: '↳ ' + (nm ? nm.title : 'nested chart') + '.xml', source, parent, spawnIndex: index }); i = programs.length - 1; }
  else { programs[i].source = source; programs[i].draft = null; }
  selectFile(i);
}

/* Store an edited nested chart back into its parent's CDATA section. */
function writeBack(p, text) {
  const P = p.parent, ptext = P.draft != null ? P.draft : P.source;
  if (ptext == null) return;
  const r = SXML.parse(ptext);
  const el = r.doc ? chartSpawns(r.doc)[p.spawnIndex] : null;
  if (!el) { status('The parent no longer has this nested chart · changes stay in this document only'); return; }
  if (SXML.dedent(el.textContent) === SXML.dedent(text)) return;
  const sn = SXML.snapshot(ptext, r.doc), o = sn && sn.map.get(el);
  SXML.setNested(r.doc, el, text, o ? o.indent : '        ');
  P.draft = SXML.serialize(r.doc, { spaceSlash: (ptext.match(/" \/>/g) || []).length > (ptext.match(/"\/>/g) || []).length, snapshot: sn });
}

/* ---------- inspector ---------- */

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e[k] = v;
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null) e.append(kid);
  return e;
}

/* Render backtick code spans as text nodes, so XML in descriptions stays literal. */
function descriptionText(text) {
  const parts = [];
  const ticks = /`+/g;
  let start = 0, opening;
  while ((opening = ticks.exec(text))) {
    let closing;
    while ((closing = ticks.exec(text)) && closing[0] !== opening[0]) {}
    if (!closing) { ticks.lastIndex = opening.index + opening[0].length; continue; }
    parts.push(text.slice(start, opening.index),
      h('code', {}, text.slice(opening.index + opening[0].length, closing.index)));
    start = ticks.lastIndex;
  }
  parts.push(text.slice(start));
  return parts;
}

/* Apply an edit, then refresh; keeps keyboard focus on the same field. */
function edit(fn) {
  if (!guard()) { renderInspector(); return; }
  setTimeout(() => {
    const a = document.activeElement, f = a && a.dataset ? a.dataset.f : null;
    fn();
    commit();
    if (f) { const again = $('inspector').querySelector('[data-f="' + CSS.escape(f) + '"]'); if (again) again.focus(); }
  }, 0);
}

function input(f, value, onchange, extra) {
  return h('input', Object.assign({ 'data-f': f, value: value == null ? '' : value, spellcheck: 'false', autocomplete: 'off', onchange: ev => onchange(ev.target.value.trim()) }, extra || {}));
}
function area(f, value, onchange, rows) {
  const lines = String(value || '').split('\n').length;
  return h('textarea', { class: 'prolog-code', 'data-f': f, value: value || '', rows: Math.max(rows || 1, lines), spellcheck: 'false',
    oninput: ev => { ev.target.rows = Math.max(rows || 1, ev.target.value.split('\n').length); },
    onchange: ev => onchange(ev.target.value) });
}
function selectBox(f, options, value, onchange) {
  const s = h('select', { 'data-f': f, onchange: ev => onchange(ev.target.value) }, options.map(o => h('option', { value: o[0] }, o[1])));
  s.value = value;
  return s;
}
const field = (label, control, block) => h('div', { class: 'field' + (block ? ' block' : '') }, h('label', {}, label), control);

function initialStateField(n) {
  if (!['state', 'parallel'].includes(n.kind) || !n.parent) return null;
  const eligible = ['statechart', 'state'].includes(n.parent.kind);
  return h('div', { class: 'state-initial-option' }, h('label', { for: 'state-initial' }, 'Initial in parent'),
    h('input', { id: 'state-initial', type: 'radio', name: 'initial-state', 'data-f': 'is-initial', value: n.id,
      checked: eligible && n.parent.initial === n.id,
      disabled: !eligible || !!run.pid || run.starting,
      title: eligible ? 'Make this the initial state of its parent' : 'Parallel regions are entered together',
      onchange: ev => {
        if (!eligible || !ev.target.checked) return;
        edit(() => { SXML.setAttr(n.parent.el, 'initial', n.id); selEl = n.el; });
      }
    }));
}

function renderInspector() {
  const box = $('inspector');
  const scroll = box.scrollTop;
  box.replaceChildren();
  if (!model) return;
  const entry = entryFor(selEl) || model.root;
  box.classList.toggle('compact-transition', entry.kind === 'go');
  box.classList.toggle('compact-state', entry.kind !== 'go');
  if (entry.kind === 'go') transitionInspector(box, entry);
  else stateInspector(box, ownerNode(entry));
  box.scrollTop = scroll;
  const focus = box.querySelector('.card.focus');
  if (focus) focus.scrollIntoView({ block: 'nearest' });
  window.studioTools?.inspector(entry);
  window.SXMLChrome?.inspector(box);
}

function pathOf(n, compact = false) {
  const parts = [];
  for (let p = n; p; p = p.parent) if (!compact || p.kind !== 'statechart') parts.unshift(p);
  const out = h('div', { class: 'insp-path' });
  parts.forEach((p, i) => {
    if (i) out.append(' › ');
    out.append(h(compact ? 'button' : 'a', { type: compact ? 'button' : null, onclick: () => select(p.key, { reveal: true }) }, p.kind === 'statechart' ? 'statechart' : p.id || '(no id)'));
  });
  return out;
}

function stateActionField(box, n, list, name, title) {
  box.append(h('div', { class: 'section-title' }, title));
  // Preserve separately parsed legacy action blocks; the UI never adds a second one.
  for (const it of list.length ? list : [null]) {
    const control = area(it ? it.key : n.key + '/' + name, it ? it.body : '', value => edit(() => {
      if (value.trim()) {
        const el = it ? it.el : SXML.addItem(model.doc, n.el, name);
        SXML.setScript(model.doc, el, value);
      } else if (it) it.el.remove();
      selEl = n.el;
    }), 2);
    control.setAttribute('aria-label', name === 'onentry' ? 'Entry actions' : 'Exit actions');
    control.disabled = !!run.pid || run.starting;
    if (it && focusItem === it.key) control.classList.add('focus');
    box.append(control);
  }
}

function datamodelField(box, n) {
  box.append(h('div', { class: 'section-title' }, 'DATAMODEL · PROLOG SOURCE'));
  const control = area(n.key + '/datamodel', n.datamodels.map(it => it.body).join('\n\n'), v => edit(() => {
    if (v.trim()) {
      const el = n.datamodels.length ? n.datamodels[0].el : SXML.addItem(model.doc, n.el, 'datamodel');
      SXML.setScript(model.doc, el, v);
      n.datamodels.slice(1).forEach(it => it.el.remove());
    } else {
      n.datamodels.forEach(it => it.el.remove());
    }
    selEl = n.el;
  }), 3);
  control.setAttribute('aria-label', 'Datamodel Prolog source');
  box.append(control);
}

function summary(t) {
  const trig = SXMLDiagram.trigger(t) || 'Eventless';
  return [h('b', {}, trig), t.to.length ? ' · to ' + t.to.join(' ') : ' · stay'];
}

function stateInspector(box, n) {
  const root = n.kind === 'statechart';
  const path = pathOf(n.parent, true);
  if (path.childElementCount) box.append(path);
  const id = input('id', n.id, v => edit(() => {
    if (root) SXML.setAttr(n.el, 'id', v);
    else if (v && !/\s/.test(v)) SXML.renameState(model.doc, n.el, v);
  }), { id: 'state-id', 'aria-label': root ? 'Statechart id' : 'State id', placeholder: root ? 'statechart_actor' : 'State id' });
  box.append(h('div', { class: 'state-heading field' }, h('label', { for: 'state-id' }, 'Id'), id));
  if (!root) {
    box.append(field('Type', selectBox('kind', [['state', 'state'], ['parallel', 'parallel'], ['final', 'final'], ['history', 'history']], n.kind,
      v => edit(() => { selEl = SXML.retag(model.doc, n.el, v); }))));
    const initial = initialStateField(n);
    if (initial) box.append(initial);
  }
  if (root) box.append(field('Version', input('version', n.el.getAttribute('version'), v => edit(() => SXML.setAttr(n.el, 'version', v)))));
  const kids = n.children.filter(c => c.kind !== 'history');
  if ((root || n.kind === 'state') && (kids.length || n.initial)) {
    const opts = kids.map(c => [c.id, c.id]);
    if (!kids.some(c => c.id === n.initial)) opts.unshift([n.initial, n.initial ? n.initial + ' (missing)' : '(choose)']);
    box.append(field('Initial', selectBox('initial', opts, n.initial, v => edit(() => SXML.setAttr(n.el, 'initial', v)))));
  }
  if (n.kind === 'history') {
    box.append(field('History', selectBox('htype', [['shallow', 'shallow — immediate children'], ['deep', 'deep — full configuration']], n.htype,
      v => edit(() => SXML.setAttr(n.el, 'type', v === 'shallow' ? '' : v)))));
    const t = n.transitions[0];
    const ids = n.parent.children.filter(c => c.kind !== 'history').map(c => [c.id, c.id]);
    box.append(field('Default', selectBox('hdefault', t && !ids.some(o => o[0] === t.to[0]) ? [[t.to.join(' '), t.to.join(' ')], ...ids] : ids, t ? t.to.join(' ') : '',
      v => edit(() => { const go = t ? t.el : SXML.addTransition(model.doc, n.el, v); go.setAttribute('to', v); }))));
    box.append(h('p', { class: 'hint' }, 'A transition to “' + n.id + '” restores what was active in “' + (n.parent.id || 'the root') + '” when it was last exited. The default target is used before any history exists.'));
  }
  const allow = SXML.CHILDREN[n.kind];
  if (root && model.description) {
    box.append(h('div', { class: 'section-title' }, 'DESCRIPTION'),
      h('div', { class: 'chart-description' }, model.description.split(/\n\s*\n/).map(paragraph =>
        h('p', {}, descriptionText(paragraph.replace(/\s*\n\s*/g, ' '))))));
  }
  if (allow.includes('datamodel')) datamodelField(box, n);
  if (allow.includes('onentry')) stateActionField(box, n, n.onentry, 'onentry', 'ENTRY ACTIONS');
  if (allow.includes('state')) {
    box.append(h('div', { class: 'section-title' }, 'CHILD STATES', h('button', { class: 'panel-add', title: 'Add child state', 'aria-label': 'Add child state',disabled: !!run.pid || run.starting, onclick: () => quickAdd(n)}, '+')));
    const children = h('div', {class: 'child-state-list'});
    for (const child of n.children) children.append(h('div', {class: 'trow'},
      h('button', {class: 'tsum', title: child.kind, onclick: () => select(child.key, {reveal: true})}, child.id || '(no id)')));
    if (!n.children.length) children.append(h('p', {class: 'hint'}, 'None.'));
    box.append(children);
  }

  if (allow.includes('go') && n.kind !== 'history') {
    box.append(h('div', { class: 'section-title' }, 'Transitions · in priority order', h('button', { class: 'panel-add', title: 'Add transition', 'aria-label': 'Add transition', onclick: () => edit(() => { selEl = SXML.addTransition(model.doc, n.el, ''); }) }, '+')));
    n.transitions.forEach((t, i) => {
      box.append(h('div', { class: 'trow' },
        h('button', { class: 'tsum', title: 'Edit this transition', onclick: () => select(t.key, { reveal: false }) }, summary(t)),
        h('button', { class: 'mini', title: 'Higher priority', disabled: i === 0, onclick: () => edit(() => SXML.move(t.el, -1)) }, '↑'),
        h('button', { class: 'mini', title: 'Lower priority', disabled: i === n.transitions.length - 1, onclick: () => edit(() => SXML.move(t.el, 1)) }, '↓')));
    });
    if (!n.transitions.length) box.append(h('p', { class: 'hint' }, 'None. Use the Transition tool to connect states, or use + for a reaction that stays in this state.'));
  }

  if (allow.includes('onexit')) stateActionField(box, n, n.onexit, 'onexit', 'EXIT ACTIONS');

  if (allow.includes('defer')) {
    box.append(h('div', { class: 'section-title' }, 'DEFERRED EVENTS', h('button', { class: 'panel-add', title: 'Add deferred event', 'aria-label': 'Add deferred event', onclick: () => edit(() => { selEl = SXML.addItem(model.doc, n.el, 'defer'); }) }, '+')));
    for (const d of n.defers) {
      box.append(h('div', { class: 'card' + (focusItem === d.key ? ' focus' : '') },
        h('div', { class: 'card-top' }, h('span', {}, '<defer>'), h('button', { class: 'mini', title: 'Remove', onclick: () => edit(() => { d.el.remove(); selEl = n.el; }) }, 'Remove')),
        field('On', input(d.key + '/on', d.on, v => edit(() => SXML.setAttr(d.el, 'on', v)), { class: 'prolog-code' })),
        field('If', input(d.key + '/if', d.cond, v => edit(() => SXML.setAttr(d.el, 'if', v)), { placeholder: 'true', class: 'prolog-code' }))));
    }
  }
  if (allow.includes('spawn')) {
    box.append(h('div', { class: 'section-title' }, 'SPAWNED ACTORS', h('button', { class: 'panel-add', title: 'Add actor', 'aria-label': 'Add actor', onclick: () => edit(() => { selEl = SXML.addItem(model.doc, n.el, 'spawn'); }) }, '+')));
    for (const s of n.spawns) {
      const card = h('div', { class: 'card' + (focusItem === s.key ? ' focus' : '') },
        h('div', { class: 'card-top' }, h('span', {}, '<spawn>'), h('button', { class: 'mini', title: 'Remove', onclick: () => edit(() => { s.el.remove(); selEl = n.el; }) }, 'Remove')),
        field('Type', selectBox(s.key + '/type', SXML.SPAWN_TYPES.map(t => [t, t]), s.type, v => edit(() => {
          s.el.setAttribute('type', v);
          for (const a of ['goal', 'callback', 'state', 'children']) if (!SXML.SPAWN_REQUIRED[v].includes(a)) s.el.removeAttribute(a);
          for (const a of SXML.SPAWN_REQUIRED[v]) if (!s.el.hasAttribute(a)) s.el.setAttribute(a, a === 'children' ? '[]' : a === 'state' ? '0' : 'worker');
        }))));
      for (const a of SXML.SPAWN_REQUIRED[s.type] || []) {
        card.append(field(a[0].toUpperCase() + a.slice(1), input(s.key + '/' + a, s.el.getAttribute(a), v => edit(() => SXML.setAttr(s.el, a, v)), { class: 'prolog-code' })));
      }
      card.append(field('Options', input(s.key + '/options', s.el.getAttribute('options'), v => edit(() => SXML.setAttr(s.el, 'options', v)), { placeholder: '[monitor(true)]', class: 'prolog-code' })));
      const body = area(s.key, s.body, v => edit(() => SXML.setScript(model.doc, s.el, v)), 3);
      if (s.type === 'statechart') body.classList.remove('prolog-code');
      card.append(field(s.type === 'statechart' ? 'Nested SXML (kept in CDATA)' : 'Prolog source', body, true));
      if (s.type === 'statechart' && s.body.trim()) card.append(h('div', { class: 'insp-actions' }, h('button', { onclick: () => openNested(s.key) }, 'Open nested chart ↗')));
      box.append(card);
    }
  }

  if (!root) box.append(h('div', { class: 'insp-actions', style: 'margin-top:18px' }, h('button', { class: 'danger', onclick: removeSelected }, 'Delete ' + n.kind)));
}

const transitionInspectorState = new WeakMap();

function setTransitionTrigger(el, mode, value) {
  if (mode === 'event') {
    SXML.setAttr(el, 'on', value);
    el.removeAttribute('after');
  } else if (mode === 'after') {
    SXML.setAttr(el, 'after', value);
    el.removeAttribute('on');
  } else {
    el.removeAttribute('on');
    el.removeAttribute('after');
  }
}

function transitionInspector(box, t) {
  const n = t.source, readOnly = !!run.pid || run.starting;
  let ui = transitionInspectorState.get(t.el);
  if (!ui) {
    ui = {event: t.on || '', after: t.after || '', guard: t.cond != null, actions: !!t.body.trim()};
    transitionInspectorState.set(t.el, ui);
  }
  const path = pathOf(n.parent, true);
  if (path.childElementCount) box.append(path);
  const ids = h('datalist', {id: 'state-ids'}, model.nodes.filter(x => x.id).map(x => h('option', {value: x.id})));
  const target = input('to', t.to.join(' '), value => edit(() => SXML.setAttr(t.el, 'to', value.split(/\s+/).filter(Boolean).join(' '))),
    {id: 'transition-target', list: 'state-ids', placeholder: 'Stay in ' + (n.id || 'place'), 'aria-label': 'Transition target', disabled: readOnly});
  box.append(ids, h('div', {class: 'transition-heading'}, h('span', {class: 'transition-source'}, n.id || 'statechart'),
    h('span', {class: 'transition-arrow', 'aria-hidden': 'true'}, '→'), target));

  const mode = t.on != null ? 'event' : t.after != null ? 'after' : 'always';
  const triggerMode = selectBox('trigger-mode', [['event', 'Event'], ['after', 'After'], ['always', 'Eventless']], mode, next => edit(() => {
    const value = next === 'event' ? ui.event || uniqueEvent(model.doc) : next === 'after' ? ui.after || '1' : '';
    setTransitionTrigger(t.el, next, value);
  }));
  triggerMode.id = 'transition-trigger-mode';
  triggerMode.setAttribute('aria-label', 'Trigger type'); triggerMode.disabled = readOnly;
  const triggerControls = h('div', {class: 'transition-trigger-controls'}, triggerMode);
  if (mode !== 'always') {
    const value = input(mode === 'event' ? 'on' : 'after', mode === 'event' ? t.on : t.after, next => {
      ui[mode] = next;
      edit(() => setTransitionTrigger(t.el, mode, next));
    }, {class: mode === 'event' ? 'prolog-code' : '', placeholder: mode === 'event' ? 'Event pattern' : 'Seconds', inputmode: mode === 'after' ? 'decimal' : 'text',
      'aria-label': mode === 'event' ? 'Event pattern' : 'Delay in seconds', disabled: readOnly});
    triggerControls.append(value);
    if (mode === 'after') triggerControls.append(h('span', {class: 'transition-unit'}, 's'));
  }
  box.append(h('div', {class: 'field transition-trigger'}, h('label', {for: 'transition-trigger-mode'}, 'Trigger'), triggerControls));
  const guardVisible = ui.guard || t.cond != null;
  const guardControls = h('div', {class: 'transition-guard-controls'});
  if (guardVisible) {
    const condition = area('if', t.cond, value => edit(() => SXML.setAttr(t.el, 'if', value)), 2);
    condition.id = 'transition-guard'; condition.placeholder = 'Prolog goal';
    condition.setAttribute('aria-label', 'Guard condition'); condition.disabled = readOnly;
    guardControls.append(condition);
  }
  guardControls.append(h('button', {type: 'button', id: 'transition-guard-toggle', class: 'panel-add',
    disabled: readOnly, title: guardVisible ? 'Remove guard' : 'Add guard', 'aria-label': guardVisible ? 'Remove guard' : 'Add guard', 'aria-expanded': String(guardVisible),
    onclick: () => {
      if (guardVisible) edit(() => { ui.guard = false; SXML.setAttr(t.el, 'if', ''); });
      else { ui.guard = true; renderInspector(); $('transition-guard')?.focus(); }
    }}, guardVisible ? '−' : '+'));
  box.append(h('div', {class: 'field transition-guard-row'}, h('label', {for: guardVisible ? 'transition-guard' : 'transition-guard-toggle'}, 'Guard'), guardControls));

  const action = area('body', t.body, value => edit(() => SXML.setScript(model.doc, t.el, value)), 2);
  action.setAttribute('aria-label', 'Transition actions'); action.placeholder = 'Prolog goals'; action.disabled = readOnly;
  const actions = h('details', {class: 'transition-section', open: ui.actions,
    ontoggle: event => { ui.actions = event.target.open; }}, h('summary', {}, 'Actions'), action);
  if (n.kind !== 'history' && n.transitions.length) {
    const priority = h('section', {class: 'transition-section transition-priorities', 'aria-label': 'Transition priorities'},
      h('h3', {class: 'transition-priority-title'}, 'Priorities · ' + (t.index + 1) + ' of ' + n.transitions.length));
    n.transitions.forEach((x, i) => {
      priority.append(h('div', {class: 'trow'},
        h('button', {class: 'tsum', 'aria-current': x === t ? 'true' : null, onclick: () => select(x.key, {reveal: false})}, (i + 1) + '. ', summary(x)),
        h('button', {class: 'mini', title: 'Higher priority', 'aria-label': 'Higher priority', disabled: readOnly || i === 0, onclick: () => edit(() => SXML.move(x.el, -1))}, '↑'),
        h('button', {class: 'mini', title: 'Lower priority', 'aria-label': 'Lower priority', disabled: readOnly || i === n.transitions.length - 1, onclick: () => edit(() => SXML.move(x.el, 1))}, '↓')));
    });
    box.append(priority);
  }
  box.append(actions);
  const explanation = 'Earlier matching handlers in a state have priority; child handlers precede ancestor handlers.';
  box.append(h('div', {class: 'transition-footer'},
    h('span', {title: explanation}, n.transitions.length > 1 && n.kind !== 'history' ? 'Transition' : 'Transition · Priority ' + (t.index + 1) + ' of ' + n.transitions.length),
    h('button', {type: 'button', class: 'transition-delete', 'data-icon': 'trash', 'aria-label': 'Delete transition', disabled: readOnly, onclick: removeSelected}, 'Delete')));
}

/* ---------- live run ---------- */

const run = { nested: new Map(), node: null, pid: null, source: null, busy: false, starting: false, generation: 0, active: [], fired: new Set(), lastEvent: null, queue: [], timer: null, done: false };
let inputResolve = null;

function logRow(cls, parts) {
  const log = $('log');
  const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
  const d = document.createElement('div');
  d.className = cls;
  for (const p of [].concat(parts)) d.append(p);
  log.append(d);
  while (log.childElementCount > 1500) log.firstChild.remove();
  if (stick) log.scrollTop = log.scrollHeight;
  return d;
}
const bold = t => { const b = document.createElement('b'); b.textContent = t; return b; };

function applyLogFilters() {
  const log = $('log');
  const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
  const settings = {};
  for (const kind of ['trace', 'output']) {
    settings[kind] = $('log-' + kind).checked;
    log.classList.toggle('hide-' + kind, !settings[kind]);
  }
  try { if (!TOUR_DEMO) localStorage.setItem('trinity-sxml-studio.logFilters.v1', JSON.stringify(settings)); }
  catch (e) { /* Filtering still works when browser storage is unavailable. */ }
  if (stick) log.scrollTop = log.scrollHeight;
}

function restoreLogFilters() {
  if (TOUR_DEMO) return;
  try {
    const saved = JSON.parse(localStorage.getItem('trinity-sxml-studio.logFilters.v1'));
    for (const kind of ['trace', 'output']) {
      if (typeof saved?.[kind] === 'boolean') $('log-' + kind).checked = saved[kind];
    }
  } catch (e) { /* Keep the default filters if browser storage is unavailable or invalid. */ }
}

function runControls() {
  const triggerMode = $('transition-trigger-mode');
  if (triggerMode && triggerMode.disabled !== (!!run.pid || run.starting)) renderInspector();
  updateChrome();
  window.studioTools?.controls();
  window.SXMLChrome?.decorate(document.querySelector('.query-pane'));
  window.SXMLChrome?.syncRun({live: !!run.pid, runDisabled: run.starting || run.busy, stopDisabled: !run.node || run.starting});
}

function cancelInput() {
  if (inputResolve) { const r = inputResolve; inputResolve = null; r(null); }
  if ($('input-dialog').open) $('input-dialog').close();
}
$('input-dialog').addEventListener('close', () => {
  if (!inputResolve) return;
  const r = inputResolve; inputResolve = null;
  r($('input-dialog').returnValue === 'send' ? $('input-value').value : null);
});

function disposeNode() {
  window.studioTools?.stopped();
  run.generation++;
  cancelInput();
  if (run.node) { try { run.node.dispose(); } catch (e) { /* already gone */ } }
  run.node = null; run.pid = null; run.busy = false; run.starting = false; run.done = false;
  run.queue = []; clearTimeout(run.timer); run.timer = null;
  run.active = []; run.fired = new Set(); run.lastEvent = null; run.nested = new Map();
  run.eventRows = new Map();
  diagram.setRun(false);
}

function stopRun(message) {
  if (!run.node) return;
  disposeNode();
  logRow('note', message || 'Engine stopped.');
  status(message || 'Chart stopped');
  runControls();
}

async function ensureNode() {
  if (run.node) return run.node;
  run.starting = true; runControls(); status('Starting a fresh engine…');
  const token = ++run.generation;
  const abs = p => new URL(p, location.href).href;
  const node = SwiWasmNode.create({
    workerUrl: abs('runtime/swi_wasm_actor_worker.js?v=a225840'),
    engineUrl: abs('runtime/swipl-bundle.js'),
    prologBaseUrl: abs('runtime/wasm/'),
    statechartInspection: true,
    sharedDatabaseUrl: abs('examples/shared_db.pl'),
    onEvent(event) {
      if (token !== run.generation) return false;
      if (event.type === 'output') { enqueue({ type: 'output', text: String(event.data) }); return true; }
      if (event.type === 'statechart_trace') { enqueue({ type: 'trace', text: String(event.data), actor: event.actor }); return true; }
      if (event.type === 'shell_error' || event.type === 'error') logRow('err', 'Runtime: ' + event.error);
    },
    onInput: text => new Promise(resolve => {
      if (token !== run.generation) return resolve(null);
      $('input-prompt').textContent = text; $('input-value').value = ''; $('input-dialog').returnValue = '';
      inputResolve = resolve; $('input-dialog').showModal(); $('input-value').focus();
    })
  });
  run.node = node;
  try {
    await node.open({ source: '' });
    if (token !== run.generation) throw new Error('cancelled');
  } catch (error) {
    if (token === run.generation) { disposeNode(); logRow('err', 'Could not start the engine: ' + error); status('Could not start the engine'); runControls(); }
    throw error;
  }
  run.starting = false;
  return node;
}

const quoteAtom = text => "'" + text.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

async function runGoal(raw, options = {}) {
  raw = String(raw).trim().replace(/^\?-\s*/, '').replace(/\.\s*$/, '');
  if (!raw || run.busy || run.starting) return;
  const spawns = /<editor>/.test(raw);
  if (spawns) {
    if (!model || $('chart').classList.contains('stale')) { status('Fix the XML error before running'); return; }
    window.studioTools?.newRun();
    if (run.node) disposeNode();
    $('log').replaceChildren();
  }
  if (/\$Pid\b/.test(raw) && !run.pid) { showSide('run'); logRow('err', 'No chart is running. Press “Run chart” first.'); status('No chart is running'); return; }
  let node;
  try { node = await ensureNode(); } catch (e) { return; }
  const token = run.generation;
  let goal = raw.replace(/\$Pid\b/g, run.pid || '_');
  const source = editor.getValue();
  if (spawns) {
    const atom = quoteAtom(source), traced = /\btrace\(/.test(goal);
    goal = goal.replace(/src_text\(\s*<editor>\s*\)|<editor>/g, m => m.length > 8 ? 'src_text(' + atom + ')' + (traced ? '' : ', trace(true)') : atom);
    run.source = source;
  }
  run.busy = true; runControls();
  enqueue({ type: 'goal', text: '?- ' + (options.label ?? raw) + '.' });
  status(spawns ? 'Spawning the chart…' : 'Running query…');
  try {
    const answer = await node.query(goal, { limit: 1 });
    if (token !== run.generation) return;
    if (answer.type === 'success') {
      const row = Array.isArray(answer.data) ? answer.data[0] : null;
      const text = row && typeof row === 'object' ? Object.entries(row).map(([k, v]) => k + ' = ' + v).join(',\n') : '';
      if (!options.hideAnswer) enqueue({ type: 'answer', text: text || 'true' });
      if (spawns && row) {
        run.pid = String(row.Pid || Object.values(row).find(v => /@/.test(String(v))) || '');
        if (run.pid) { diagram.setRun(true, run.active, run.fired, run.nested); status('Chart running as ' + run.pid + ' · send it events'); }
      } else status('Query complete');
    } else if (answer.type === 'failure') { enqueue({ type: 'answer', text: 'false' }); status('Query failed'); }
    else {
      const data = typeof answer.data === 'string' ? answer.data : JSON.stringify(answer.data);
      enqueue({ type: 'error', text: tidyError(data) });
      status(spawns ? 'The chart did not start · see the log' : 'Prolog exception');
      if (spawns) diagram.setRun(false);
    }
    return answer;
  } catch (error) {
    if (token === run.generation) { logRow('err', String(error)); status('Query failed · see the log'); }
  } finally {
    if (token === run.generation) { run.busy = false; runControls(); }
  }
}

/* Startup errors arrive as character lists; make them readable. */
function tidyError(text) {
  return text.replace(/\[((?:(?:'(?:[^'\\]|\\.)*'|[^,\[\]']+),){6,}(?:'(?:[^'\\]|\\.)*'|[^,\[\]']+))\]/g, (m, body) => {
    const chars = body.match(/'(?:[^'\\]|\\.)*'|[^,]+/g) || [];
    if (!chars.every(c => c.replace(/^'|'$/g, '').replace(/\\(.)/g, '$1').length === 1)) return m;
    return '"' + chars.map(c => c.replace(/^'|'$/g, '').replace(/\\(.)/g, '$1')).join('') + '"';
  });
}

function startChart() {
  showSide('run');
  const spawn = (model && model.examples.find(g => /statechart_spawn/.test(g) && /<editor>/.test(g))) || 'statechart_spawn(Pid, [\n       src_text(<editor>)\n   ])';
  return runGoal(spawn);
}

async function haltChart() {
  if (!run.node) return;
  const generation = run.generation;
  if (run.pid && !run.busy && !run.done) {
    await runGoal('statechart_halt($Pid, Reply, 1)');
    await new Promise(r => setTimeout(r, 150));
  }
  if (generation === run.generation) stopRun('Chart halted · engine disposed');
}

function sendTransition(t) {
  const pattern = String(t.on).trim();
  const bare = pattern.replace(/'(?:[^'\\]|\\.)*'/g, '');
  if (/(^|[^\w])[A-Z_]\w*/.test(bare)) {
    showSide('run');
    const event = window.prompt('Enter a concrete event for this transition:', pattern);
    if (event && event.trim()) window.studioTools ? window.studioTools.send(event.trim()) : runGoal('$Pid ! ' + event.trim());
    return;
  }
  if (window.studioTools) window.studioTools.send(pattern); else runGoal('$Pid ! ' + pattern);
}

/* ----- live trace and output ----- */

// Event delivery is acknowledged by the worker separately from these display
// observations. Draining this queue must not delay clearing the event field.

function enqueue(item) {
  run.queue.push(item);
  if (!run.timer) run.timer = setTimeout(drain, 0);
}

function drain() {
  run.timer = null;
  if (run.busy && !run.pid) { run.timer = setTimeout(drain, 20); return; }
  while (run.queue.length) play(run.queue.shift());
  window.studioTools?.controls();
}

function splitTop(s) {
  const out = []; let depth = 0, start = 0, q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === "'") q = false; continue; }
    if (c === "'") q = true;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) { out.push(s.slice(start, i)); start = i + 1; }
  }
  out.push(s.slice(start));
  return out.map(x => x.trim()).filter(x => x !== '');
}
const unquote = a => /^'[\s\S]*'$/.test(a) ? a.slice(1, -1).replace(/''|\\(u[\da-fA-F]{4}|U[\da-fA-F]{8}|x[\da-fA-F]+\\|[0-7]{1,3}\\|[\s\S])/g, (all, escaped) => {
  if (all === "''") return "'";
  if (/^[uUx]/.test(escaped) && escaped.length > 1) return String.fromCodePoint(parseInt(escaped.slice(1).replace(/\\$/, ''), 16));
  if (/^[0-7]+\\$/.test(escaped)) return String.fromCodePoint(parseInt(escaped, 8));
  return ({n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', a: '\x07'}[escaped]) ?? escaped;
}) : a;
const listOf = t => /^\[.*\]$/.test(t) ? splitTop(t.slice(1, -1)).map(unquote) : [];
function termOf(text) {
  const m = /^([a-z]\w*)\(([\s\S]*)\)$/.exec(text);
  return m ? { name: m[1], args: splitTop(m[2]) } : { name: text, args: [] };
}

function firedTransition(sourceId, targets) {
  if (!model) return null;
  const cands = model.transitions.filter(t => t.source.id === sourceId && t.to.length === targets.length && t.to.every((x, i) => x === targets[i]));
  if (cands.length < 2) return cands[0] || null;
  const ev = run.lastEvent;
  if (ev && ev.name === 'after' && ev.args.length === 2) {
    return cands.find(t => t.after != null && +t.after === +ev.args[1]) || cands.find(t => t.after != null) || cands[0];
  }
  if (ev) {
    const same = cands.filter(t => { if (t.on == null) return false; const p = termOf(t.on.trim()); return p.name === ev.name && p.args.length === ev.args.length; });
    if (same.length) return same[0];
    const vars = cands.filter(t => t.on != null && /^[A-Z_]/.test(t.on.trim()));
    if (vars.length) return vars[0];
  }
  return cands.find(t => t.on == null && t.after == null) || cands[0];
}

/* Show one live observation and update the diagram. */
function play(item) {
  if (item.type === 'output') { logRow(/^Shell got down\(/.test(item.text) ? 'note' : 'out', item.text); return false; }
  if (item.type === 'goal' || item.type === 'answer') return false;
  if (item.type === 'error') { logRow('err', item.text); return false; }
  const t = termOf(item.text);
  const scope = window.studioTools?.scope(item);
  if (scope === false) { logRow('trace', 'Unmapped actor ' + item.actor + ' (root ' + run.pid + '): ' + item.text); return false; }
  const traceModel = scope ? model.nested.get(scope) : model;
  if (t.name === 'transition_fired') {
    const state = traceModel?.byId.get(unquote(t.args[0] || ''));
    const tr = state?.transitions[Number(t.args[1])];
    if (tr) { run.fired.add(tr.key); diagram.setRun(true, run.active, run.fired, run.nested); }
    return false;
  }
  if (t.name === 'guard_result') {
    const transition = traceModel?.byId.get(unquote(t.args[0] || ''))?.transitions[Number(t.args[1])];
    const guard = transition?.cond?.trim();
    if (transition && (!guard || guard === 'true')) return false;
    logRow('trace', 'IF: ' + (guard || '(guard unavailable)') + ' → ' + t.args[2]);
    return false;
  }
  if (t.name === 'datamodel_snapshot') {
    const ids = listOf(t.args[0] || '[]');
    const candidates = window.studioTools ? (traceModel ? [traceModel] : []) : model ? [model, ...model.nested.values()] : [];
    const chart = candidates.find(candidate => {
      const states = candidate.nodes.filter(node => !['statechart', 'history'].includes(node.kind));
      return states.length === ids.length && ids.every(id => candidate.byId.has(id));
    });
    if (!chart) return false;
    const updates = [];
    for (const item of listOf(t.args[1] || '[]')) {
      const data = termOf(item), owner = unquote(data.args[0] || '');
      if (data.name !== 'data') continue;
      const node = owner === '#root' ? chart.root : chart.byId.get(owner);
      for (const dm of node?.datamodels || []) updates.push({key: dm.key, facts: listOf(data.args[1] || '[]'), truncated: data.args[2] === 'true'});
    }
    if (!updates.length) return false;
    diagram.setDatamodelFacts(updates).catch(error => console.warn('Could not display live facts:', error));
    return true;
  }
  if (t.name === 'configuration') {
    const ids = listOf(t.args[0] || '[]');
    /* A traced nested chart reports on the same channel; tell the two apart by their state names. */
    if (scope) {
      run.nested.set(scope, ids); diagram.setRun(true, run.active, run.fired, run.nested); return true;
    }
    if (!window.studioTools && model && !ids.every(id => model.byId.has(id))) {
      for (const [k, nm] of model.nested) if (ids.every(id => nm.byId.has(id))) {
        run.nested.set(k, ids);
        logRow('trace conf', ['IN: ' + nm.title + ' ', bold('{' + ids.join(', ') + '}')]);
        diagram.setRun(true, run.active, run.fired, run.nested);
        return true;
      }
    }
    run.active = ids;
    logRow('trace conf', ['IN: ', bold('{' + run.active.join(', ') + '}')]);
    diagram.setRun(true, run.active, run.fired, run.nested);
    const only = run.active.length === 1 && model && model.byId.get(run.active[0]);
    run.done = !!(only && only.kind === 'final' && only.parent === model.root);
    if (run.done) status('The chart reached its final state “' + run.active[0] + '”');
    runControls();
    return true;
  }
  if (t.name === 'external_event' || t.name === 'internal_event') {
    const inner = item.text.slice(t.name.length + 1, -1);
    run.lastEvent = termOf(inner);
    run.fired = new Set();
    const row = logRow('trace', [t.name === 'external_event' ? 'ON: ' : 'ON: (internal) ', bold(inner)]);
    run.eventRows ||= new Map();
    run.eventRows.set(item.actor || scope || '#root', {term: inner, row});
    return false;
  }
  if (t.name === 'transition') {
    const src = unquote(t.args[0] || ''), targets = listOf(t.args[1] || '[]');
    const tr = window.studioTools ? null : firedTransition(src, targets);
    if (tr) run.fired.add(tr.key);
    logRow('trace', ['GO: ', bold(src + (targets.length ? ' → ' + targets.join(' ') : ' (stay)'))]);
    if (!targets.length) { diagram.setRun(true, run.active, run.fired, run.nested); return true; }
    return false;
  }
  if (t.name === 'microstep' || t.name === 'macrostep_complete') return false;
  if (t.name === 'execution') { logRow('trace', ['DO: ', h('code', {}, item.text.slice(10, -1))]); return false; }
  if (t.name === 'unmatched') {
    const inner = item.text.slice(10, -1), key = item.actor || scope || '#root';
    const event = run.eventRows?.get(key);
    if (event?.term === inner && event.row?.isConnected) {
      const log = $('log'), stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
      event.row.append(' = Unmatched!');
      if (stick) log.scrollTop = log.scrollHeight;
    } else logRow('trace', ['ON: ', bold(inner), ' = Unmatched!']);
    run.eventRows?.delete(key);
    return false;
  }
  logRow('trace', '  ' + item.text);
  return false;
}

/* ---------- side panel, files, chrome ---------- */

function showSide(name, remember = true) {
  if (remember) SXMLWorkspace.save({side: name});
  for (const v of ['inspector', 'run', 'settings']) {
    $(v).hidden = v !== name;
    $('tab-' + v).setAttribute('aria-selected', String(v === name));
    $('tab-' + v).tabIndex = v === name ? 0 : -1;
  }
}
$('tab-inspector').onclick = () => showSide('inspector');
$('tab-run').onclick = () => showSide('run');
$('tab-settings').onclick = () => showSide('settings');

function updateFileSelection() {
  const p = programs[current];
  $('filename').textContent = p.name.replace(/^↳ /, '') + (p.parent ? ' · in ' + p.parent.name.replace(/^↳ /, '') : '');
  $('parent-document').hidden = !p.parent;
}
/* Renaming changes the download name, without changing source or the run. */
function documentName(value) {
  const name = value.trim();
  if (!name || name === '.' || name === '..' || /[/\\:*?"<>|\x00-\x1f]/.test(name)) return null;
  return /\.[^.]+$/.test(name) ? name : name + '.xml';
}
let renamingDocument = null;
$('filename').onclick = () => {
  renamingDocument = programs[current];
  const input = $('document-name');
  input.value = renamingDocument.name.replace(/^↳ /, '');
  input.setCustomValidity('');
  $('rename-document').showModal();
  input.focus();
  input.setSelectionRange(0, input.value.lastIndexOf('.') > 0 ? input.value.lastIndexOf('.') : input.value.length);
};
$('document-name').oninput = () => $('document-name').setCustomValidity('');
$('rename-document-form').onsubmit = event => {
  event.preventDefault();
  const input = $('document-name'), name = documentName(input.value);
  if (!name) { input.setCustomValidity('Enter a filename without / \\ : * ? " < > or |.'); input.reportValidity(); return; }
  const p = renamingDocument;
  p.name = (p.parent ? '↳ ' : '') + name;
  updateChrome();
  saveRecovery();
  $('rename-document').close();
  status('Document named ' + name);
};
$('rename-document-cancel').onclick = () => $('rename-document').close();
$('rename-document').addEventListener('close', () => { renamingDocument = null; $('filename').focus(); });
$('parent-document').onclick = () => {
  const parent = programs[current].parent;
  if (parent) selectFile(programs.indexOf(parent));
};

function hasUnsavedChanges() {
  for (let p = programs[current]; p; p = p.parent) {
    const text = p === programs[current] && loadedIndex === current ? editor.getValue() : p.draft ?? p.source;
    if (p.source != null && text !== p.source) return true;
  }
  return false;
}
function replaceDocument(document) {
  if (hasUnsavedChanges() && !confirm('Discard unsaved changes and open “' + document.name + '”?')) return false;
  clearTimeout(parseTimer);
  if (run.node) stopRun('Engine stopped.');
  loadedIndex = -1;
  // A previous example link must not override this document on the next reload.
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  programs.splice(0, programs.length, document);
  current = 0;
  selectFile(0);
  return true;
}

async function selectFile(index) {
  if (programs[current] && programs[current].source != null && loadedIndex === current) {
    const previous = programs[current];
    previous.draft = editor.getValue();
    // Flush pending edits before leaving a nested view, including before the parse debounce.
    for (let p = previous; p.parent; p = p.parent) writeBack(p, p.draft ?? p.source);
  }
  if (run.node) stopRun('Engine stopped.');
  current = index;
  const p = programs[index];
  window.studioTools?.fileChanged();
  updateFileSelection();
  if (p.source == null) {
    status('Loading ' + p.name + '…');
    try {
      const res = await fetch(p.url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      p.source = (await res.text()).replace(/\r\n?/g, '\n');
    } catch (e) { p.source = SXML.blank(); status('Could not load ' + p.name + ' (' + e.message + ')'); }
    if (programs[current] !== p) return;
    index = current;
  }
  if (p.url && !p.parent) {
    p.source = SXML.upgradeExampleEvents(p.source);
    if (p.draft != null) p.draft = SXML.upgradeExampleEvents(p.draft);
  }
  if (TOUR_DEMO) p.source = SXMLTour.exampleWithOutput(p.source);
  clearTimeout(parseTimer);
  loadedIndex = index;
  silent = true;
  editor.setValue(p.draft != null ? p.draft : p.source);
  editor.clearHistory();
  silent = false;
  selEl = null; selKey = '#root'; focusItem = null;
  diagram.userMoved = false;
  $('log').replaceChildren();
  reparse({ fit: true });
  showSide(SXMLWorkspace.preferences.side);
  runControls();
  saveRecovery();
}

let formatEditId = 0;
$('source-format').onclick = () => {
  if (run.pid || run.starting) return;
  const source = editor.getValue(), parsed = SXML.parse(source);
  if (parsed.error) { status('Cannot format: fix the XML syntax first'); return; }
  try {
    const formatted = SXMLFormat.format(source, parsed.doc, SXML.locate(source, parsed.doc));
    if (formatted === source) { status('XML is already formatted'); return; }
    const cursor = editor.getCursor(), scroll = editor.getScrollInfo();
    editor.replaceRange(formatted, {line: 0, ch: 0}, editor.posFromIndex(source.length), '*source-format-' + ++formatEditId);
    editor.setCursor(cursor); editor.scrollTo(scroll.left, scroll.top); editor.focus();
    status('Formatted XML');
  } catch (error) { status('Could not format XML: ' + error.message); }
};
$('new').onclick = () => replaceDocument({name:'untitled.xml', source:SXML.blank()});
const exportMenu = $('export-menu'), exportButton = $('export');
function showExportMenu(last = false) {
  exportMenu.showPopover();
  const button = exportButton.getBoundingClientRect(), menu = exportMenu.getBoundingClientRect();
  exportMenu.style.left = Math.max(8, Math.min(button.left, innerWidth - menu.width - 8)) + 'px';
  exportMenu.style.top = Math.max(8, Math.min(button.bottom + 6, innerHeight - menu.height - 8)) + 'px';
  $('export-' + (last ? 'transparent' : 'svg')).focus();
}
exportButton.onclick = event => {
  event.preventDefault();
  exportMenu.matches(':popover-open') ? exportMenu.hidePopover() : showExportMenu();
};
exportButton.onkeydown = event => {
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault(); showExportMenu(event.key === 'ArrowUp');
};
exportMenu.addEventListener('toggle', () => exportButton.setAttribute('aria-expanded', String(exportMenu.matches(':popover-open'))));
exportMenu.onkeydown = event => {
  if (event.key === 'Escape') {
    event.preventDefault(); event.stopPropagation(); exportMenu.hidePopover(); exportButton.focus(); return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = [$('export-svg'), $('export-png'), $('export-transparent')];
  const index = items.indexOf(document.activeElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
  items[next].focus();
};
const openMenu = $('open-menu'), openButton = $('open');
function showOpenMenu(last = false) {
  openMenu.showPopover();
  const button = openButton.getBoundingClientRect(), menu = openMenu.getBoundingClientRect();
  openMenu.style.left = Math.max(8, Math.min(button.left, innerWidth - menu.width - 8)) + 'px';
  openMenu.style.top = Math.max(8, Math.min(button.bottom + 6, innerHeight - menu.height - 8)) + 'px';
  const items = openMenu.querySelectorAll(':scope > button');
  items[last ? items.length - 1 : 0].focus();
}
openButton.onclick = event => {
  event.preventDefault();
  openMenu.matches(':popover-open') ? openMenu.hidePopover() : showOpenMenu();
};
openButton.onkeydown = event => {
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault(); showOpenMenu(event.key === 'ArrowUp');
};
openMenu.addEventListener('toggle', () => {
  const visible = openMenu.matches(':popover-open');
  openButton.setAttribute('aria-expanded', String(visible));
  if (!visible) exampleMenu.hidePopover();
});
openMenu.onkeydown = event => {
  if (event.key === 'ArrowRight' && document.activeElement === exampleButton) {
    event.preventDefault(); showExamples(true); return;
  }
  if (event.key === 'Escape') {
    event.preventDefault(); event.stopPropagation(); openMenu.hidePopover(); openButton.focus(); return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = [...openMenu.querySelectorAll(':scope > button')], index = items.indexOf(document.activeElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
  exampleMenu.hidePopover();
  items[next].focus();
};
$('open-document').onclick = () => { openMenu.hidePopover(); $('file-input').click(); };
const exampleMenu = $('example-menu'), exampleButton = $('open-example');
function showExamples(focus) {
  exampleMenu.showPopover();
  const button = exampleButton.getBoundingClientRect(), parent = openMenu.getBoundingClientRect(), menu = exampleMenu.getBoundingClientRect();
  const left = parent.right + menu.width <= innerWidth - 8 ? parent.right - 1 : parent.left - menu.width + 1;
  exampleMenu.style.left = Math.max(8, Math.min(left, innerWidth - menu.width - 8)) + 'px';
  exampleMenu.style.top = Math.max(8, Math.min(button.top, innerHeight - menu.height - 8)) + 'px';
  if (focus) exampleMenu.querySelector('button').focus();
}
for (const example of examplePrograms()) {
  const button = h('button', {type:'button', role:'menuitem'}, example.name.replace(/\.xml$/, ''));
  button.onclick = () => {
    if (replaceDocument({...example})) { exampleMenu.hidePopover(); openMenu.hidePopover(); openButton.focus(); }
  };
  exampleMenu.append(button);
}
exampleButton.onclick = event => {
  event.preventDefault();
  showExamples(true);
};
exampleButton.onpointerenter = event => { if (event.pointerType === 'mouse') showExamples(false); };
$('open-document').onpointerenter = event => { if (event.pointerType === 'mouse') exampleMenu.hidePopover(); };
exampleMenu.addEventListener('toggle', () => exampleButton.setAttribute('aria-expanded', String(exampleMenu.matches(':popover-open'))));
exampleMenu.onkeydown = event => {
  event.stopPropagation();
  if (['Escape', 'ArrowLeft'].includes(event.key)) {
    event.preventDefault(); exampleMenu.hidePopover(); exampleButton.focus(); return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = [...exampleMenu.querySelectorAll('button')], index = items.indexOf(document.activeElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
  items[next].focus();
};
$('file-input').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const source = (await file.text()).replace(/\r\n?/g, '\n');
    replaceDocument({name:file.name, source});
  } catch (error) { status('Could not open the document: ' + error.message); }
  e.target.value = '';
};
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/* Open the picker before awaiting content generation so the click still
   grants user activation. Unsupported browsers retain ordinary downloads. */
async function saveFile(name, content, type, extension, description) {
  let handle = null, writable = null;
  if (window.isSecureContext && typeof window.showSaveFilePicker === 'function') {
    try {
      handle = await window.showSaveFilePicker({
        id: 'sxml-studio-save', startIn: 'downloads', suggestedName: name,
        types: [{ description, accept: { [type.split(';')[0]]: [extension] } }]
      });
    } catch (error) {
      if (error.name === 'AbortError') return false;
      if (!['SecurityError', 'NotSupportedError'].includes(error.name)) {
        console.warn('Could not open the save dialog:', error);
        status('Could not open the save dialog. Please try again.');
        return false;
      }
    }
  }
  try {
    const text = typeof content === 'function' ? await content() : content;
    if (handle) {
      writable = await handle.createWritable();
      await writable.write(new Blob([text], { type }));
      await writable.close();
      status('Saved ' + (handle.name || name));
    } else {
      download(name, text, type);
      status('Download started · ' + name);
    }
    return handle?.name || name;
  } catch (error) {
    try { await writable?.abort(); } catch (_) { /* The stream may already be closed. */ }
    console.warn('Could not save the file:', error);
    status('Could not save the file. Please try again.');
    return false;
  }
}
$('save').onclick = async () => {
  const p = programs[current], source = editor.getValue();
  const name = await saveFile(p.name.replace(/^↳ /, ''), source, 'application/xml;charset=utf-8', '.xml', 'SXML source');
  if (!name) return;
  p.name = (p.parent ? '↳ ' : '') + name;
  p.local = true;
  delete p.url;
  p.source = source;
  updateChrome();
  saveRecovery();
};

async function exportDiagram(format) {
  $('export-menu').hidePopover();
  $('export').focus();
  if (!diagram.geo) return;
  const name = programs[current].name.replace(/^↳ /, '').replace(/\.\w+$/, '') + '.' + format;
  const cs = getComputedStyle(diagram.svg);
  const vars = ['--font-ui', '--font-mono', '--fg', '--muted', '--line', '--accent', '--accent-bg', '--blue', '--editor', '--raised', '--state', '--state-compound', '--stroke', '--edge', '--note', '--transition-width', '--state-border-width', '--transition-label-size', '--transition-label-opacity', '--edge-hit-width'];
  const background = $('export-transparent').checked ? 'transparent' : cs.getPropertyValue('--editor').trim();
  const css = 'svg{' + vars.map(v => v + ':' + cs.getPropertyValue(v).trim()).join(';') + ';background:' + background + '}\n';
  // Capture the current drawing before the save dialog or stylesheet fetch.
  const snapshot = diagram.exportSVG(css);
  await saveFile(name, async () => {
    const doc = new DOMParser().parseFromString(snapshot, 'image/svg+xml');
    if (doc.querySelector('parsererror')) throw new Error('Could not generate the diagram image');
    try {
      const response = await fetch('chart.css?v=20261130-shared-fonts');
      if (!response.ok) throw new Error('Could not load diagram styles');
      doc.querySelector('style').textContent += (await response.text()).replace(/svg\.chart/g, 'svg');
    } catch (error) {
      if (format === 'png') throw error;
      console.warn('Saving SVG without the diagram stylesheet:', error);
    }
    const source = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(doc.documentElement);
    return format === 'png'
      ? SXMLImage.toPNG(source, Number(doc.documentElement.getAttribute('width')), Number(doc.documentElement.getAttribute('height')), background)
      : source;
  }, format === 'png' ? 'image/png' : 'image/svg+xml', '.' + format, format.toUpperCase() + ' diagram');
}
$('export-svg').onclick = () => exportDiagram('svg');
$('export-png').onclick = () => exportDiagram('png');

$('undo').onclick = () => changeHistory('undo');
$('redo').onclick = () => changeHistory('redo');
$('fit').onclick = () => diagram.fit();
$('zoom-in').onclick = () => diagram.zoomBy(1.2);
$('zoom-out').onclick = () => diagram.zoomBy(1 / 1.2);
/* Direction changes retain each parallel state's region arrangement. */
function automaticArrangement(direction) {
  const layout = SXML.automaticLayout(model.layout);
  if (direction === 'DOWN') layout['@direction'] = 'DOWN';
  else delete layout['@direction'];
  return layout;
}
$('direction').onclick = () => {
  if (!guard()) return;
  const next = diagram.direction === 'RIGHT' ? 'DOWN' : 'RIGHT';
  SXML.setLayout(model.doc, automaticArrangement(next));
  diagram.userMoved = false;
  commit();
  status(next === 'DOWN' ? 'Top-down layout' : 'Left-to-right layout');
};

function syncSplitOrientation() {
  const vertical = splitVertical();
  for (const item of document.querySelectorAll('#split-menu [data-split]')) item.setAttribute('aria-checked', String((item.dataset.split === 'beside') === vertical));
  const layout = vertical ? 'vertical' : 'horizontal';
  if (document.body.dataset.layout !== layout) {
    document.body.dataset.layout = layout;
    requestAnimationFrame(() => editor.refresh());
  }
  $('source-divider').setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
  requestAnimationFrame(updateSourceDividerValue);
}
function updateSourceDividerValue() {
  const vertical = splitVertical();
  const content = document.querySelector('.editor-content');
  const pane = document.querySelector('.source-pane');
  const total = vertical ? content.clientWidth : content.clientHeight;
  const size = vertical ? pane.clientWidth : pane.clientHeight;
  if (total && document.body.dataset.view === 'split') $('source-divider').setAttribute('aria-valuenow', Math.round(size / total * 100));
}

/* Clicking Split opens a small menu: stacked or side by side. */
function setSplitOrientation(beside) {
  splitBeside = beside;
  try { localStorage.setItem(SPLIT_ORIENTATION_STORAGE, beside ? 'beside' : 'below'); } catch (e) { /* not remembered */ }
  setView('split');
  syncSplitOrientation();
  requestAnimationFrame(() => { editor.refresh(); diagram.fit(); });
}
function openSplitMenu(button) {
  const menu = $('split-menu');
  syncSplitOrientation();
  menu.showPopover();
  const b = button.getBoundingClientRect(), m = menu.getBoundingClientRect();
  menu.style.left = Math.max(8, Math.min(b.left, window.innerWidth - m.width - 8)) + 'px';
  menu.style.top = (b.bottom + 6) + 'px';
  (menu.querySelector('[aria-checked="true"]') || menu.querySelector('button')).focus();
}
for (const item of document.querySelectorAll('#split-menu [data-split]')) item.onclick = () => { $('split-menu').hidePopover(); setSplitOrientation(item.dataset.split === 'beside'); };
$('split-menu').onkeydown = e => {
  if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  const items = [...$('split-menu').querySelectorAll('button')], i = items.indexOf(document.activeElement);
  items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
};

function setView(view, remember = true) {
  if (remember) SXMLWorkspace.save({view});
  document.body.dataset.view = view;
  for (const b of document.querySelectorAll('.view-switch button')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  editor.refresh();
  if (remember) requestAnimationFrame(() => diagram.fit());
}
for (const b of document.querySelectorAll('.view-switch button')) b.onclick = () => b.dataset.view === 'split' ? openSplitMenu(b) : setView(b.dataset.view);

$('clear').onclick = () => $('log').replaceChildren();
for (const kind of ['trace', 'output']) $('log-' + kind).onchange = applyLogFilters;
restoreLogFilters();
applyLogFilters();
function updateUI(settings) {
  const preferences = SXMLUI.apply(settings);
  diagram.appearanceTheme = SXMLUI.theme;
  diagram.applyAppearance(diagram.appearance);
  $('ui-font-size').value = preferences.fontSize;
  $('ui-font-size-value').textContent = preferences.fontSize + '%';
  $('ui-font-weight').value = preferences.fontWeight;
  syncAppearanceControls();
  editor.refresh();
  requestAnimationFrame(() => { positionLayoutPopover(); });
}
$('ui-font-size').oninput = event => updateUI(Object.assign({}, SXMLUI.preferences, { fontSize: Number(event.target.value) }));
$('ui-font-weight').onchange = event => updateUI(Object.assign({}, SXMLUI.preferences, { fontWeight: Number(event.target.value) }));
$('ui-font-reset').onclick = () => updateUI(Object.assign({}, SXMLUI.preferences, { fontSize: 100, fontWeight: 500 }));
for (const button of document.querySelectorAll('[data-theme]')) button.onclick = () => updateUI(Object.assign({}, SXMLUI.preferences, { theme: button.dataset.theme }));
SXMLUI.onThemeChange = () => updateUI(SXMLUI.preferences);
updateUI(SXMLUI.preferences);

/* Browser preferences are separate from document-owned direction/regions and
   recovery data. Reset them in place so source history and the runtime survive. */
async function resetPreferences() {
  if (TOUR_DEMO) return;
  const button = $('preferences-reset');
  button.disabled = true;
  clearTimeout(spacingTimer); spacingTimer = null; spacingGeneration++;
  clearTimeout(appearanceTimer); appearanceTimer = null; appearanceGeneration++;
  try {
    updateUI(SXMLUI.DEFAULTS);
    diagram.applyAppearance(SXMLDiagram.APPEARANCE_DEFAULTS);
    syncAppearanceControls(); saveAppearance();
    diagram.horizontalSpacing = 50; diagram.verticalSpacing = 50;
    diagram.layoutExperiments = SXMLDiagram.normalizeExperiments();
    syncSpacingControls(); saveSpacingPreferences(); saveLayoutExperiments(false);
    SXMLWorkspace.save(SXMLWorkspace.DEFAULTS);
    for (const vertical of [false, true]) saveSplitSize(vertical, SPLIT_DEFAULTS[vertical ? 'vertical' : 'horizontal']);
    setSplitOrientation(true);
    showSide(SXMLWorkspace.DEFAULTS.side, false);
    delete panelWidths.right;
    try { localStorage.removeItem(PANEL_STORAGE); } catch (_) { /* Width still resets for this visit. */ }
    applyPanelWidths();
    document.body.dataset.drawer = '';
    $('toggle-inspector')?.setAttribute('aria-pressed', 'false');
    for (const kind of ['trace', 'output']) $('log-' + kind).checked = true;
    applyLogFilters();
    $('export-transparent').checked = false;
    $('editor-match-case').checked = false;
    $('editor-match-case').onchange?.();
    SXMLWelcome.resetPreference();
    layoutPopoverPosition = null;
    diagram.collapsed.clear();
    SXMLChrome.resetInspector(); renderInspector();
    $('appearance-status').textContent = '';
    if (model && !$('chart').classList.contains('stale')) {
      await diagram.setModel(model, {fit:true});
      showLayoutStatus();
    }
    status('All settings reset to defaults · your chart is unchanged');
  } catch (error) {
    console.warn('Could not finish resetting settings:', error);
    status('Settings reset could not finish. Please try again.');
  } finally {
    button.disabled = false;
    $('tab-inspector').focus();
  }
}
$('preferences-reset').disabled = TOUR_DEMO;
$('preferences-reset').onclick = resetPreferences;

/* resizable panes */
for (const [id, property, direction, min, max] of [['right-divider', '--right', -1, 224, 640]]) {
  const divider = $(id); let start = 0, width = 0;
  const get = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(property));
  const resize = delta => {
    const available = document.documentElement.clientWidth - 280;
    const value = Math.max(min, Math.min(max, available, width + direction * delta));
    document.documentElement.style.setProperty(property, value + 'px');
    savePanelWidth(value);
    divider.setAttribute('aria-valuenow', value); editor.refresh();
  };
  divider.onpointerdown = e => { start = e.clientX; width = get(); divider.setPointerCapture(e.pointerId); };
  divider.onpointermove = e => { if (divider.hasPointerCapture(e.pointerId)) resize(e.clientX - start); };
  divider.onpointerup = e => { if (divider.hasPointerCapture(e.pointerId)) divider.releasePointerCapture(e.pointerId); };
  divider.onkeydown = e => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); width = get(); resize(e.key === 'ArrowRight' ? 15 : -15); } };
}
{
  const divider = $('source-divider'); let start = 0, size = 0;
  const pane = document.querySelector('.source-pane');
  const vertical = splitVertical;
  const currentSize = () => vertical() ? pane.clientWidth : pane.clientHeight;
  const coordinate = e => vertical() ? e.clientX : e.clientY;
  const set = px => {
    const content = document.querySelector('.editor-content');
    const total = vertical() ? content.clientWidth : content.clientHeight;
    if (!total) return;
    const minimum = Math.min(vertical() ? 120 : 60, total * .3);
    const chartMinimum = Math.min(vertical() ? 200 : document.querySelector('.chart-toolbar').offsetHeight + 100, total * .5);
    const value = Math.max(minimum, Math.min(total - chartMinimum - 5, px));
    saveSplitSize(vertical(), value / total * 100);
    updateSourceDividerValue();
    editor.refresh();
  };
  divider.onpointerdown = e => { start = coordinate(e); size = currentSize(); divider.setPointerCapture(e.pointerId); };
  divider.onpointermove = e => { if (divider.hasPointerCapture(e.pointerId)) set(size + (coordinate(e) - start)); };
  divider.onpointerup = e => { if (divider.hasPointerCapture(e.pointerId)) divider.releasePointerCapture(e.pointerId); };
  divider.onkeydown = e => {
    const keys = vertical() ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    if (keys.includes(e.key)) { e.preventDefault(); set(currentSize() + (e.key === keys[1] ? 20 : -20)); }
  };
}

new ResizeObserver(() => { if (!diagram.userMoved) diagram.fit(); }).observe($('chart'));
window.addEventListener('pagehide', disposeNode);
window.addEventListener('pagehide', saveRecovery);
window.addEventListener('beforeunload', e => {
  if (!saveRecovery() && hasUnsavedChanges()) { e.preventDefault(); e.returnValue = ''; }
});

setView(SXMLWorkspace.preferences.view);
const wanted = examplePrograms().find(p => decodeURIComponent(location.hash.slice(1)).startsWith(p.name.slice(0, 2)) && location.hash.length > 2);
const recoveredEdits = recoveredDocuments?.some(p => p.draft != null && p.draft !== p.source);
if (!recoveredDocuments || (wanted && !recoveredEdits)) {
  programs.splice(0, programs.length, wanted || {name:'untitled.xml', source:SXML.blank()});
}
const initialDocument = selectFile(programs.length - 1);


/* The tour previews panels without persisting its temporary arrangement. */
document.addEventListener('DOMContentLoaded', () => {
  if (!TOUR_DEMO) { SXMLTour.launchDemo(); SXMLWelcome.show(); return; }
  let demoStart = null, demoEvent = null, demoComplete = null, demoRerun = null, demoStop = null, demoVersion = 0;
  function resetDemo() {
    demoVersion++; demoStart = null; demoEvent = null; demoComplete = null; demoRerun = null; demoStop = null;
    if (run.node) { disposeNode(); runControls(); }
  }
  function startDemo() {
    if (!demoStart) {
      const version = demoVersion;
      demoStart = startChart().then(() => {
        if (version !== demoVersion || !run.pid) throw new Error('Tour example did not start');
      });
    }
    return demoStart;
  }
  function sendDemo() {
    if (!demoEvent) {
      const version = demoVersion;
      demoEvent = startDemo().then(() => {
        if (version !== demoVersion) throw new Error('Tour example changed');
        return window.studioTools.send('e');
      }).then(result => {
        if (version !== demoVersion || !result) throw new Error('Tour example event failed');
      });
    }
    return demoEvent;
  }
  function completeDemo() {
    if (!demoComplete) {
      const version = demoVersion;
      demoComplete = sendDemo().then(async () => {
        for (let i = 0; i < 2; i++) {
          if (version !== demoVersion) throw new Error('Tour completion changed');
          const result = await window.studioTools.send('e');
          if (version !== demoVersion || !result) throw new Error('Tour completion changed');
        }
        if (!run.done) throw new Error('Tour example did not reach its final state');
      });
    }
    return demoComplete;
  }
  function rerunDemo() {
    if (!demoRerun) {
      const version = demoVersion;
      demoRerun = startDemo().then(async () => {
        if (version !== demoVersion) throw new Error('Tour restart changed');
        await startChart();
        if (version !== demoVersion || !run.pid || run.done) throw new Error('Tour example did not restart');
      });
    }
    return demoRerun;
  }
  function stopDemo() {
    if (!demoStop) {
      const version = demoVersion;
      demoStop = completeDemo().then(async () => {
        if (version !== demoVersion) throw new Error('Tour stop changed');
        await haltChart();
        if (version !== demoVersion || run.node || run.pid) throw new Error('Tour example did not stop');
      });
    }
    return demoStop;
  }
  let layoutPreview = null;
  function closeLayoutPreview() {
    if (!layoutPreview) return;
    const {panel, parent, next, style, inert, scroll} = layoutPreview;
    parent.insertBefore(panel, next);
    panel.setAttribute('popover', 'auto');
    panel.classList.remove('tour-layout-preview'); panel.inert = inert;
    if (style == null) panel.removeAttribute('style'); else panel.setAttribute('style', style);
    panel.scrollTop = scroll;
    layoutPreview = null;
  }
  function openLayoutPreview(regions = false) {
    const panel = $('layout-popover');
    layoutPreview = {panel, parent:panel.parentNode, next:panel.nextSibling, style:panel.getAttribute('style'), inert:panel.inert, scroll:panel.scrollTop};
    panel.removeAttribute('popover'); panel.inert = true;
    panel.classList.add('tour-layout-preview');
    $('studio-tour').insertBefore(panel, $('tour-highlight'));
    syncSpacingControls(); syncRegionArrangement(); syncAppearanceControls(); showLayoutStatus();
    const rect = panel.getBoundingClientRect(), button = $('layout-toggle').getBoundingClientRect();
    const left = innerWidth <= 860 ? 12 : Math.min(button.left, innerWidth - rect.width - 12);
    const top = Math.max(12, Math.min(button.bottom + 10, innerHeight - 160));
    Object.assign(panel.style, {left:Math.max(12, left)+'px', top:top+'px', maxHeight:Math.max(120, innerHeight - top - 12)+'px'});
    panel.scrollTop = regions ? panel.scrollHeight : 0;
  }
  SXMLTour.attach({
    done() { resetDemo(); parent.postMessage({type:'sxml-tour-done'}, location.origin); },
    capture() {
      const original = {view:document.body.dataset.view,
        side:document.querySelector('.side-tabs [aria-selected="true"]').id.replace('tab-', ''),
        drawer:document.body.dataset.drawer || '', selection:selKey,
        viewport:{tx:diagram.tx, ty:diagram.ty, k:diagram.k, userMoved:diagram.userMoved},
        scrolls:[...document.querySelectorAll('.side-view,.CodeMirror-scroll,#log')].map(el => ({el, top:el.scrollTop, left:el.scrollLeft}))};
      diagram.userMoved = true;
      return original;
    },
    async show(step, isCurrent) {
      closeLayoutPreview();
      if ((!step.runDemo && !step.sendDemo && !step.completeDemo && !step.rerunDemo && !step.stopDemo && !step.keepDemo) ||
          (step.runDemo && demoEvent) || (step.sendDemo && demoComplete) || (step.completeDemo && demoStop) ||
          (step.rerunDemo && demoStop)) resetDemo();
      if (step.view) setView(step.view, false);
      if (step.side) showSide(step.side, false);
      document.body.dataset.drawer = step.side && matchMedia('(max-width:860px)').matches ? 'inspector' : '';
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (!isCurrent()) return;
      if (step.view === 'diagram') { diagram.fit(); diagram.userMoved = true; }
      if (step.selectState && !run.pid && !run.starting) {
        const state = SXMLTour.chooseState(model?.nodes || [], diagram.nodeEls || new Map());
        if (state) select(state.key, {scroll:false, preserveCollapsed:true});
      }
      if (step.selectParallel) {
        const state = SXMLTour.chooseParallel(model?.nodes || [], diagram.nodeEls || new Map());
        if (state) select(state.key, {scroll:false, preserveCollapsed:true});
      }
      if (step.layoutPreview) openLayoutPreview(step.selectParallel);
      if (step.runDemo) await startDemo();
      if (step.sendDemo) await sendDemo();
      if (step.completeDemo) await completeDemo();
      if (step.rerunDemo) await rerunDemo();
      if (step.stopDemo) await stopDemo();
    },
    restore(original) {
      closeLayoutPreview();
      if (model) select(original.selection, {scroll:false, preserveCollapsed:true});
      setView(original.view, false);
      showSide(original.side, false);
      document.body.dataset.drawer = original.drawer;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        Object.assign(diagram, original.viewport); diagram._apply();
        for (const {el, top, left} of original.scrolls) { el.scrollTop = top; el.scrollLeft = left; }
      }));
    }
  });
  initialDocument.then(() => diagram.pending).then(() => {
    if (!SXMLTour.chooseParallel(model?.nodes || [], diagram.nodeEls || new Map())) throw new Error('The parallel example could not be loaded.');
    $('start-tour').click();
    parent.postMessage({type:'sxml-tour-ready'}, location.origin);
  }).catch(() => parent.postMessage({type:'sxml-tour-error'}, location.origin));
}, {once:true});
