import { json, todayVN, clip } from './util.js';
import { ocrSpace, parseBill } from './ocr.js';

const PROMPT = `Đây là ảnh một bill bán hàng. Người chụp là NGƯỜI BÁN; "khách" là bên mua.
Trích xuất và chỉ trả về MỘT đối tượng JSON theo lược đồ, không thêm chữ nào khác.
Quy tắc cho "hang_tang": CHỈ lấy sản phẩm vật lý được tặng kèm/khuyến mãi (ghi là tặng, KM, khuyến mãi, bonus, free). KHÔNG đưa vào: PMH, phiếu mua hàng, voucher, chiết khấu, giảm giá, quà bằng tiền. Nếu không có thì để mảng rỗng.
Không đoán: trường nào không thấy rõ thì để chuỗi rỗng (hoặc 0 với tổng tiền) và ghi tên trường đó vào "chua_chac" nếu đọc chưa chắc.
Ngày dạng YYYY-MM-DD, giờ 24h dạng HH:MM. Hôm nay là ${'${TODAY}'}.`;

const SCHEMA = {
  type: 'object',
  properties: {
    khach: { type: 'string', description: 'tên khách hàng' }, sdt: { type: 'string', description: 'số điện thoại khách' }, ma: { type: 'string', description: 'mã/số bill' },
    ngay_ban: { type: 'string' }, hen_giao: { type: 'string' }, gio_hen: { type: 'string' }, tong_tien: { type: 'number', description: 'tổng tiền thanh toán, VND' },
    hang_ban: { type: 'string', description: 'tóm tắt ngắn hàng bán, ví dụ 20 thùng nước suối, 10 thùng nước ngọt' },
    hang_tang: { type: 'array', items: { type: 'object', properties: { san_pham: { type: 'string' }, so_luong: { type: 'number' } }, required: ['san_pham', 'so_luong'] } },
    chua_chac: { type: 'array', items: { type: 'string' } },
  },
  required: ['khach', 'hang_tang'],
};

export async function handleScan(req, env) {
  if (req.method !== 'POST') return json({ error: 'Phương thức không hỗ trợ' }, 405);
  const ocrKey = env.OCR_API_KEY || env.OCR_KEY || '';
  if (!ocrKey && !env.GEMINI_API_KEY) return json({ error: 'Chưa cấu hình OCR_API_KEY' }, 500);
  const b = await req.json().catch(() => ({}));
  let img = String(b.image || '');
  const m = img.match(/^data:(image\/[a-z+]+);base64,/i);
  const media = m ? m[1].toLowerCase() : 'image/jpeg';
  if (m) img = img.slice(m[0].length);
  if (!img || img.length < 200) return json({ error: 'Không có ảnh' }, 400);
  if (img.length > 7_000_000) return json({ error: 'Ảnh quá lớn, hãy chụp lại gần hơn' }, 413);

  if (ocrKey) {
    let text;
    try { text = await ocrSpace(img, media, ocrKey); } catch (e) { return json({ error: 'Không đọc được bill (OCR: ' + e.message + ')' }, 502); }
    if (!text || text.trim().length < 10) return json({ error: 'Không đọc được chữ trên ảnh, hãy chụp rõ và gần hơn' }, 502);
    return json(parseBill(text));
  }

  const models = [];
  [env.GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.6-flash'].forEach((m) => { m = String(m || '').trim(); if (/^gemini-[\w.\-]+$/.test(m) && !models.includes(m)) models.push(m); });
  const payload = JSON.stringify({
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: media, data: img } }, { text: PROMPT.replace('${TODAY}', todayVN()) }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0, maxOutputTokens: 4096 },
  });
  let r = null, j = {}, lastErr = '';
  for (const model of models) {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    for (let i = 0; i < 2; i++) {
      try {
        const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 40000);
        const resp = await fetch(url, { method: 'POST', headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' }, body: payload, signal: ctl.signal });
        clearTimeout(to);
        const jj = await resp.json().catch(() => ({}));
        if (resp.ok) { r = resp; j = jj; break; }
        lastErr = model + ': ' + ((jj.error && jj.error.message) || resp.status);
        if (resp.status === 429 || resp.status >= 500) { await new Promise((ok) => setTimeout(ok, 800 * (i + 1))); continue; }
        break; // 400/403/404: thử model kế tiếp
      } catch (e) { lastErr = model + ': ' + String((e && e.message) || e); await new Promise((ok) => setTimeout(ok, 800 * (i + 1))); }
    }
    if (r) break;
  }
  if (!r) return json({ error: 'Không đọc được bill (' + lastErr.slice(0, 200) + ')' }, 502);
  let x = null;
  try {
    const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    const txt = parts.map((p) => p.text || '').join('').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    x = JSON.parse(txt);
  } catch (e) { x = null; }
  if (!x || typeof x !== 'object') return json({ error: 'Không đọc được bill' }, 502);
  return json({
    khach: clip(x.khach, 120), sdt: clip(x.sdt, 20).replace(/[^\d+]/g, ''), ma: clip(x.ma, 40), ngay_ban: clip(x.ngay_ban, 10), hen_giao: clip(x.hen_giao, 10), gio_hen: clip(x.gio_hen, 5),
    tong_tien: Math.max(0, Math.round(Number(x.tong_tien) || 0)), hang_ban: clip(x.hang_ban, 500),
    hang_tang: (Array.isArray(x.hang_tang) ? x.hang_tang : []).slice(0, 30).map((g) => ({ san_pham: clip(g.san_pham, 200), so_luong: Math.max(1, Math.round(Number(g.so_luong) || 1)) })).filter((g) => g.san_pham),
    chua_chac: Array.isArray(x.chua_chac) ? x.chua_chac.map(String).slice(0, 12) : [],
  });
}
