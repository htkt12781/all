// Đọc bill bằng OCR.space rồi tách trường bằng quy tắc (không dùng AI).
const num = (s) => Number(String(s).replace(/[^\d]/g, '')) || 0;
const noAccent = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const iso = (d, m, y) => { y = String(y); if (y.length === 2) y = '20' + y; return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); };
const DATE = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4}|\d{2})\b/;

export async function ocrSpace(img, media, key) {
  const form = new URLSearchParams();
  form.set('base64Image', 'data:' + media + ';base64,' + img);
  form.set('OCREngine', '2'); form.set('scale', 'true'); form.set('isTable', 'true'); form.set('detectOrientation', 'true');
  let lastErr = '';
  for (let i = 0; i < 2; i++) {
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 45000);
      const r = await fetch('https://api.ocr.space/parse/image', { method: 'POST', headers: { apikey: key, 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString(), signal: ctl.signal });
      clearTimeout(to);
      const j = await r.json().catch(() => ({}));
      if (j && j.IsErroredOnProcessing === false && Array.isArray(j.ParsedResults)) return j.ParsedResults.map((p) => p.ParsedText || '').join('\n');
      lastErr = [].concat((j && j.ErrorMessage) || []).join('; ') || ('HTTP ' + r.status);
      if (/key|limit|quota/i.test(lastErr)) break;
    } catch (e) { lastErr = String((e && e.message) || e); }
    await new Promise((ok) => setTimeout(ok, 800));
  }
  throw new Error(lastErr.slice(0, 160));
}

export function parseBill(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = { khach: '', sdt: '', ma: '', ngay_ban: '', hen_giao: '', gio_hen: '', tong_tien: 0, hang_ban: '', hang_tang: [], chua_chac: [] };
  const flat = lines.join('\n');

  const ph = flat.replace(/[\s.\-]/g, '').match(/(?:\+?84|0)(?:3|5|7|8|9)\d{8}/);
  if (ph) out.sdt = ph[0].replace(/^\+?84/, '0');

  for (let i = 0; i < lines.length; i++) {
    const n = noAccent(lines[i]);
    const m = n.match(/^(?:khach hang|ten khach(?: hang)?|ten kh|ho ten|kh|khach)\s*[:\-]\s*(.*)$/);
    if (m) {
      let v = lines[i].slice(lines[i].length - m[1].length).replace(/(?:sdt|dt|dien thoai|đt|sđt)\b.*$/i, '').replace(/[\d\s.+\-]{9,}$/, '').replace(/[\s\-–:,]+$/, '').trim();
      if (!v && lines[i + 1] && !/\d{6,}/.test(lines[i + 1])) v = lines[i + 1];
      if (v) { out.khach = v.slice(0, 120); break; }
    }
  }
  for (const l of lines) {
    const n = noAccent(l);
    const m = n.match(/(?:ma don|ma bill|so bill|so hd|ma hd|ma phieu|so phieu|so don|hoa don|bill no|so ct|ma ct)[^a-z0-9]{0,8}([a-z0-9][a-z0-9\-\/]{3,})/);
    if (m) { out.ma = m[1].toUpperCase().slice(0, 40); break; }
  }
  const dates = [];
  lines.forEach((l, idx) => { const d = l.match(DATE); if (d) dates.push({ idx, l, v: iso(d[1], d[2], d[3]) }); });
  const giaoLine = dates.find((d) => /giao|hen|nhan hang/.test(noAccent(d.l)));
  const banLine = dates.find((d) => /ngay|ban|lap|in luc|thoi gian/.test(noAccent(d.l)) && d !== giaoLine) || dates.find((d) => d !== giaoLine);
  if (banLine) out.ngay_ban = banLine.v;
  if (giaoLine) {
    out.hen_giao = giaoLine.v;
    const t = giaoLine.l.match(/(\d{1,2})[:h](\d{2})/); if (t) out.gio_hen = t[1].padStart(2, '0') + ':' + t[2];
  }

  const total = [];
  for (const l of lines) {
    const n = noAccent(l);
    if (!/tong|thanh toan|can tra|phai tra|khach tra|cong tien/.test(n) || /giam|chiet khau|tich luy|diem/.test(n)) continue;
    const nums = (l.match(/\d{1,3}(?:[.,]\d{3})+|\d{5,}/g) || []).map(num).filter((x) => x >= 1000);
    if (nums.length) total.push(Math.max.apply(null, nums));
  }
  if (total.length) out.tong_tien = Math.max.apply(null, total);

  const GIFT = /(^|\W)(tang|km|khuyen mai|qua tang|hang tang|bonus|free)(\W|$)/;
  const NOTGIFT = /pmh|phieu mua hang|voucher|giam|chiet khau|tien|e-?voucher|diem/;
  const items = [], gifts = [];
  lines.forEach((l) => {
    const n = noAccent(l);
    if (GIFT.test(n) && !NOTGIFT.test(n)) {
      let name = l.replace(/(hang tang|qua tang|khuyen mai|tang kem|tặng kèm|tặng|\bkm\b|\bfree\b|bonus)\s*[:\-]?/ig, '').replace(/\d{1,3}(?:[.,]\d{3})+\s*(?:đ|d|vnd)?/ig, '').replace(/^[\s:\-•*+]+|[\s:\-•*+]+$/g, '').trim();
      const q = l.match(/(?:x|sl\s*[:=]?|so luong\s*[:=]?)\s*(\d{1,3})\b/i) || l.match(/\b(\d{1,3})\s*(?:cai|chiec|bo|thung|hop|goi|chai|lon)\b/i);
      if (q) name = name.replace(q[0], '').trim();
      if (name.length >= 2) gifts.push({ san_pham: name.slice(0, 200), so_luong: q ? Math.max(1, Number(q[1])) : 1 });
    } else if (/\d{1,3}(?:[.,]\d{3})+/.test(l) && !GIFT.test(n) && !NOTGIFT.test(n) && !/tong|thanh toan|cong|vat|giam|chiet khau|tien mat|the |chuyen khoan|\bsdt\b|\bdt\b/.test(n)) {
      const name = l.replace(/\d{1,3}(?:[.,]\d{3})+(?:\s*(?:đ|d|vnd))?/ig, '').replace(/\s+/g, ' ').replace(/^[\d\s.\-)]+/, '').trim();
      if (name.length >= 3) items.push(name);
    }
  });
  out.hang_tang = gifts.slice(0, 30);
  out.hang_ban = items.slice(0, 6).join(', ').slice(0, 500);

  if (!out.khach) out.chua_chac.push('khach');
  if (!out.sdt) out.chua_chac.push('sdt');
  if (!out.ma) out.chua_chac.push('ma');
  if (!out.ngay_ban) out.chua_chac.push('ngay_ban');
  if (!out.tong_tien) out.chua_chac.push('tong_tien');
  if (!out.hang_ban) out.chua_chac.push('hang_ban');
  out.chua_chac.push('hang_tang');   // OCR theo quy tắc: luôn nhắc kiểm tra lại hàng tặng
  return out;
}
