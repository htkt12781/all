// Cầu nối thời gian thực tới https://admintnb.com/pmh/ (trình duyệt không gọi trực tiếp được vì CORS + nonce).
export const config = { runtime: 'edge' };
const BASE = 'https://admintnb.com/pmh/';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const H = { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' };
const out = (o, st, cache) => new Response(JSON.stringify(o), { status: st || 200, headers: Object.assign({}, H, { 'cache-control': cache || 'no-store' }) });

export default async function handler() {
  try {
    const pr = await fetch(BASE, { headers: { 'user-agent': UA, accept: 'text/html' }, cache: 'no-store' });
    const html = await pr.text();
    const nonce = (html.match(/data-nonce="([^"]+)"/) || [])[1];
    let ajax = (html.match(/data-ajax="([^"]+)"/) || [])[1] || 'https://admintnb.com/wp-admin/admin-ajax.php';
    ajax = ajax.replace(/&amp;/g, '&');
    if (!/^https:\/\/admintnb\.com\//.test(ajax)) ajax = 'https://admintnb.com/wp-admin/admin-ajax.php';
    if (!nonce) return out({ error: 'Không lấy được phiên từ trang PMH (HTTP ' + pr.status + ')' }, 502);
    const sc = pr.headers.get('set-cookie') || '';
    const cookie = sc ? sc.split(/,(?=\s*[A-Za-z0-9_\-]+=)/).map((c) => c.split(';')[0].trim()).join('; ') : '';
    const r = await fetch(ajax, {
      method: 'POST', cache: 'no-store',
      headers: Object.assign({ 'user-agent': UA, 'content-type': 'application/x-www-form-urlencoded', referer: BASE, origin: 'https://admintnb.com' }, cookie ? { cookie } : {}),
      body: new URLSearchParams({ action: 'tnb_pmh_stock', nonce }).toString(),
    });
    let j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok || !j || !j.success || !j.data || !Array.isArray(j.data.groups)) {
      return out({ error: 'Trang PMH không trả dữ liệu' + (j && j.data && j.data.message ? ': ' + j.data.message : '') }, 502);
    }
    const d = j.data;
    return out({
      time: String(d.time || ''), fetchedAt: Date.now(),
      groups: d.groups.map((g) => ({
        name: String(g.name || ''),
        items: (g.items || []).map((i) => ({ code: String(i.code || ''), name: String(i.name || ''), expiry: String(i.expiry || ''), expired: !!i.expired, hold: !!i.hold, stock: Number(i.stock) || 0 })),
      })),
    }, 200, 'public, s-maxage=15, stale-while-revalidate=30');
  } catch (e) {
    return out({ error: 'Không kết nối được trang PMH: ' + String((e && e.message) || e).slice(0, 120) }, 502);
  }
}
