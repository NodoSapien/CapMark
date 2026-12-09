// CapMark capture — MV3 service worker (vanilla JS, no build step).
// Owns the pending queue, the toolbar badge, the keyboard command, the context menu and the
// programmatic injection of bridge.js into the configured app origin.
// Nothing is saved by the app here: this only queues raw page data (S2).

const QUEUE_KEY = 'capmark.pendientes';
const ORIGIN_KEY = 'capmark.appOrigin';
const DEFAULT_ORIGIN = 'http://localhost:5173';
const MENU_ID = 'capmark-capturar';
const MAX_TEXTO = 20000;

/** Normalizes a stored/typed origin into "scheme://host[:port]" (no path, no trailing slash). */
function normalizarOrigen(valor) {
  if (typeof valor !== 'string' || !valor.trim()) return undefined;
  try {
    const url = new URL(valor.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

/** Match pattern for the optional host permission covering the whole origin. */
function patronOrigen(origen) {
  return `${origen.replace(/\/+$/, '')}/*`;
}

async function leerOrigen() {
  const { [ORIGIN_KEY]: valor } = await chrome.storage.local.get(ORIGIN_KEY);
  return normalizarOrigen(valor) ?? DEFAULT_ORIGIN;
}

async function leerCola() {
  const { [QUEUE_KEY]: cola } = await chrome.storage.local.get(QUEUE_KEY);
  return Array.isArray(cola) ? cola : [];
}

async function escribirCola(cola) {
  await chrome.storage.local.set({ [QUEUE_KEY]: cola });
}

// All queue mutations go through this chain: the service worker is the only writer.
let colaChain = Promise.resolve();

function conCola(mutar) {
  const run = colaChain.then(async () => {
    const cola = await leerCola();
    const { cola: nueva, valor } = await mutar(cola);
    await escribirCola(nueva);
    await actualizarBadge();
    return valor;
  });
  colaChain = run.catch(() => {});
  return run;
}

async function actualizarBadge() {
  const cola = await leerCola();
  await chrome.action.setBadgeBackgroundColor({ color: '#4f46e5' });
  await chrome.action.setBadgeText({ text: cola.length ? String(cola.length) : '' });
}

/** Reads title/url/visible text from the tab. Requires activeTab or host access for that tab. */
async function extraerPagina(tabId) {
  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (maxTexto) => ({
      titulo: document.title || '',
      url: location.href,
      texto: (document.body?.innerText ?? '').slice(0, maxTexto),
    }),
    args: [MAX_TEXTO],
  });
  if (!result) throw new Error('This page cannot be captured.');
  return result;
}

/** Captures the tab and appends it to the pending queue. Returns the new queue length. */
async function capturarYEncolar(tabId, tituloOverride) {
  const datos = await extraerPagina(tabId);

  let url;
  try {
    url = new URL(datos.url);
  } catch {
    url = undefined;
  }
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    throw new Error('Only http(s) pages can be captured.');
  }

  const titulo =
    (typeof tituloOverride === 'string' ? tituloOverride : '').trim() ||
    datos.titulo.trim() ||
    url.toString();

  const captura = {
    id: crypto.randomUUID(),
    titulo,
    url: url.toString(),
    texto: String(datos.texto ?? '').slice(0, MAX_TEXTO),
    capturadaEn: new Date().toISOString(),
  };

  const total = await conCola(async (actual) => {
    const siguiente = [...actual, captura];
    return { cola: siguiente, valor: siguiente.length };
  });
  return total;
}

async function pestanaActiva() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function capturarPestanaActiva(titulo) {
  const tab = await pestanaActiva();
  if (!tab?.id) throw new Error('No active tab found.');
  return capturarYEncolar(tab.id, titulo);
}

/**
 * Injects bridge.js once per tab. The guard executes in the extension's isolated world,
 * which is where bridge.js sets window.__capmarkBridge, so a second injection is skipped.
 */
