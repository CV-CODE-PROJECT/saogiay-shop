const VERSION='53493fd37622fd343c69';
const FILES=[["/","sha256-FZz4rSg8r+W1IHhlWIjXWWZinMnijrSEedUhhsNfvMk="],["/apple-touch-icon.png","sha256-4PaGdyphv9VBceqLYSd1v8J+h2Cvd2MwqAL3IJV6lVs="],["/art/bluebook.webp","sha256-gISVTpuVxcPIt/VW7xQVnzE29wrKT4m4vT8t6WFF/zw="],["/art/book.webp","sha256-kfcH9Jn4Uz2OoRVcIcdj57LicTTbBxBKEJryKcdCS2o="],["/art/carton.webp","sha256-LpM7g/jebUTTCyhxaZk/y5E4rgVdMDd8Ad/fPAV1BMU="],["/art/clip.webp","sha256-xwH0f7yIvdpyVHjf1cth98FRojr2hH8FR3WRWX9faI4="],["/art/clips.webp","sha256-8xAdaSBvSX8nqxxylEJAhLkkcwWA/9qe/BufYpMEh0Q="],["/art/colors.webp","sha256-Kd6Ucw914+J7yyzve2rZS70jYHD/XjI82OWvAzxqsy0="],["/art/eraser.webp","sha256-7piWknHeXRpQB+xt6VHcj2EV90atapBboKFyHqRAnXk="],["/art/folder.webp","sha256-05/3Qcgqma74HruwzMbNosfOtJuVGKDGYqinIGHECFo="],["/art/marker.webp","sha256-6bq3CxM9g7bO5JFpzryYyGNi8T3IpSyCVkm6JugCpW8="],["/art/paper.webp","sha256-uOMHZkOGzueymHKhWX5XyDaBvem63fez9iwPpDfKCSc="],["/art/pen.webp","sha256-yCuRUGpvAZhi4y+EgsrGwFDuaZQtB2hUF/UvhtR3R+Q="],["/art/pencil.webp","sha256-h1Lr2OkXTVK/RqvtMpy1HehYKo3s302GTUfkNk8ravo="],["/art/pinkclip.webp","sha256-is2bV2wZ2CftsuPoEaX98FNfAfShAeCUXfrZaZowDrw="],["/art/ruler.webp","sha256-sx25n1qyS6Uo45fE4iwYo2OHMnyQ0jiK0pj+KBCyeTM="],["/art/scissors.webp","sha256-LaLB1HbD90tY1k6dBpmObj4gvmf7Z0mvaZuB5fg3dC0="],["/art/sticky.webp","sha256-0HwoSdqDdchVo0iagAXqJ2AIVqXIAKW2SqzqQsnAyqo="],["/art/tape.webp","sha256-epP1Ito9sMXfA1/ejwx4K3JohjmdMJbyCCLf7mEeLo8="],["/assets/index-CCYJ-3po.js","sha256-AY+m3SGIV2EjrrAFMzuTV2mDDi7XF4+Cloa7iZSHV5g="],["/assets/index-DHxfg3Wb.css","sha256-kLZJV4wFMzkBl1W/NAcy/Qwupo3+9/HGri2dRkscLd0="],["/assets/inter-cyrillic-ext-wght-normal-BG0jYTdU.woff2","sha256-ct+YKLH0+RiDYBcaY6TXmcS7uQybtKoHg+wPY59IpXg="],["/assets/inter-cyrillic-wght-normal-D0yUc97B.woff2","sha256-DVF05T/Q9opSG9qYA6r4oK0iPzCTwsen/DyeJhsvR+k="],["/assets/inter-extra-wght-normal-DV7v7bcN.woff2","sha256-YMzWU0XFtddwmWMgFSCiB2v0IDZUtwxf+0G7nGMabOw="],["/assets/inter-greek-ext-wght-normal-C3crNfvN.woff2","sha256-xv5t8u4IvNjHnixQ25ZfA9zxKmOkkjNAKiqKa9/OT1c="],["/assets/inter-greek-wght-normal-BtSaepdR.woff2","sha256-guWKjdXtNn9Epo1WnKWx2/iCmIGm8sr5RZYe7dWSE8E="],["/assets/inter-latin-ext-wght-normal-DZcvxkTI.woff2","sha256-lKmNBq253sIE/dPpO19DWJWSl9Z1fGZDpIt4Ducf/ks="],["/assets/inter-latin-wght-normal-CYcOjjCb.woff2","sha256-VH4gCE3Yx5CBDtnVESUzCHY+GEPq9wH8shGebzFwdPw="],["/assets/inter-vietnamese-wght-normal-BnELliOh.woff2","sha256-MPDkoVid3k78TEOQ/lZWUrQBOp7iH/8oRZrFcpVeAmI="],["/assets/saogiay_web_bg-exyBLHuE.wasm","sha256-Tc48g6unVO8FA6/7X/ue1BhuD6aYwxh6TzhS48h6bGc="],["/favicon.svg","sha256-We+8FcAp9o9sBsHY3RltOwoCMY1YrqemUfmmgTgLyA4="],["/icon-192.png","sha256-l72rzmAgOeoSyBXMc2HaFMTsHoOze/kvgZdAKsmIZr4="],["/icon-512.png","sha256-9FQuZlo7tK3JoEOt5mzjjs14OA1OjknE0KSGx0Epv7k="],["/icons.svg","sha256-EJH9gb7E+Sf24p0KsIJWy6TNWkKvFBF6LKVPbFQaw4U="],["/manifest.webmanifest","sha256-a07AOZybMQ+60AkDsNpbkAMM9B0/mLj6190GZIY4Lgw="],["/maskable-512.png","sha256-w9Y2K9Ubuq7nb2P9UJfr4g2/e8U+mY+H+Hf3ZcZU84c="]];
// VERSION and FILES are supplied at build time. No runtime cache of API
// responses, requests with query parameters, user files or inventory data.
const PREFIX = 'sao-giay-shell-';
const CACHE = PREFIX + VERSION;
const STATIC = new Set(FILES.map(([path]) => path));

self.addEventListener('install', (event) => {
  // All-or-nothing installation. Verify exact bytes even if another release
  // is deployed in the middle of this install or a login page is returned.
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(
        FILES.map(
          ([path, integrity]) =>
            new Request(path, {
              integrity,
              credentials: 'omit',
              redirect: 'error',
              cache: 'reload',
              mode: 'same-origin',
            }),
        ),
      ),
    ),
  );
});

self.addEventListener('activate', (event) => {
  // Let the previous release finish any open work before taking control.
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (
    request.method !== 'GET' ||
    request.headers.has('authorization') ||
    request.headers.has('range')
  )
    return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.search) return;
  const key = url.pathname === '/index.html' ? '/' : url.pathname;
  if (!STATIC.has(key)) return;
  if (key === '/') {
    if (request.mode !== 'navigate') return;
    event.respondWith(
      fetch(request).catch(async (error) => {
        const page = await caches.match('/', { cacheName: CACHE });
        if (!page) throw error;
        return page;
      }),
    );
  } else {
    event.respondWith(caches.match(key, { cacheName: CACHE }).then((hit) => hit || fetch(request)));
  }
});
