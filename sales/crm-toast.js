'use strict';
/* Messages in sight (Francesco, 12/12: «rendiamo i messaggi più visibili, spesso non riesco a vederli»).
   The CRM writes its messages in #status and its errors in #error, at the top of the page: after a scroll, or behind a
   window, nobody sees them. On Sales Orbis the same text is repeated in a card fixed at the top of the screen:
   work in progress (text ending in «…») stays with a spinner, a result stays 7 seconds, an error stays until closed.
   Nothing is written to the server; the text is the one the CRM already shows (textContent only). */
(() => {
  const QUIET = new Set(['Dati aggiornati dal server.', 'Caricamento dal server…', 'Caricamento parziale.', 'Nessun dato da mostrare.']);
  const kindOf = (text, error) => error ? 'error' : text.length <= 90 && /(…|\.\.\.)\s*$/.test(text) ? 'busy' : 'done';
  const stayMs = text => Math.min(12000, 7000 + Math.max(0, text.length - 80) * 40);
  if (typeof module === 'object' && module.exports) { module.exports = { QUIET, kindOf, stayMs }; return; }
  if (!document.documentElement.hasAttribute('data-product')) return;
  let box = null, label = null, timer = 0;
  function build() {
    box = document.createElement('div'); box.className = 'so-toast'; box.setAttribute('aria-hidden', 'true'); // #status and #error are the live regions
    const mark = document.createElement('span'); mark.className = 'so-toast-mark';
    label = document.createElement('span'); label.className = 'so-toast-text';
    const close = document.createElement('button'); close.type = 'button'; close.className = 'so-toast-close'; close.textContent = '×'; close.title = 'Chiudi'; close.tabIndex = -1;
    close.addEventListener('click', hide);
    box.append(mark, label, close);
    if (typeof box.showPopover === 'function') box.setAttribute('popover', 'manual');
    document.body.append(box);
  }
  function hide() { clearTimeout(timer); if (!box) return; box.classList.remove('is-on'); try { if (box.matches(':popover-open')) box.hidePopover(); } catch {} }
  function show(text, error) {
    text = String(text || '').trim();
    if (!text || (!error && QUIET.has(text)) || document.documentElement.classList.contains('crm-booting') || document.querySelector('.solo-gate')) { if (box && (document.querySelector('.solo-gate') || (!error && box.dataset.kind !== 'error'))) hide(); return; }
    if (!box) build();
    const kind = kindOf(text, error);
    box.dataset.kind = kind; label.textContent = text;
    // With a window open (modal dialog) everything outside it cannot be clicked: the card moves inside, so «×» works.
    try { const host = document.querySelector('dialog:modal') || document.body; if (box.parentNode !== host) { if (box.matches(':popover-open')) box.hidePopover(); host.append(box); if (host !== document.body) host.addEventListener('close', () => { if (box.parentNode !== host) return; const on = box.classList.contains('is-on'); try { if (box.matches(':popover-open')) box.hidePopover(); } catch {} document.body.append(box); if (on) { try { if (box.hasAttribute('popover')) box.showPopover(); } catch {} } }, { once: true }); } } catch {}
    // Shown again each time, so the card stays above a window opened in the meantime.
    try { if (box.hasAttribute('popover')) { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } } catch {}
    box.classList.add('is-on'); clearTimeout(timer);
    if (kind === 'done') timer = setTimeout(hide, stayMs(text));
  }
  function watch(id, error) {
    const n = document.getElementById(id); if (!n) return;
    // In English the text on the page is already translated: the quiet messages are recognised from their Italian source.
    // The card gets the Italian source and the language layer translates it once: copying the text already in
    // English made it translate twice («Data updated» became «Date updated»).
    const src = () => { try { const I = window.RadixI18n; const t = I && typeof I.source === 'function' ? I.source(n) : ''; return t || n.textContent; } catch { return n.textContent; } };
    const quiet = () => { try { const I = window.RadixI18n; return !error && !!I && typeof I.source === 'function' && QUIET.has(String(I.source(n) || '').trim()); } catch { return false; } };
    const read = () => { if (error && n.hidden) { if (box && box.dataset.kind === 'error') hide(); return; } if (quiet()) { if (box && box.dataset.kind !== 'error') hide(); return; } show(src(), error); };
    new MutationObserver(read).observe(n, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }
  function start() { document.documentElement.classList.add('so-toasts'); watch('status', false); watch('error', true); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
