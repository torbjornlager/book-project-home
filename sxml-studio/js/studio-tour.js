/* Optional guided introduction to the Studio. No dependencies. */
(function (global) {
  'use strict';
  const steps = [
    {title:'Welcome to SXML Studio', text:'This tour uses a temporary copy of the Parallel example to show every feature. Your own chart, including unsaved changes, stays untouched. Finish or skip to return to your workspace.'},
    {title:'Open, create and save', target:'.source-toolbar [aria-label="Document actions"]', view:'source', text:'{new} New starts a blank chart. {open} Open offers your own documents and 17 hosted examples. {save} Save document saves a copy through your device; unsaved work is recovered automatically after a reload.'},
    {title:'Edit the SXML source', target:'.CodeMirror', view:'split', text:'Edit the XML here and the diagram updates automatically. XML problems appear below the editor. {source-search} Find and replace searches your source; {source-format} Format XML tidies indentation.'},
    {title:'Choose your view', target:'.view-switch', view:'source', text:'{code} Source expands the editor. {diagram} Diagram expands the diagram area. {split} Split shows both; its menu lets you arrange them side by side or one above the other.'},
    {title:'Work directly in the diagram', target:'.state-bar:not([hidden]), #chart .state.selected', fallback:'#chart', view:'diagram', selectState:true, text:'From left to right, the selected state’s toolbar lets you {plus} add a child state, {transition} create a transition to a new state, {connect} connect to an existing state, or {trash} delete the state. Double-click a state name or transition label to edit it.'},
    {title:'Let the layout do the work', target:'#layout-popover', also:'#toolbar-group-layout', view:'diagram', layoutPreview:true, text:'{direction} Direction and {spacing-h-toggle} {spacing-v-toggle} spacing tune the overall layout. The {layout-toggle} Advanced layout panel shown here has settings for the whole diagram. These affect the diagram; transition priority stays unchanged.'},
    {title:'Arrange a parallel state', target:'#layout-selection', view:'diagram', layoutPreview:true, selectParallel:true, text:'A parallel state is selected so its Region arrangement control is visible. Choose Stacked, Side by side, or Follow chart to arrange its regions. This setting is saved with the diagram and affects the diagram only.'},
    {title:'Move around the chart', target:'#toolbar-group-view', also:'.chart-toolbar [aria-label="Save diagram"]', view:'diagram', text:'Drag the background to move the chart, or hold Space and drag anywhere. Use {zoom-out} minus and {zoom-in} plus to zoom. {fit} Fit brings the whole chart back into view. {export} Save diagram offers SVG for a vector image or PNG for viewing and sharing, with an optional transparent background.'},
    {title:'Inspect and edit a selection', target:'#inspector', view:'diagram', side:'inspector', text:'Inspector shows the selected state or transition. Edit its properties, actions and transitions here. The statechart owns the Datamodel; clicking its note in the diagram opens that section.'},
    {title:'Run, rerun and stop', target:'.chart-toolbar [aria-label="Run controls"]', view:'diagram', runDemo:true, previewText:'{play} Run starts the chart and highlights its active states. While running, the same button becomes {restart} Restart, which starts afresh. {stop} Stop ends the run and enables editing again. Use Run example below to see these controls in action.', text:'{play} Run starts the chart and highlights its active states. The example is now running, so that button has changed to {restart} Restart. Use Rerun example below to see it start afresh. {stop} Stop ends a run and makes chart editing available again.', rerunText:'{restart} Restart has started a fresh run: both regions are back in their initial states and the trace is cleared. You can restart while running or after completion. {stop} Stop ends the run. Next, try sending events in Runner.'},
    {title:'Send events in Runner', target:'#debug-tools', view:'diagram', side:'run', sendDemo:true, text:'The tour has sent the example event e. Both regions advance, and an action prints a message. Example events from the XML comment appear as buttons here. Send any event accepts a Prolog term. Press Return or the ! button to send it; the field clears and stays ready for the next event.'},
    {title:'Follow trace and output', target:'.trace-output', view:'diagram', side:'run', sendDemo:true, text:'Here are the real trace and printed output from event e. ON shows the event, GO the transitions, DO the action, and IN the active states. The Trace and Output checkboxes at the bottom filter what you see, and remember your choice. Clear empties the display.'},
    {title:'Watch the chart complete', target:'.trace-output', view:'diagram', side:'run', completeDemo:true, text:'The tour sent two more e events. Both regions reached their final states, which raised done(p). That triggered the transition from p to the top-level final state f. The trace shows the completion event and final configuration; event inputs are now disabled.'},
    {title:'Stop the chart', target:'.chart-toolbar [aria-label="Run controls"]', view:'diagram', side:'run', stopDemo:true, text:'{stop} Stop ends the run. The tour has stopped the chart: active-state highlights are gone, event inputs and Stop are disabled, and editing controls are available again. The trace stays visible. {play} Run starts a fresh run when you are ready.'},
    {title:'Make the workspace yours', target:'#settings', view:'diagram', side:'settings', keepDemo:true, text:'{settings} Settings adjusts colour mode, interface typography and diagram appearance. Your preferences are remembered in this browser. You can start this tour again at any time with the {help} Tour button at the top.'}
  ];

  // Choose a position beside the highlight when possible; on small screens,
  // use the corner with the least overlap. Always keep the controls on screen.
  function placeCard(target, card, viewport) {
    const margin = 12, gap = 14, maxX = Math.max(margin, viewport.width - card.width - margin), maxY = Math.max(margin, viewport.height - card.height - margin);
    const clamp = (v, max) => Math.max(margin, Math.min(v, max));
    if (!target) return {left:clamp((viewport.width - card.width) / 2, maxX), top:clamp((viewport.height - card.height) / 2, maxY)};
    const candidates = [
      {left:target.right + gap, top:target.top}, {left:target.left - card.width - gap, top:target.top},
      {left:target.left, top:target.bottom + gap}, {left:target.left, top:target.top - card.height - gap},
      {left:margin, top:maxY}, {left:maxX, top:maxY}, {left:margin, top:margin}, {left:maxX, top:margin}
    ].map(p => ({left:clamp(p.left, maxX), top:clamp(p.top, maxY)}));
    const overlap = p => Math.max(0, Math.min(p.left + card.width, target.right) - Math.max(p.left, target.left)) *
      Math.max(0, Math.min(p.top + card.height, target.bottom) - Math.max(p.top, target.top));
    return candidates.reduce((best, p) => overlap(p) < overlap(best) ? p : best);
  }

  // Add output only to the isolated example; the hosted original stays unchanged.
  function exampleWithOutput(source) {
    return source.replace(/<go\b(?=[^>]*\bto="s1c2")(?=[^>]*\bon="e")[^>]*\/\s*>/,
      tag => tag.replace(/\s*\/\s*>$/, ">\n                    writeln('The tour received event e.')\n                </go>"))
      .replace(/<go\b(?=[^>]*\bto="f")(?=[^>]*\bon="done\(p\)")[^>]*\/\s*>/,
        tag => tag.replace(/\s*\/\s*>$/, ">\n            writeln('Both regions completed. The tour chart reached final state f.')\n        </go>"));
  }

  function chooseState(nodes, visible) {
    const available = nodes.filter(n => !n.scope && ['state', 'parallel'].includes(n.kind) && visible.has(n.key));
    return available.find(n => n.kind === 'state' && !n.children.length) || available[0] || null;
  }

  function chooseParallel(nodes, visible) {
    const available = nodes.filter(n => !n.scope && n.kind === 'parallel');
    return available.find(n => visible.has(n.key)) || available[0] || null;
  }

  // Text stays text; only the app's own SVG icons are inserted.
  function renderDescription(element, text, iconFactory) {
    element.replaceChildren(...text.split(/(\{[\w-]+\})/).map(part => {
      if (!/^\{[\w-]+\}$/.test(part)) return part;
      const icon = iconFactory?.(part.slice(1, -1));
      if (!icon) return '';
      icon.classList.add('tour-inline-icon');
      icon.setAttribute('data-tour-icon', part.slice(1, -1));
      icon.setAttribute('aria-hidden', 'true');
      return icon;
    }));
  }

  function attach(api) {
    const byId = id => document.getElementById(id);
    const dialog = byId('studio-tour'), card = byId('tour-card'), ring = byId('tour-highlight');
    const next = byId('tour-next'), back = byId('tour-back'), start = byId('start-tour');
    let index = 0, saved = null, generation = 0, frame = 0, runStage = 0;
    function position() {
      if (!dialog.open) return;
      const step = steps[index];
      let targets = step.target ? [...document.querySelectorAll(step.target)] : [];
      if (!targets.length && step.fallback) targets = [...document.querySelectorAll(step.fallback)];
      const rectangles = targets.map(target => target.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
      const rect = rectangles.length ? {left:Math.min(...rectangles.map(r => r.left)), top:Math.min(...rectangles.map(r => r.top)),
        right:Math.max(...rectangles.map(r => r.right)), bottom:Math.max(...rectangles.map(r => r.bottom))} : null;
      const visible = !!rect;
      const highlight = visible ? {left:Math.max(4, rect.left - 5), top:Math.max(4, rect.top - 5),
        right:Math.min(innerWidth - 4, rect.right + 5), bottom:Math.min(innerHeight - 4, rect.bottom + 5)} : null;
      const extra = step.also ? [...document.querySelectorAll(step.also)].map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0) : [];
      ring.hidden = !highlight;
      dialog.classList.toggle('tour-overview', !highlight);
      if (highlight) {
        const holes = [highlight, ...extra.map(r => ({left:r.left-3, top:r.top-3, right:r.right+3, bottom:r.bottom+3}))];
        const boxes = holes.map(r => `x="${r.left}" y="${r.top}" width="${r.right-r.left}" height="${r.bottom-r.top}" rx="7"`);
        // A mask keeps separate controls bright without exposing the space between them.
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${innerWidth}" height="${innerHeight}"><defs><mask id="holes"><rect width="100%" height="100%" fill="white"/>${boxes.map(b => `<rect ${b} fill="black"/>`).join('')}</mask></defs><rect width="100%" height="100%" fill="#12202a" fill-opacity=".15" mask="url(#holes)"/>${boxes.map(b => `<rect ${b} fill="none" stroke="#147e6c" stroke-width="2"/>`).join('')}</svg>`;
        ring.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
      }
      const size = card.getBoundingClientRect(), point = placeCard(highlight, size, {width:innerWidth, height:innerHeight});
      Object.assign(card.style, {left:point.left+'px', top:point.top+'px'});
    }
    function schedulePosition() { cancelAnimationFrame(frame); frame = requestAnimationFrame(position); }
    async function showStep() {
      const token = ++generation, step = steps[index];
      byId('tour-title').textContent = step.title;
      renderDescription(byId('tour-description'), step.runDemo ? [step.previewText, step.text, step.rerunText][runStage] : step.text, name => document.getElementById(name)?.querySelector('svg')?.cloneNode(true) || global.SXMLChrome?.icon(name));
      byId('tour-count').textContent = 'Step ' + (index + 1) + ' of ' + steps.length;
      byId('tour-progress').value = index + 1;
      back.disabled = index === 0;
      next.disabled = true;
      next.textContent = step.runDemo ? (runStage === 2 ? 'Restarting…' : runStage === 1 ? 'Starting…' : 'Preparing…') : step.stopDemo ? 'Stopping…' : step.completeDemo ? 'Completing…' : step.sendDemo ? 'Sending…' : index === steps.length - 1 ? 'Finish' : 'Next';
      position();
      try { await api.show(step.runDemo ? {...step, runDemo:runStage > 0, rerunDemo:runStage === 2} : step, () => dialog.open && token === generation); }
      catch (error) {
        if (dialog.open && token === generation) byId('tour-description').append(' The live example could not run. You can continue the tour or try again later.');
      }
      if (!dialog.open || token !== generation) return;
      next.disabled = false;
      next.textContent = step.runDemo && runStage < 2 ? ['Run example', 'Rerun example'][runStage] : index === steps.length - 1 ? 'Finish' : 'Next';
      position();
      next.focus();
    }
    function finish() {
      if (!saved) return;
      ++generation; cancelAnimationFrame(frame);
      dialog.close();
      const original = saved; saved = null;
      api.restore(original);
      start.focus();
      api.done?.();
    }
    start.onclick = () => {
      if (dialog.open) return;
      byId('tour-progress').max = steps.length;
      saved = api.capture();
      for (const popover of document.querySelectorAll(':popover-open')) popover.hidePopover();
      index = 0; runStage = 0; dialog.showModal(); showStep();
    };
    next.onclick = () => { if (steps[index].runDemo && runStage < 2) { runStage++; showStep(); } else if (index === steps.length - 1) finish(); else { index++; runStage = 0; showStep(); } };
    back.onclick = () => { if (index > 0) { index--; runStage = 0; showStep(); } };
    byId('tour-skip').onclick = finish;
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(); });
    dialog.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'ArrowRight') { event.preventDefault(); next.click(); }
      if (event.key === 'ArrowLeft' && index > 0) { event.preventDefault(); back.click(); }
    });
    window.addEventListener('resize', () => { if (dialog.open) showStep(); });
    document.addEventListener('scroll', schedulePosition, true);
    new ResizeObserver(schedulePosition).observe(card);
  }
  function launchDemo() {
    const start = document.getElementById('start-tour'), shell = document.getElementById('tour-demo-shell');
    const loading = document.getElementById('tour-demo-loading'), message = document.getElementById('tour-demo-status');
    const retry = document.getElementById('tour-demo-retry');
    let frame = null, timer = null;
    function close() {
      clearTimeout(timer); frame?.remove(); frame = null; shell.close(); start.focus();
    }
    function failed() {
      clearTimeout(timer); message.textContent = 'The tour example could not be loaded. Your chart is unchanged.'; retry.hidden = false;
    }
    function load() {
      clearTimeout(timer); frame?.remove(); loading.hidden = false; retry.hidden = true;
      message.textContent = 'Loading the tour example…';
      frame = document.createElement('iframe'); frame.title = 'SXML Studio guided tour'; frame.style.visibility = 'hidden';
      const url = new URL('index.html', location.href); url.search = '?tour=demo'; url.hash = '06';
      frame.src = url.href; frame.addEventListener('error', failed); shell.append(frame);
      timer = setTimeout(failed, 20000);
    }
    start.onclick = () => {
      if (shell.open) return;
      for (const popover of document.querySelectorAll(':popover-open')) popover.hidePopover();
      shell.showModal(); load(); document.getElementById('tour-demo-close').focus();
    };
    retry.onclick = load;
    document.getElementById('tour-demo-close').onclick = close;
    shell.addEventListener('cancel', event => {event.preventDefault(); close();});
    window.addEventListener('message', event => {
      if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin) return;
      if (event.data?.type === 'sxml-tour-done') close();
      else if (event.data?.type === 'sxml-tour-error') failed();
      else if (event.data?.type === 'sxml-tour-ready') {
        clearTimeout(timer); loading.hidden = true; frame.style.visibility = ''; frame.focus();
      }
    });
  }
  global.SXMLTour = {steps, placeCard, exampleWithOutput, chooseState, chooseParallel, renderDescription, attach, launchDemo};
})(window);
