// Content script: cầu nối giữa trang Cambridge One (injected.js) và background.js (License Server)
(function() {
  if (window.__acwBridgeInstalled) return;
  window.__acwBridgeInstalled = true;

  // Chỉ inject vào top window
  if (window.top !== window) return;

  // Lắng nghe yêu cầu giải XML từ injected.js -> chuyển qua background.js -> License Server
  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.source !== 'ACW_INJECTED') return;
    const { reqId, type, xml } = event.data;

    if (type === 'SOLVE_XML') {
      chrome.runtime.sendMessage({ type: 'SOLVE_XML', xml }, (resp) => {
        window.postMessage({
          source: 'ACW_CONTENT',
          reqId,
          resp: resp || { ok: false, error: 'Extension không phản hồi.' }
        }, '*');
      });
    }
  });

  function injectHudScript() {
    if (document.getElementById('acw-widget') || document.getElementById('acw-disclaimer-overlay')) return;
    const s = document.createElement('script');
    s.src = chrome.runtime.getURL('injected.js');
    s.onload = () => s.remove();
    (document.head || document.documentElement).appendChild(s);
  }

  // Cho phép popup kích hoạt mở HUD ngay lập tức không cần F5
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'INJECT_NOW') {
      injectHudScript();
      sendResponse({ ok: true });
    }
  });

  // Kiểm tra đã kích hoạt key chưa rồi mới inject HUD
  chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (res) => {
    if (!res || !res.activated) return;
    injectHudScript();
  });
})();
