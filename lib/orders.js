import { listAll, append, setCells, HEAD_DON, HEAD_TANG, STEPS, TAB_DON, TAB_TANG, colOf } from './sheets.js';
import { json, authed, todayVN, stampVN, clip } from './util.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^\d{2}:\d{2}$/;

export async function handleOrders(req, env) {
  if (req.method !== 'POST' && !authed(req, env)) return json({ error: 'Sai mã truy cập' }, 401);

  if (req.method === 'GET') {
    const { orders, gifts } = await listAll(env);
    return json({ orders, gifts, today: todayVN() });
  }
  const b = await req.json().catch(() => ({}));

  if (req.method === 'POST') {
    const khach = clip(b.khach, 120).trim(), hen = clip(b.hen_giao, 10).trim();
    if (!khach || !DATE.test(hen)) return json({ error: 'Cần có tên khách và ngày hẹn giao' }, 400);
    const { orders } = await listAll(env);
    const id = clip(b.id, 40).trim() || 'HD-' + String(Date.now()).slice(-6);
    if (orders.some((o) => o.id === id)) return json({ error: 'Mã bill ' + id + ' đã có trong danh sách' }, 400);
    const order = {
      id, khach, sdt: clip(b.sdt, 20), ngay_ban: DATE.test(b.ngay_ban || '') ? b.ngay_ban : todayVN(), hen_giao: hen,
      tong_tien: String(Number(b.tong_tien) || 0), hang_ban: clip(b.hang_ban, 500), trang_thai: 'lap_bill', tao_luc: stampVN(), giao_luc: '', gio_hen: TIME.test(b.gio_hen || '') ? b.gio_hen : '',
    };
    await append(env, TAB_DON, [HEAD_DON.map((h) => order[h])]);
    const gifts = (Array.isArray(b.hang_tang) ? b.hang_tang : []).slice(0, 30)
      .map((x) => ({ san_pham: clip(x && x.san_pham, 200).trim(), so_luong: Math.max(1, Math.min(999, Number(x && x.so_luong) || 1)) })).filter((x) => x.san_pham);
    if (gifts.length) await append(env, TAB_TANG, gifts.map((x) => [id, khach, x.san_pham, x.so_luong, 0]));
    return json({ ok: true, id });
  }

  if (req.method === 'PATCH') {
    const { orders, gifts } = await listAll(env);
    const cells = [];
    const dc = (row, name, value) => cells.push({ tab: TAB_DON, col: colOf(HEAD_DON, name), row, value });
    const gc = (row, value) => cells.push({ tab: TAB_TANG, col: colOf(HEAD_TANG, 'da_giao'), row, value });
    const o = orders.find((x) => x.id === b.id);
    switch (b.action) {
      case 'next': {
        if (!o) return json({ error: 'Không tìm thấy đơn' }, 404);
        const i = STEPS.indexOf(o.trang_thai);
        if (i >= STEPS.length - 1) return json({ error: 'Đơn đã giao xong' }, 400);
        const nx = STEPS[i + 1];
        dc(o.row, 'trang_thai', nx);
        if (nx === 'da_giao') dc(o.row, 'giao_luc', stampVN());
        break;
      }
      case 'delivered': {
        if (!o) return json({ error: 'Không tìm thấy đơn' }, 404);
        dc(o.row, 'trang_thai', 'da_giao'); dc(o.row, 'giao_luc', stampVN());
        if (b.with_gifts) gifts.filter((x) => x.id_don === o.id).forEach((x) => gc(x.row, x.so_luong));
        break;
      }
      case 'set_hen': {
        if (!o) return json({ error: 'Không tìm thấy đơn' }, 404);
        if (!DATE.test(b.hen_giao || '')) return json({ error: 'Ngày hẹn không hợp lệ' }, 400);
        dc(o.row, 'hen_giao', b.hen_giao); dc(o.row, 'gio_hen', TIME.test(b.gio_hen || '') ? b.gio_hen : '');
        break;
      }
      case 'gift_delivered': {
        const x = gifts.find((y) => y.row === Number(b.row));
        if (!x) return json({ error: 'Không tìm thấy hàng tặng' }, 404);
        gc(x.row, x.so_luong);
        break;
      }
      default: return json({ error: 'Thao tác không hợp lệ' }, 400);
    }
    await setCells(env, cells);
    return json({ ok: true });
  }
  return json({ error: 'Phương thức không hỗ trợ' }, 405);
}
