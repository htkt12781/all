// Luôn lấy trang mới nhất từ máy chủ, không dùng bản cũ còn lưu trong điện thoại
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(
  caches.keys().then(ks=>Promise.all(ks.map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.mode!=='navigate'||new URL(r.url).origin!==self.location.origin)return;
  e.respondWith(fetch(r.url,{cache:'no-store',credentials:'same-origin'})
    .then(res=>res.redirected?fetch(r):res).catch(()=>fetch(r)));
});
