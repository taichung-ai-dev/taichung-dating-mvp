/* CircleMatch PWA Service Worker
   v2（數發部長）— 修正隱藏真兇：舊版把「所有 GET（含 Supabase 動態 API 回應）」都做了快取優先，
   導致曾造訪過的裝置永遠回舊資料（S. G. / 看不到 Maya 對話）。

   四大鐵律：
   1) 跨域請求（url.origin !== self.location.origin，即所有 Supabase 雲端查詢）→ 一律走網路，絕不寫入快取。
   2) 路徑含 /rest/、/auth/、/storage/（PostgREST / GoTrue / Storage API）→ 一律走網路，絕不寫入快取。
   3) HTML 導航與 .js/.html/.mjs → 網路優先（Network-First），每次推送秒速生效；離線時回退快取。
   4) 其餘「同源靜態資源」（圖片、圖示、manifest、字型）才用快取優先，維持離線可用。
*/
const CACHE = 'circle-match-v18';
const API_RE = /\/(?:rest|auth|storage|realtime)\//;

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        // 自動刪除所有非當前的舊快取（含 circle-match-v1）
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;

  // 非 GET（POST / PATCH / DELETE 等寫入）絕不介入
  if (req.method !== 'GET') { return; }

  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  // 鐵律 1：跨域（含所有 Supabase 雲端查詢）→ 直接走網路，絕不寫入快取
  if (url.origin !== self.location.origin) { return; }

  // 鐵律 2：API 路徑 → 直接走網路，絕不寫入快取
  if (API_RE.test(url.pathname)) { return; }

  // 鐵律 3：HTML 導航 / .js / .html / .mjs → 網路優先，確保推送秒速生效
  const isDoc = req.mode === 'navigate' || req.destination === 'document';
  const isCode = /\.(?:js|mjs|html?)$/i.test(url.pathname);
  if (isDoc || isCode) {
    event.respondWith(
      fetch(req, { cache: 'no-store' }).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
    );
    return;
  }

  // 鐵律 4：其餘同源靜態資源 → 快取優先，離線可用
  event.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => hit))
  );
});
