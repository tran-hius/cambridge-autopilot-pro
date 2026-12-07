// Background Service Worker: quản lý deviceId, License Key và proxy API về License Server
const DEFAULT_SERVER = 'http://localhost:8787';

async function getDeviceId() {
  const data = await chrome.storage.local.get(['deviceId']);
  if (data.deviceId) return data.deviceId;
  const arr = new Uint8Array(12);
  crypto.getRandomValues(arr);
  const id = 'DEV-' + Array.from(arr, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  await chrome.storage.local.set({ deviceId: id });
  return id;
}

async function getConfig() {
  const data = await chrome.storage.local.get(['licenseKey', 'serverUrl', 'expiresAt', 'activated']);
  return {
    licenseKey: data.licenseKey || '',
    serverUrl: (data.serverUrl || DEFAULT_SERVER).replace(/\/+$/, ''),
    expiresAt: data.expiresAt || null,
    activated: !!data.activated
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      const deviceId = await getDeviceId();
      const cfg = await getConfig();

      if (msg.type === 'GET_STATUS') {
        return sendResponse({ ok: true, ...cfg, deviceId });
      }

      if (msg.type === 'ACTIVATE_KEY') {
        const serverUrl = (msg.serverUrl || cfg.serverUrl || DEFAULT_SERVER).replace(/\/+$/, '');
        const key = (msg.key || '').trim().toUpperCase();
        const res = await fetch(`${serverUrl}/api/activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, deviceId })
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
          await chrome.storage.local.set({ activated: false });
          return sendResponse({ ok: false, error: json.error || 'Kích hoạt thất bại.' });
        }
        await chrome.storage.local.set({
          licenseKey: json.key,
          serverUrl,
          expiresAt: json.expiresAt || null,
          activated: true
        });
        return sendResponse({ ok: true, key: json.key, expiresAt: json.expiresAt, note: json.note });
      }

      if (msg.type === 'LOGOUT_KEY') {
        await chrome.storage.local.set({ licenseKey: '', activated: false, expiresAt: null });
        return sendResponse({ ok: true });
      }

      if (msg.type === 'SOLVE_XML') {
        if (!cfg.activated || !cfg.licenseKey) {
          return sendResponse({ ok: false, error: 'Chưa kích hoạt License Key. Bấm icon Extension để nhập Key.' });
        }
        const res = await fetch(`${cfg.serverUrl}/api/solve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: cfg.licenseKey, deviceId, xml: msg.xml })
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
          if (res.status === 403) {
            await chrome.storage.local.set({ activated: false });
          }
          return sendResponse({ ok: false, error: json.error || 'Key không hợp lệ hoặc đã bị khóa.' });
        }
        return sendResponse({ ok: true, result: json.result });
      }

      sendResponse({ ok: false, error: 'Unknown message type' });
    } catch (err) {
      sendResponse({ ok: false, error: 'Không kết nối được License Server: ' + (err.message || err) });
    }
  })();
  return true;
});
