'use strict';
/* Sales Orbis, Home with the globe: after sign-in a new owner lands here, but the questions of the first access
   (sales/crm-welcome.js) live on /crm. When the workspace settings still say «welcome» (never answered), the person is
   sent to /crm once per browser session, where the questions open; who is not the owner simply sees Panoramica.
   Read only: one GET of the workspace settings, nothing stored on the server. */
(() => {
const P = window.RadixCrmProduct; if (!P || !P.here()) return;
const KEY = 'so-welcome-sent', UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sent = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return true; } };
if (sent()) return;
const workspace = () => { const v = document.getElementById('workspace')?.value; return typeof v === 'string' && UUID.test(v) ? v : null; };
let tries = 0;
async function check() {
  const w = workspace();
  if (!w) { if (++tries < 40) setTimeout(check, 250); return; }
  try {
    const r = await fetch('/api/sales?' + new URLSearchParams({ entity: 'workspace_settings', workspace: w }), { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) return;
    const d = await r.json();
    if (d && d.settings && d.settings.welcome === true) { try { sessionStorage.setItem(KEY, '1'); } catch { return; } location.replace('/crm'); }
  } catch { /* the Home stays as it is */ }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check); else check();
})();
