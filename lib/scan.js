import { json, todayVN, clip } from './util.js';

const PROMPT = `Đây là ảnh một bill bán hàng. Người chụp là NGƯỜI BÁN; "khách" là bên mua.
Trích xuất và chỉ trả về MỘT đối tượng bằng công cụ, không thêm chữ nào khác.
Quy tắc cho "hang_tang": CHỈ lấy sản phẩm vật lý được tặng kèm/khuyến mãi (ghi là tặng, KM, khuyến mãi, bonus, free). KHÔNG đưa vào: PMH, phiếu mua hàng, voucher, chiết khấu, giảm giá, quà bằng tiền. Nếu không có thì để mảng rỗng.
Không đoán: trường nào không thấy rõ thì để chuỗi rỗng (hoặc 0 với tổng tiền) và ghi tên trường đó vào "chua_chac" nếu đọc chưa chắc.
Ngày dạng YYYY-MM-DD, giờ 24h dạng HH:MM. Hôm nay là ${'${TODAY}'}.`;

const TOOL = {
  name: 'ghi_bill', description: 'Ghi lại thông tin bill',
  input_schema: {
    type: 'object',
    properties: {
      khach: { type: 'string', description: 'tên khách hàng' }, sdt: { type: 'string', description: 'số điện thoại khách' }, ma: { type: 'string', description: 'mã/số bill' },
      ngay_ban: { type: 'string' }, hen_giao: { type: 'string' }, gio_hen: { type: 'string' }, tong_tien: { type: 'number', description: 'tổng tiền thanh toán, VND' },
      hang_ban: { type: 'string', description: 'tóm tắt ngắn hàng bán, ví dụ 20 thùng nước suối, 10 thùng nước ngọt' },
      hang_tang: { type: 'array', items: { type: 'object', properties: { san_pham: { type: 'string' }, so_luong: { type: 'number' } }, required: ['san_pham', 'so_luong'] } },
      chua_chac: { type: 'array', items: { type: 'string' } },
    },
    required: ['khach', 'hang_tang'],
  },
};

export async function handleScan(req, env) {
  if (req.method !== 'POST') return json({ error: 'Phương thức không hỗ trợ' }, 405);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'Chưa cấu hình ANTHROPIC_API_KEY' }, 500);
  const b = await req.json().catch(() => ({}));
  let img = String(b.image || '');
  const m = img.match(/^data:(image\/[a-z+]+);base64,/i);
  const media = m ? m[1].toLowerCase() : 'image/jpeg';
  if (m) img = img.slice(m[0].length);
  if (!img || img.length < 200) return json({ error: 'Không có ảnh' }, 400);
  if (img.length > 7_000_000) return json({ error: 'Ảnh quá lớn, hãy chụp lại gần hơn' }, 413);

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: env.CLAUDE_MODEL || 'claude-sonnet-5-5', max_tokens: 1500, tools: [TOOL], tool_choice: { type: 'tool', name: 'ghi_bill' },
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: media, data: img } }, { type: 'text', text: PROMPT.replace('${TODAY}', todayVN()) }] }],
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: 'Không đọc được bill (' + ((j.error && j.error.message) || r.status) + ')' }, 502);
  const t = (j.content || []).find((c) => c.type === 'tool_use');
  if (!t) return json({ error: 'Không đọc được bill' }, 502);
  const x = t.input || {};
  return json({
    khach: clip(x.khach, 120), sdt: clip(x.sdt, 20).replace(/[^\d+]/g, ''), ma: clip(x.ma, 40), ngay_ban: clip(x.ngay_ban, 10), hen_giao: clip(x.hen_giao, 10), gio_hen: clip(x.gio_hen, 5),
    tong_tien: Math.max(0, Math.round(Number(x.tong_tien) || 0)), hang_ban: clip(x.hang_ban, 500),
    hang_tang: (Array.isArray(x.hang_tang) ? x.hang_tang : []).slice(0, 30).map((g) => ({ san_pham: clip(g.san_pham, 200), so_luong: Math.max(1, Math.round(Number(g.so_luong) || 1)) })).filter((g) => g.san_pham),
    chua_chac: Array.isArray(x.chua_chac) ? x.chua_chac.map(String).slice(0, 12) : [],
  });
}
