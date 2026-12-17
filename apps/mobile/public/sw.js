// offly: abre sem internet depois da primeira visita.
// Páginas: rede primeiro, cópia guardada se não houver rede.
// Ficheiros com versão no nome (_expo/, assets/, icons/): guardados para sempre.
// Pedidos a outros domínios (Supabase, PayPal) nunca passam por aqui.
// Também junta os cabeçalhos COOP/COEP às respostas do próprio site: a base de
// dados local do navegador precisa deles e o GitHub Pages não os envia.
const CACHE = 'offly-v2';
const BASE = new URL(self.registration.scope).pathname; // "/" ou "/acorde-ja/"
const STATIC = new RegExp(`^${BASE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(_expo|assets|icons)/`);

const isolate = (res) => {
  if (!res || res.status === 0 || res.type === 'opaque' || res.type === 'opaqueredirect') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // 404.html do GitHub Pages traz o app: tratar como página normal.
          const ok = res.status === 404 && (res.headers.get('content-type') || '').includes('text/html')
            ? new Response(res.body, { status: 200, headers: res.headers })
            : res;
          const copy = ok.clone();
          if (ok.ok) caches.open(CACHE).then((c) => c.put(BASE, copy));
          return isolate(ok);
        })
        .catch(() => caches.match(BASE).then((r) => (r ? isolate(r) : Response.error()))),
    );
    return;
  }

  if (STATIC.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          (hit ? Promise.resolve(hit) : fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          })).then(isolate),
      ),
    );
    return;
  }

  e.respondWith(fetch(req).then(isolate));
});
