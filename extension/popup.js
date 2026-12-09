// Popup UI. Captures go through the background service worker, which owns the queue, the
// badge and the bridge injection. The popup only reports state and sends intents.
const QUEUE_KEY = 'capmark.pendientes';
const $ = (id) => document.getElementById(id);

async function enviarMensaje(mensaje) {
  try {
    const respuesta = await chrome.runtime.sendMessage(mensaje);
    return respuesta ?? { ok: false, error: 'No response from the extension.' };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function actualizarContador() {
  const { [QUEUE_KEY]: cola } = await chrome.storage.local.get(QUEUE_KEY);
  $('cola').textContent = String(Array.isArray(cola) ? cola.length : 0);
}

async function precargarTitulo() {
  const r = await enviarMensaje({ type: 'page-info' });
  if (r.ok && r.titulo) {
    $('titulo').value = r.titulo;
  } else if (!r.ok) {
    $('status').textContent = 'This page cannot be captured.';
  }
}

$('enviar').addEventListener('click', async () => {
  $('status').textContent = 'Sending...';
  const r = await enviarMensaje({ type: 'capture', titulo: $('titulo').value });
  $('status').textContent = r.ok
    ? `Queued (${r.count} pending). Open CapMark to confirm.`
    : r.error || 'Capture failed.';
  await actualizarContador();
});

$('abrir').addEventListener('click', async () => {
  await enviarMensaje({ type: 'open-app' });
  window.close();
});

$('opciones').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

chrome.storage.onChanged.addListener((cambios, area) => {
  if (area === 'local' && cambios[QUEUE_KEY]) actualizarContador();
});

precargarTitulo();
actualizarContador();
