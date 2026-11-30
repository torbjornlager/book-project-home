/* First-use introduction; the tour's isolated workspace never shows or saves it. */
(function (global) {
  'use strict';
  const key = 'trinity-sxml-studio.welcome.v1';
  let dismissed = false;
  function show(force = false) {
    if (new URLSearchParams(location.search).get('tour') === 'demo') return;
    const reopen = document.getElementById('show-welcome');
    reopen.disabled = false;
    reopen.onclick = () => show(true);
    if (!force && dismissed) return;
    let skip = false;
    try { skip = localStorage.getItem(key) === 'seen'; } catch (_) { /* Storage can be unavailable. */ }
    if (!force && skip) return;
    const dialog = document.getElementById('studio-welcome');
    if (dialog.open) return;
    const tour = document.getElementById('start-tour');
    const previous = document.activeElement?.focus ? document.activeElement : tour;
    const checkbox = document.getElementById('welcome-skip');
    checkbox.checked = skip;
    function remember() {
      dismissed = true;
      try { localStorage.setItem(key, checkbox.checked ? 'seen' : 'show'); } catch (_) { /* Dismissal still works for this visit. */ }
    }
    function close() { remember(); dialog.close(); previous.focus(); }
    document.getElementById('welcome-edit').onclick = close;
    document.getElementById('welcome-tour').onclick = () => { close(); tour.click(); };
    dialog.oncancel = event => { event.preventDefault(); close(); };
    dialog.showModal();
    document.getElementById('welcome-tour').focus();
  }
  function resetPreference() {
    if (new URLSearchParams(location.search).get('tour') === 'demo') return;
    try { localStorage.setItem(key, 'show'); } catch (_) { /* Keep the current session usable. */ }
    document.getElementById('welcome-skip').checked = false;
  }
  global.SXMLWelcome = {show, resetPreference};
})(window);
