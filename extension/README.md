# CapMark Capture

MV3 extension, no build step (plain JS). The app works without it; this is an optional capture
channel that always PROPOSES and never saves on its own (S2).

## Load

1. `chrome://extensions` → enable **Developer mode** → **Load unpacked** → pick this `extension/`
   folder. Reload the extension after edits.
2. Pin the extension so the badge is visible.
3. Open **Options** and save the app origin (default `http://localhost:5173`). Saving requests host
   access for that origin only; without it the bridge cannot be injected and captures stay queued.

## Test

1. Start the app from the repo root with `pnpm run dev` (http://localhost:5173).
2. Open a manga/chapter page in another tab.
3. Capture it with any of:
   - toolbar popup: edit the title if needed → **Send to CapMark**;
   - keyboard: **Ctrl+Shift+Y** (Mac: **Command+Shift+Y**);
   - right-click on the page → **Send to CapMark**.
4. The badge shows the pending count. Open CapMark (popup button **Open CapMark**) → the
   proposal appears in the catalog header (`BandejaCapturas`); confirm it to register obra +
   source + progress, and the app acks so the queue clears. Discarding also clears it.
5. Popup checks: title prefills, `Queued: N` updates live when the queue changes, **Options**
   opens the options page, and capturing an `chrome://` page shows an error instead of queueing.

Changing the origin (e.g. a LAN IP) re-requests host access for the new origin; re-open Options to
grant it.

## Flow

popup / command / context menu → `background.js` reads the active tab (`title`, `url`, visible text
sliced to 20000) → `chrome.storage.local` key `capmark.pendientes` → `bridge.js` (injected into the
app origin when a tab loads there) posts it to the page → `escucharCapturas`
(`src/infrastructure/extension`) validates it and builds a chapter proposal → UI shows it → on
confirm, `CapturaService` registers and the app acks so the queue clears.

## Permissions

- `activeTab` — read the current page only when you invoke the extension (popup, command, menu).
- `scripting` — inject the extractor and `bridge.js`.
- `storage` — pending queue and the configured `capmark.appOrigin`.
- `contextMenus` — right-click **Send to CapMark**.
- `optional_host_permissions` (`http://*/*`, `https://*/*`) — the options page requests access for
  the configured app origin only; the background injects the bridge there.

The background service worker also exposes runtime messages used by the popup: `page-info`,
`capture`, `open-app`, `queue-count`.
