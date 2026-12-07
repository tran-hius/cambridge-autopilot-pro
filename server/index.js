const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parseQtiXml } = require('./qtiParser');

const PORT = parseInt(process.env.PORT || '8787', 10);
const ADMIN_SECRET = process.env.ADMIN_SECRET || 'admin123';
const TOKEN_SECRET = process.env.TOKEN_SECRET || crypto.createHash('sha256').update(ADMIN_SECRET + ':cambridge-pro').digest('hex');
const DB_PATH = path.join(__dirname, 'keys.json');

function loadDb() {
  try {
    if (fs.existsSync(DB_PATH)) {
      return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    }
  } catch (e) {}
  return { keys: {} };
}

function saveDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

function generateLicenseKey() {
  const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CAM-${seg()}-${seg()}-${seg()}`;
}

function signToken(key, deviceId, expiresAt) {
  const payload = `${key}|${deviceId}|${expiresAt}`;
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex').slice(0, 32);
  return Buffer.from(`${payload}|${sig}`).toString('base64url');
}

function verifyLicenseAndDevice(db, key, deviceId) {
  const cleanKey = (key || '').trim().toUpperCase();
  const record = db.keys[cleanKey];
  if (!record) return { ok: false, error: 'License Key không tồn tại.' };
  if (record.revoked) return { ok: false, error: 'License Key đã bị khóa (revoked).' };
  if (record.expiresAt && Date.now() > record.expiresAt) {
    return { ok: false, error: 'License Key đã hết hạn sử dụng.' };
  }
  if (!deviceId || deviceId.length < 6) {
    return { ok: false, error: 'Thiếu mã định danh thiết bị (deviceId).' };
  }

  record.devices = Array.isArray(record.devices) ? record.devices : [];
  const maxDevices = record.maxDevices || 1;

  if (!record.devices.includes(deviceId)) {
    if (record.devices.length >= maxDevices) {
      return {
        ok: false,
        error: `Key này đã kích hoạt trên ${record.devices.length}/${maxDevices} thiết bị khác. Không thể chia sẻ!`
      };
    }
    record.devices.push(deviceId);
  }

  record.lastUsedAt = Date.now();
  return { ok: true, key: cleanKey, record };
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Secret, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (e) { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function isAdmin(req) {
  return req.headers['x-admin-secret'] === ADMIN_SECRET;
}

const ADMIN_HTML = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Cambridge Auto-Pilot — License Admin</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #0b0e17; color: #e2e8f0; padding: 28px; }
    .wrap { max-width: 980px; margin: 0 auto; }
    h1 { font-size: 20px; margin: 0 0 18px; display: flex; align-items: center; gap: 10px; }
    .badge { background: rgba(139,92,246,.2); color: #c4b5fd; border: 1px solid rgba(139,92,246,.35); padding: 2px 8px; border-radius: 999px; font-size: 11px; }
    .card { background: #121624; border: 1px solid rgba(148,163,184,.16); border-radius: 14px; padding: 16px; margin-bottom: 16px; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: end; }
    label { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; color: #94a3b8; }
    input { background: #0b0e17; border: 1px solid rgba(148,163,184,.2); color: #f8fafc; padding: 8px 10px; border-radius: 8px; font-size: 13px; }
    button { background: linear-gradient(135deg,#7c3aed,#4f46e5); color: #fff; border: none; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 12.5px; }
    button.sec { background: rgba(148,163,184,.15); color: #e2e8f0; }
    button.danger { background: rgba(244,63,94,.2); color: #fda4af; border: 1px solid rgba(244,63,94,.35); }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 8px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid rgba(148,163,184,.12); }
    th { color: #94a3b8; font-size: 11px; text-transform: uppercase; }
    code { background: rgba(139,92,246,.15); color: #ddd6fe; padding: 2px 6px; border-radius: 5px; font-family: Consolas, monospace; }
    .ok { color: #34d399; font-weight: 600; }
    .revoked { color: #fb7185; font-weight: 600; }
  </style>
</head>
<body>
<div class="wrap">
  <h1>Cambridge Auto-Pilot <span class="badge">License Admin</span></h1>
  <div class="card">
    <div class="row">
      <label>Admin Secret<input id="secret" type="password" value="admin123" /></label>
      <label>Ghi chú khách hàng<input id="note" placeholder="VD: Nguyen Van A" /></label>
      <label>Số ngày dùng<input id="days" type="number" value="30" style="width:90px" /></label>
      <label>Số máy tối đa<input id="maxDev" type="number" value="1" style="width:90px" /></label>
      <button onclick="createKey()">+ Tạo Key Mới</button>
      <button class="sec" onclick="loadKeys()">Làm mới</button>
    </div>
  </div>
  <div class="card">
    <table>
      <thead><tr><th>License Key</th><th>Khách hàng</th><th>Trạng thái</th><th>Thiết bị</th><th>Hết hạn</th><th>Lượt giải</th><th>Thao tác</th></tr></thead>
      <tbody id="tbody"></tbody>
    </table>
  </div>
</div>
<script>
const $ = id => document.getElementById(id);
async function api(path, body) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Admin-Secret': $('secret').value },
    body: body ? JSON.stringify(body) : undefined
  });
  return res.json();
}
async function createKey() {
  const r = await api('/api/admin/keys', { note: $('note').value, days: +$('days').value || 30, maxDevices: +$('maxDev').value || 1 });
  if (!r.ok) return alert(r.error || 'Lỗi');
  $('note').value = '';
  try { await navigator.clipboard.writeText(r.key); } catch(e) {}
  loadKeys();
}
async function toggleRevoke(key, revoked) {
  await api('/api/admin/keys/revoke', { key, revoked });
  loadKeys();
}
async function resetDev(key) {
  await api('/api/admin/keys/reset-device', { key });
  loadKeys();
}
async function loadKeys() {
  const r = await api('/api/admin/keys');
  if (!r.ok) return alert(r.error || 'Sai Admin Secret');
  const rows = Object.entries(r.keys || {}).reverse().map(([k, v]) => {
    const exp = v.expiresAt ? new Date(v.expiresAt).toLocaleDateString('vi-VN') : 'Vĩnh viễn';
    const expired = v.expiresAt && Date.now() > v.expiresAt;
    const st = v.revoked ? '<span class="revoked">Đã khóa</span>' : (expired ? '<span class="revoked">Hết hạn</span>' : '<span class="ok">Hoạt động</span>');
    return '<tr>' +
      '<td><code>' + k + '</code></td>' +
      '<td>' + (v.note || '-') + '</td>' +
      '<td>' + st + '</td>' +
      '<td>' + (v.devices?.length || 0) + '/' + (v.maxDevices || 1) + '</td>' +
      '<td>' + exp + '</td>' +
      '<td>' + (v.solveCount || 0) + '</td>' +
      '<td style="display:flex;gap:6px">' +
        '<button class="sec" onclick="navigator.clipboard.writeText(\\'' + k + '\\')">Copy</button>' +
        '<button class="sec" onclick="resetDev(\\'' + k + '\\')">Reset máy</button>' +
        '<button class="danger" onclick="toggleRevoke(\\'' + k + '\\',' + (!v.revoked) + ')">' + (v.revoked ? 'Mở khóa' : 'Khóa') + '</button>' +
      '</td></tr>';
  }).join('');
  $('tbody').innerHTML = rows || '<tr><td colspan="7" style="color:#64748b">Chưa có key nào.</td></tr>';
}
loadKeys();
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Secret, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    });
    return res.end();
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  try {
    if (req.method === 'GET' && url.pathname === '/admin') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(ADMIN_HTML);
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { ok: true, service: 'cambridge-autopilot-license-server' });
    }

    // CLIENT: Kích hoạt License Key
    if (req.method === 'POST' && url.pathname === '/api/activate') {
      const { key, deviceId } = await readJsonBody(req);
      const db = loadDb();
      const check = verifyLicenseAndDevice(db, key, deviceId);
      if (!check.ok) return sendJson(res, 403, { ok: false, error: check.error });

      saveDb(db);
      const token = signToken(check.key, deviceId, check.record.expiresAt || 0);
      return sendJson(res, 200, {
        ok: true,
        key: check.key,
        token,
        expiresAt: check.record.expiresAt,
        note: check.record.note || ''
      });
    }

    // CLIENT: Gửi XML lên server để parse đáp án (yêu cầu Key + Device hợp lệ)
    if (req.method === 'POST' && url.pathname === '/api/solve') {
      const { key, deviceId, xml } = await readJsonBody(req);
      const db = loadDb();
      const check = verifyLicenseAndDevice(db, key, deviceId);
      if (!check.ok) return sendJson(res, 403, { ok: false, error: check.error });

      const parsed = parseQtiXml(xml);
      check.record.solveCount = (check.record.solveCount || 0) + 1;
      saveDb(db);
      return sendJson(res, 200, { ok: true, result: parsed });
    }

    // ADMIN ROUTES
    if (url.pathname.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return sendJson(res, 401, { ok: false, error: 'Sai X-Admin-Secret.' });
      const db = loadDb();

      if (req.method === 'GET' && url.pathname === '/api/admin/keys') {
        return sendJson(res, 200, { ok: true, keys: db.keys });
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/keys') {
        const { note = '', days = 30, maxDevices = 1 } = await readJsonBody(req);
        const key = generateLicenseKey();
        db.keys[key] = {
          note,
          createdAt: Date.now(),
          expiresAt: days > 0 ? Date.now() + days * 86400 * 1000 : null,
          maxDevices: Math.max(1, parseInt(maxDevices, 10) || 1),
          devices: [],
          revoked: false,
          solveCount: 0
        };
        saveDb(db);
        return sendJson(res, 200, { ok: true, key, record: db.keys[key] });
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/keys/revoke') {
        const { key, revoked = true } = await readJsonBody(req);
        const cleanKey = (key || '').trim().toUpperCase();
        if (!db.keys[cleanKey]) return sendJson(res, 404, { ok: false, error: 'Không tìm thấy key.' });
        db.keys[cleanKey].revoked = !!revoked;
        saveDb(db);
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'POST' && url.pathname === '/api/admin/keys/reset-device') {
        const { key } = await readJsonBody(req);
        const cleanKey = (key || '').trim().toUpperCase();
        if (!db.keys[cleanKey]) return sendJson(res, 404, { ok: false, error: 'Không tìm thấy key.' });
        db.keys[cleanKey].devices = [];
        saveDb(db);
        return sendJson(res, 200, { ok: true });
      }
    }

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err.message || 'Bad Request' });
  }
});

server.listen(PORT, () => {
  console.log(`[License Server] Đang chạy tại http://localhost:${PORT}`);
  console.log(`[Admin Dashboard] Mở trình duyệt: http://localhost:${PORT}/admin (Secret: ${ADMIN_SECRET})`);
});