async function inyectarBridge(tabId) {
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => Boolean(window.__capmarkBridge),
    });
    if (result) return false;
    await chrome.scripting.executeScript({ target: { tabId }, files: ['bridge.js'] });
    return true;
  } catch {
    // Tab closed, page not injectable, or host access not granted yet.
    return false;
  }
}

function esOrigenApp(url, origen) {
  return typeof url === 'string' && url.startsWith(origen);
}

/** Injects the bridge into every open tab of the configured app origin. */
async function inyectarEnPestanasAbiertas() {
  const origen = await leerOrigen();
  const concedido = await chrome.permissions
    .contains({ origins: [patronOrigen(origen)] })
    .catch(() => false);
  if (!concedido) return;
  const pestanas = await chrome.tabs.query({ url: patronOrigen(origen) }).catch(() => []);
  await Promise.all(pestanas.map((t) => (t.id ? inyectarBridge(t.id) : undefined)));
}

async function crearMenuContextual() {
  await new Promise((resolve) => chrome.contextMenus.removeAll(resolve));
  chrome.contextMenus.create({
    id: MENU_ID,
    title: 'Send to CapMark',
    contexts: ['page'],
  });
}

chrome.runtime.onInstalled.addListener((detalles) => {
  crearMenuContextual();
  actualizarBadge();
  if (detalles.reason === 'install') inyectarEnPestanasAbiertas();
});

chrome.runtime.onStartup.addListener(() => {
  actualizarBadge();
  inyectarEnPestanasAbiertas();
});

chrome.storage.onChanged.addListener((cambios, area) => {
  if (area === 'local' && cambios[QUEUE_KEY]) actualizarBadge();
});

chrome.tabs.onUpdated.addListener(async (tabId, cambio, tab) => {
  if (cambio.status !== 'complete') return;
  const origen = await leerOrigen();
  if (esOrigenApp(tab.url, origen)) await inyectarBridge(tabId);
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    const origen = await leerOrigen();
    if (esOrigenApp(tab.url, origen)) await inyectarBridge(tabId);
  } catch {
    // Tab disappeared mid-activation.
  }
});

chrome.permissions.onAdded.addListener(() => inyectarEnPestanasAbiertas());

chrome.commands.onCommand.addListener(async (comando) => {
  if (comando !== 'capture') return;
  try {
    await capturarPestanaActiva();
  } catch (error) {
    console.warn('[capmark] capture failed:', error);
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) return;
  try {
    await capturarYEncolar(tab.id);
  } catch (error) {
    console.warn('[capmark] capture failed:', error);
  }
});

// Popup intents. The popup never touches the queue directly: one owner keeps the badge honest.
chrome.runtime.onMessage.addListener((mensaje, _remitente, responder) => {
  (async () => {
    try {
      switch (mensaje?.type) {
        case 'queue-count':
          responder({ ok: true, count: (await leerCola()).length });
          break;
        case 'page-info': {
          const tab = await pestanaActiva();
          responder({ ok: true, titulo: tab?.title ?? '', url: tab?.url ?? '' });
          break;
        }
        case 'capture':
          responder({ ok: true, count: await capturarPestanaActiva(mensaje.titulo) });
          break;
        case 'ack': {
          const ids = new Set(
            Array.isArray(mensaje.ids) ? mensaje.ids.filter((id) => typeof id === 'string') : []
          );
          await conCola(async (cola) => ({
            cola: cola.filter((captura) => !ids.has(captura.id)),
            valor: true,
          }));
          responder({ ok: true });
          break;
        }
        case 'open-app': {
          const origen = await leerOrigen();
          await chrome.tabs.create({ url: origen });
          responder({ ok: true, url: origen });
          break;
        }
        case 'refresh-injection':
          await inyectarEnPestanasAbiertas();
          responder({ ok: true });
          break;
        default:
          responder({ ok: false, error: 'Unknown message type.' });
      }
    } catch (error) {
      responder({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  })();
  return true;
});

actualizarBadge();
