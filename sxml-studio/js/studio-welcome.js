/* First-use introduction; the tour's isolated workspace never shows or saves it. */
(function (global) {
  'use strict';
  const key = 'trinity-sxml-studio.welcome.v1';
  let dismissed = false;
  function show() {
    if (new URLSearchParams(location.search).get('tour') === 'demo' || dismissed) return;
    try { if (localStorage.getItem(key) === 'seen') return; } catch (_) { /* Storage can be unavailable. */ }
    const dialog = document.getElementById('studio-welcome');
    if (dialog.open) return;
    const tour = document.getElementById('start-tour');
    function remember() {
      dismissed = true;
      try { localStorage.setItem(key, 'seen'); } catch (_) { /* Dismissal still works for this visit. */ }
    }
    function close() { remember(); dialog.close(); tour.focus(); }
    document.getElementById('welcome-edit').onclick = close;
    document.getElementById('welcome-tour').onclick = () => { close(); tour.click(); };
    dialog.oncancel = event => { event.preventDefault(); close(); };
    dialog.showModal();
    document.getElementById('welcome-tour').focus();
  }
  global.SXMLWelcome = {show};
})(window);
