/* Browser-local workspace arrangement, independent of the chart document. */
(function (global) {
  'use strict';
  const STORAGE = 'trinity-sxml-studio.workspace.v1';
  const defaults = Object.freeze({view: 'split', side: 'inspector'});
  const choices = {view: ['source', 'split', 'diagram'], side: ['inspector', 'run', 'settings']};
  function normalize(value, base = defaults) {
    const result = {...base};
    for (const key of Object.keys(defaults)) {
      if (choices[key].includes(value?.[key])) result[key] = value[key];
    }
    return result;
  }
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORAGE)); } catch (_) { /* Use the default arrangement. */ }
  const preferences = normalize(saved);
  const demo = /(?:^|[?&])tour=demo(?:&|$)/.test(global.location?.search || '');
  function save(changes) {
    Object.assign(preferences, normalize(changes, preferences));
    if (demo) return;
    try { localStorage.setItem(STORAGE, JSON.stringify(preferences)); } catch (_) { /* Keep preferences for this session. */ }
  }
  global.SXMLWorkspace = {DEFAULTS:defaults, preferences, save};
})(window);
