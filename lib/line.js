// Webhook LINE: bot trả lại LINE_USER_ID của người nhắn để bạn điền vào cấu hình
async function verify(req, env, raw) {
  if (!env.LINE_CHANNEL_SECRET) return true; // chưa đặt thì bỏ qua kiểm tra chữ ký
  const sig = req.headers.get('x-line-signature') || '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.LINE_CHANNEL_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw));
  return btoa(String.fromCharCode(...new Uint8Array(mac))) === sig;
}
export async function handleLine(req, env) {
  const ok = () => new Response('ok');
  try {
    if (req.method !== 'POST') return ok();
    const raw = await req.text();
    if (!(await verify(req, env, raw))) return new Response('bad signature', { status: 401 });
    const body = JSON.parse(raw || '{}');
    if (env.LINE_CHANNEL_ACCESS_TOKEN) {
      await Promise.all((body.events || []).map((ev) => {
        const id = ev.source && (ev.source.userId || ev.source.groupId);
        if (!ev.replyToken || !id) return null;
        const kind = ev.source.groupId && !ev.source.userId ? 'nhóm' : 'bạn';
        return fetch('https://api.line.me/v2/bot/message/reply', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.LINE_CHANNEL_ACCESS_TOKEN }, body: JSON.stringify({ replyToken: ev.replyToken, messages: [{ type: 'text', text: 'LINE_USER_ID của ' + kind + ':\n' + id }] }) }).catch(() => {});
      }));
    }
  } catch {}
  return ok();
}
