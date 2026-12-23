/* CuidaPata — Service worker.
   Al publicar cambios en CSS, JS o iconos hay que subir VERSION: esos archivos se sirven desde la caché. */
"use strict";

const VERSION = "cuidapata-v7";
const PROPIOS = [
  "offline.html", "index.html", "manifest.json",
  "css/estilos.css", "css/chat.css",
  "js/acceso.js", "js/app.js", "js/asistente_ia.js", "js/busqueda.js", "js/calidad_imagen.js", "js/comun.js", "js/geolocalizacion.js",
  "js/historial.js", "js/mini_mapa.js", "js/pruebas.js", "js/servicio_ia.js", "js/sistema_experto.js", "js/vision.js",
  "iconos/icono-192.png", "iconos/icono-512.png",
  "iconos/mascotas/duo.webp", "iconos/mascotas/gato.webp", "iconos/mascotas/perro.webp",
  "iconos/chat-vacio.svg", "iconos/clinica.svg", "iconos/historial-vacio.svg", "iconos/huellas.svg", "iconos/no-concluyente.svg"
];
const BOOTSTRAP = [
  "https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css",
  "https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js",
  "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css"
];
const RAIZ = new URL("./", self.location.href);

self.addEventListener("install", (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // "reload" evita guardar en la versión nueva copias viejas de la caché HTTP.
    await cache.addAll(PROPIOS.map((r) => new Request(new URL(r, RAIZ), { cache: "reload" })));
    await Promise.allSettled(BOOTSTRAP.map((u) => cache.add(u)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil((async () => {
    const viejas = (await caches.keys()).filter((n) => n.startsWith("cuidapata-") && n !== VERSION);
    await Promise.all(viejas.map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/** Decide cómo atender cada petición; null la deja pasar sin intervenir. */
function estrategia(peticion) {
  if (peticion.method !== "GET") return null;
  const url = new URL(peticion.url);
  if (/\/api\//.test(url.pathname)) return "api";
  if (peticion.mode === "navigate") return url.origin === RAIZ.origin ? "html" : null;
  if (url.origin === RAIZ.origin && url.pathname.startsWith(RAIZ.pathname)) {
    return /^(css|js|iconos)\/|^manifest\.json$/.test(url.pathname.slice(RAIZ.pathname.length)) ? "estatico" : null;
  }
  return url.href.startsWith("https://cdn.jsdelivr.net/npm/bootstrap") ? "estatico" : null;
}

async function guardar(peticion, respuesta) {
  if (respuesta.ok && !respuesta.redirected) await (await caches.open(VERSION)).put(peticion, respuesta.clone());
  return respuesta;
}

async function primeroCache(peticion) {
  return (await caches.match(peticion)) || guardar(peticion, await fetch(peticion));
}

async function primeroRed(peticion) {
  let respuesta;
  try {
    respuesta = await fetch(peticion);
  } catch (_e) {
    return (await caches.match(peticion, { ignoreSearch: true })) || caches.match(new URL("offline.html", RAIZ).href);
  }
  return guardar(peticion, respuesta).catch(() => respuesta);
}

/** /api va siempre a la red y nunca se guarda: son datos privados y el equipo puede ser compartido. */
async function soloApi(peticion) {
  try {
    return await fetch(peticion);
  } catch (_e) {
    return new Response(JSON.stringify({ ok: false, error: "Sin conexión. Inténtalo de nuevo cuando tengas Internet." }), {
      status: 503, headers: { "Content-Type": "application/json" }
    });
  }
}

self.addEventListener("fetch", (evento) => {
  const atender = { api: soloApi, html: primeroRed, estatico: primeroCache }[estrategia(evento.request)];
  if (atender) evento.respondWith(atender(evento.request));
});
