const $ = id => document.getElementById(id);

function setMsg(text, isErr = false) {
  const el = $('msg');
  el.textContent = text;
  el.className = 'msg ' + (isErr ? 'err' : 'ok');
}

function refreshStatus() {
  chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (res) => {
    if (!res || !res.ok) return;
    $('serverUrl').value = res.serverUrl || 'http://localhost:8787';
    $('licenseKey').value = res.licenseKey || '';
    $('devText').textContent = res.deviceId || '-';
    $('stText').textContent = res.activated ? 'Đã kích hoạt' : 'Chưa kích hoạt';
    $('stText').style.color = res.activated ? '#34d399' : '#fb7185';
    $('expText').textContent = res.expiresAt ? new Date(res.expiresAt).toLocaleDateString('vi-VN') : (res.activated ? 'Vĩnh viễn' : '-');
    $('btnLogout').style.display = res.activated ? 'block' : 'none';
  });
}

$('btnActivate').onclick = () => {
  setMsg('Đang xác thực với server...');
  chrome.runtime.sendMessage({
    type: 'ACTIVATE_KEY',
    key: $('licenseKey').value,
    serverUrl: $('serverUrl').value
  }, (res) => {
    if (!res || !res.ok) {
      setMsg(res?.error || 'Kích hoạt thất bại.', true);
    } else {
      setMsg('Kích hoạt thành công! Đang mở tool...');
      // Gửi lệnh mở HUD ngay trên tab hiện tại (không cần F5)
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs && tabs[0] && tabs[0].id) {
          chrome.tabs.sendMessage(tabs[0].id, { type: 'INJECT_NOW' }, () => {
            if (chrome.runtime.lastError) {
              setMsg('Kích hoạt thành công! Hãy bấm F5 tải lại trang Cambridge One.');
            }
          });
        }
      });
    }
    refreshStatus();
  });
};

$('btnLogout').onclick = () => {
  chrome.runtime.sendMessage({ type: 'LOGOUT_KEY' }, () => {
    setMsg('Đã đăng xuất khỏi thiết bị này.');
    refreshStatus();
  });
};

refreshStatus();
