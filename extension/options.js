// Options page: stores the CapMark app origin and requests host access for it only.
const ORIGIN_KEY = 'capmark.appOrigin';
const DEFAULT_ORIGIN = 'http://localhost:5173';
const $ = (id) => document.getElementById(id);

function normalizarOrigen(valor) {
  try {
    const url = new URL(String(valor).trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

async function cargar() {
  const { [ORIGIN_KEY]: valor } = await chrome.storage.local.get(ORIGIN_KEY);
  const origen = normalizarOrigen(valor) ?? DEFAULT_ORIGIN;
  $('origen').value = origen;
  const concedido = await chrome.permissions
    .contains({ origins: [`${origen}/*`] })
    .catch(() => false);
  $('status').textContent = concedido
    ? `Access granted for ${origen}.`
    : `Host access for ${origen} is not granted yet.`;
}

$('guardar').addEventListener('click', async () => {
  const origen = normalizarOrigen($('origen').value);
  if (!origen) {
    $('status').textContent = 'Enter a valid http(s) origin, e.g. http://localhost:5173';
    return;
  }

  $('status').textContent = 'Requesting access...';
  let concedido = false;
  try {
    // Must run inside the click gesture.
    concedido = await chrome.permissions.request({ origins: [`${origen}/*`] });
  } catch {
    concedido = false;
  }

  await chrome.storage.local.set({ [ORIGIN_KEY]: origen });
  $('origen').value = origen;
  chrome.runtime.sendMessage({ type: 'refresh-injection' }).catch(() => {});

  $('status').textContent = concedido
    ? `Saved. Access granted for ${origen}. Reload the CapMark tab if captures do not appear.`
    : `Saved ${origen}, but host access was not granted. Captures will stay queued.`;
});

cargar();
