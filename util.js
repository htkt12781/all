export const VN_OFFSET = 7 * 3600000;
export const nowVN = () => new Date(Date.now() + VN_OFFSET);
export const todayVN = () => nowVN().toISOString().slice(0, 10);
export const stampVN = () => nowVN().toISOString().slice(0, 19);
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra } });
export const money = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN') + ' đ';
export function safeEq(a, b) {
  a = String(a || ''); b = String(b || '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
export const authed = (req, env) => !!env.APP_PASSCODE && safeEq(req.headers.get('x-passcode'), env.APP_PASSCODE);
export const cronAuthed = (req, env) => !!env.CRON_SECRET && safeEq(req.headers.get('authorization'), 'Bearer ' + env.CRON_SECRET);
export const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
