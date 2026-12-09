// Runs inside the CapMark app page (the extension's isolated world). Relays queued captures to
// the page and clears acked ones. background.js injects this file programmatically; the guard
// below makes repeated injections a no-op so a capture is never posted twice.
(() => {
  if (window.__capmarkBridge) return;
  window.__capmarkBridge = true;

  const QUEUE_KEY = 'capmark.pendientes';

  async function enviar() {
    const { [QUEUE_KEY]: cola = [] } = await chrome.storage.local.get(QUEUE_KEY);
    if (cola.length) {
      window.postMessage({ source: 'capmark-ext', type: 'capturas', capturas: cola }, window.location.origin);
    }
  }

  window.addEventListener('message', async (e) => {
    if (e.source !== window || e.data?.source !== 'capmark-app' || e.data.type !== 'ack') return;
    const ids = Array.isArray(e.data.ids) ? e.data.ids.filter((id) => typeof id === 'string') : [];
    if (!ids.length) return;
    // The background service worker is the only queue writer; ask it to remove acked captures.
    chrome.runtime.sendMessage({ type: 'ack', ids }).catch(() => {});
  });

  chrome.storage.onChanged.addListener((cambios) => { if (cambios[QUEUE_KEY]) enviar(); });

  enviar();
})();
