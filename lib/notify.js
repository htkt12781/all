import { listAll, ensureHeaders, STEP_LABEL } from './sheets.js';
import { json, todayVN, addDays, money, authed, cronAuthed } from './util.js';

const owed = (g) => Math.max(0, Number(g.so_luong || 0) - Number(g.da_giao || 0));
const fd = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');

export function summarize(orders, gifts, today = todayVN()) {
  const open = orders.filter((o) => o.trang_thai !== 'da_giao');
  const cmp = (o) => o.hen_giao || '9999';
  const late = open.filter((o) => o.hen_giao && o.hen_giao < today).sort((a, b) => cmp(a).localeCompare(cmp(b)));
  const due = open.filter((o) => o.hen_giao === today);
  const tomorrow = open.filter((o) => o.hen_giao === addDays(today, 1));
  const doneToday = orders.filter((o) => o.trang_thai === 'da_giao' && (o.giao_luc || '').slice(0, 10) === today);
  const owedGifts = gifts.filter((g) => owed(g) > 0);
  return { today, open, late, due, tomorrow, doneToday, owedGifts };
}

const line = (o) => '• #' + o.id + ' ' + o.khach + (o.sdt ? ' (' + o.sdt + ')' : '') + ' · ' + money(o.tong_tien) + ' · ' + (STEP_LABEL[o.trang_thai] || o.trang_thai) + (o.gio_hen ? ' · ' + o.gio_hen : '');
const giftLines = (list) => {
  const by = {};
  list.forEach((g) => (by[g.khach || g.id_don] = (by[g.khach || g.id_don] || []).concat(owed(g) + ' ' + g.san_pham)));
  return Object.keys(by).map((k) => '• ' + k + ': ' + by[k].join(', '));
};
const block = (title, arr) => (arr.length ? [title + ' (' + arr.length + ')', ...arr, ''] : []);

export function buildMorning(s) {
  const has = s.late.length + s.due.length + s.tomorrow.length + s.owedGifts.length > 0;
  const t = ['Chào buổi sáng! Việc cần lo ngày ' + fd(s.today) + ':', ''];
  t.push(...block('Trễ hẹn', s.late.map((o) => line(o) + ' · hẹn ' + fd(o.hen_giao))));
  t.push(...block('Giao hôm nay', s.due.map(line)));
  t.push(...block('Giao ngày mai', s.tomorrow.map(line)));
  t.push(...block('Hàng tặng chưa giao', giftLines(s.owedGifts)));
  return { has, text: t.join('\n').trim() };
}
export function buildEvening(s) {
  const t = ['Tổng kết cuối ngày ' + fd(s.today) + ':', 'Đã giao hôm nay: ' + s.doneToday.length + ' đơn · ' + money(s.doneToday.reduce((a, o) => a + (Number(o.tong_tien) || 0), 0)), 'Còn chưa giao: ' + s.open.length + ' đơn', ''];
  t.push(...block('Trễ hẹn', s.late.map((o) => line(o) + ' · hẹn ' + fd(o.hen_giao))));
  t.push(...block('Cần giao ngày mai', s.tomorrow.map(line)));
  t.push(...block('Hàng tặng chưa giao', giftLines(s.owedGifts)));
  return { has: true, text: t.join('\n').trim() };
}

export async function notify(env, text) {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN || !env.LINE_USER_ID) throw new Error('Thiếu LINE_CHANNEL_ACCESS_TOKEN hoặc LINE_USER_ID');
  const chunks = []; for (let i = 0; i < text.length; i += 4800) chunks.push(text.slice(i, i + 4800));
  for (const c of chunks.slice(0, 5)) {
    const r = await fetch('https://api.line.me/v2/bot/message/push', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.LINE_CHANNEL_ACCESS_TOKEN }, body: JSON.stringify({ to: env.LINE_USER_ID, messages: [{ type: 'text', text: c }] }) });
    if (!r.ok) throw new Error('LINE lỗi ' + r.status + ': ' + (await r.text()).slice(0, 200));
  }
}

export async function runJob(env, job) {
  const { orders, gifts } = await listAll(env);
  const s = summarize(orders, gifts);
  if (job === 'morning') { const m = buildMorning(s); if (m.has) await notify(env, m.text); return { sent: m.has }; }
  if (job === 'evening') { await notify(env, buildEvening(s).text); return { sent: true }; }
  if (job === 'test') { await notify(env, '[Gửi thử]\n' + buildEvening(s).text); return { sent: true }; }
  throw new Error('job không hợp lệ');
}

export async function handleCron(req, env) {
  const url = new URL(req.url);
  const job = url.searchParams.get('job') || '';
  if (!cronAuthed(req, env) && !authed(req, env)) return json({ error: 'Không có quyền' }, 401);
  if (job === 'status') {
    const names = ['APP_PASSCODE', 'GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'ANTHROPIC_API_KEY', 'LINE_CHANNEL_ACCESS_TOKEN', 'LINE_USER_ID', 'CRON_SECRET'];
    const envOk = {}; names.forEach((n) => (envOk[n] = !!env[n]));
    let sheet = 'chưa thử';
    try { await ensureHeaders(env); await listAll(env); sheet = 'ok'; } catch (e) { sheet = e.message; }
    return json({ env: envOk, sheet });
  }
  try { return json(await runJob(env, job)); } catch (e) { return json({ error: e.message }, job ? 500 : 400); }
}
