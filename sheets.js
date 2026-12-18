// Google Sheets qua service account (Web Crypto, không phụ thuộc thư viện)
const TAB_DON = 'Don', TAB_TANG = 'HangTang';
export const HEAD_DON = ['id', 'khach', 'sdt', 'ngay_ban', 'hen_giao', 'tong_tien', 'hang_ban', 'trang_thai', 'tao_luc', 'giao_luc', 'gio_hen'];
export const HEAD_TANG = ['id_don', 'khach', 'san_pham', 'so_luong', 'da_giao'];
export const STEPS = ['lap_bill', 'chuan_bi', 'dang_giao', 'da_giao'];
export const STEP_LABEL = { lap_bill: 'Đã lập bill', chuan_bi: 'Chuẩn bị hàng', dang_giao: 'Đang giao', da_giao: 'Đã giao' };

const sheetId = (env) => env.SHEET_ID || '1XiQ-8cHDyjMGERBkoteiRF-0Ank3l-PIW7_uuD0THpY';
let tok = null, tokExp = 0;

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));

export function normKey(raw) {
  let k = String(raw || '').trim();
  if (k.startsWith('{')) { try { k = JSON.parse(k).private_key || k; } catch {} }
  k = k.replace(/^["']+|["']+$/g, '').replace(/\\r/g, '').replace(/\\n/g, '\n').replace(/\r/g, '');
  const m = k.match(/-----BEGIN ([A-Z ]*PRIVATE KEY)-----([\s\S]*?)-----END \1-----/);
  if (!m) throw new Error('GOOGLE_PRIVATE_KEY không đúng định dạng');
  return m[2].replace(/\s+/g, '');
}

async function token(env) {
  if (tok && Date.now() < tokExp - 60000) return tok;
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ alg: 'RS256', typ: 'JWT' });
  const claim = enc({ iss: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const der = Uint8Array.from(atob(normKey(env.GOOGLE_PRIVATE_KEY)), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head + '.' + claim));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + b64url(sig) });
  const j = await r.json();
  if (!j.access_token) throw new Error('Không lấy được token Google: ' + (j.error_description || j.error || r.status));
  tok = j.access_token; tokExp = Date.now() + (j.expires_in || 3600) * 1000;
  return tok;
}

async function g(env, path, opts = {}) {
  const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + sheetId(env) + path, { ...opts, headers: { Authorization: 'Bearer ' + (await token(env)), 'Content-Type': 'application/json' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Google Sheets: ' + ((j.error && j.error.message) || r.status));
  return j;
}

const toObj = (head, row, n) => { const o = {}; head.forEach((h, i) => (o[h] = row[i] === undefined ? '' : String(row[i]))); o.row = n; return o; };

// Một lần gọi lấy cả hai tab
export async function listAll(env) {
  const j = await g(env, '/values:batchGet?majorDimension=ROWS&ranges=' + encodeURIComponent(TAB_DON + '!A2:K') + '&ranges=' + encodeURIComponent(TAB_TANG + '!A2:E'));
  const [d, t] = j.valueRanges || [];
  const orders = (d.values || []).map((r, i) => toObj(HEAD_DON, r, i + 2)).filter((o) => o.id);
  const gifts = (t.values || []).map((r, i) => toObj(HEAD_TANG, r, i + 2)).filter((x) => x.id_don);
  return { orders, gifts };
}

export async function append(env, tab, rows) {
  if (!rows.length) return;
  await g(env, '/values/' + encodeURIComponent(tab + '!A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: JSON.stringify({ values: rows }) });
}

// cells: [{tab, col:'H', row:5, value}]
export async function setCells(env, cells) {
  if (!cells.length) return;
  await g(env, '/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: cells.map((c) => ({ range: c.tab + '!' + c.col + c.row, values: [[c.value]] })) }) });
}

export async function ensureHeaders(env) {
  const j = await g(env, '/values:batchGet?ranges=' + encodeURIComponent(TAB_DON + '!A1:K1') + '&ranges=' + encodeURIComponent(TAB_TANG + '!A1:E1'));
  const need = [];
  if (!(j.valueRanges[0].values || [])[0]) need.push({ range: TAB_DON + '!A1:K1', values: [HEAD_DON] });
  if (!(j.valueRanges[1].values || [])[0]) need.push({ range: TAB_TANG + '!A1:E1', values: [HEAD_TANG] });
  if (need.length) await g(env, '/values:batchUpdate', { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: need }) });
}

export const colOf = (head, name) => String.fromCharCode(65 + head.indexOf(name));
export { TAB_DON, TAB_TANG };
