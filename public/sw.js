// Luôn lấy trang mới nhất từ máy chủ, không dùng bản cũ còn lưu trong điện thoại
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(
  caches.keys().then(ks=>Promise.all(ks.filter(k=>k!=='qr-v1').map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  // bộ đọc QR nặng ~1MB: giữ trong máy để lần sau mở ngay
  if(r.method==='GET'&&u.origin===self.location.origin&&/^\/zxing\.(js|wasm)$/.test(u.pathname)){
    e.respondWith(caches.open('qr-v1').then(c=>c.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok)c.put(r,res.clone());return res}))));
    return;
  }
  if(r.mode!=='navigate'||new URL(r.url).origin!==self.location.origin)return;
  e.respondWith(fetch(r.url,{cache:'no-store',credentials:'same-origin'})
    .then(res=>res.redirected?fetch(r):res).catch(()=>fetch(r)));
});
