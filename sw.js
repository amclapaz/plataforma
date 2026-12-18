// Service worker: hace la web instalable y deja la "carcasa" (HTML, CSS, JS, imágenes) disponible sin conexión.
// Estrategia pensada para no servir nunca código viejo mezclado con nuevo:
//  - HTML, CSS y JS: red primero (revalidando siempre) y la copia guardada solo si no hay conexión.
//  - Imágenes: copia guardada primero (cambian poco). Si cambias una imagen con el mismo nombre, sube VERSION.
//  - Todo lo que no sea de este mismo origen (la API de Apps Script, la librería de Google) NO se toca.
// Las partituras y el catálogo siguen necesitando conexión: se entregan con la sesión de cada persona.
const VERSION = "v2";
const CACHE = "partituras-" + VERSION;

const CARCASA = [
  "./", "index.html", "config.js", "manifest.webmanifest",
  "css/tokens.css", "css/base.css", "css/componentes.css", "css/vistas.css",
  "js/main.js", "js/util.js", "js/estado.js", "js/api.js", "js/router.js", "js/sesion.js", "js/tema.js", "js/iconos.js",
  "js/vistas/catalogo.js", "js/vistas/usuarios.js", "js/vistas/ficheros.js", "js/vistas/subir.js", "js/vistas/dividir.js", "js/pdf-partes.js",
  "img/escudo.webp"
];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(CARCASA.map(u => c.add(u)))) // si un archivo falla, los demás se guardan igual
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(claves => Promise.all(claves.filter(k => k.startsWith("partituras-") && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const esImagen = url => /\.(webp|png|jpe?g|svg|ico)$/i.test(url.pathname);

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (esImagen(url)) {
    e.respondWith(
      caches.match(req).then(guardada => guardada || fetch(req).then(res => {
        if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
        return res;
      }))
    );
    return;
  }

  e.respondWith(
    fetch(req, { cache: "no-cache" })
      .then(res => {
        if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
        return res;
      })
      .catch(() => caches.match(req).then(guardada => guardada || (req.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});
