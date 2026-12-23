// Ejecuta los scripts reales de js/ con un DOM mínimo simulado.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const raiz = new URL("../", import.meta.url);
const leer = (r) => fs.readFileSync(new URL(r, raiz), "utf8");
const datos = (r) => JSON.parse(leer(r));
const espera = (ms = 5) => new Promise((r) => setTimeout(r, ms));

function crearElemento() {
  const clases = new Set();
  const oyentes = {};
  return {
    style: {}, dataset: {}, value: "", textContent: "", innerHTML: "", disabled: false, hijos: [],
    classList: {
      add: (...c) => c.forEach((x) => clases.add(x)),
      remove: (...c) => c.forEach((x) => clases.delete(x)),
      contains: (c) => clases.has(c),
      toggle: (c, si) => (si ? clases.add(c) : clases.delete(c))
    },
    set className(v) { clases.clear(); v.split(" ").forEach((c) => clases.add(c)); },
    addEventListener: (t, f) => (oyentes[t] ||= []).push(f),
    emitir(t, e = {}) { return Promise.all((oyentes[t] || []).map((f) => f({ preventDefault() {}, target: this, ...e }))); },
    click() { if (!this.disabled) return this.emitir("click"); },
    appendChild(h) { this.hijos.push(h); },
    append(...h) { this.hijos.push(...h); },
    replaceChildren(...h) { this.hijos = h; },
    setAttribute() {}, removeAttribute() {}, focus() {}
  };
}

function crearPagina(scripts, { ids, search = "", hostname = "localhost", extra = {} } = {}) {
  const el = {};
  const guardado = new Map();
  const doc = {
    getElementById: (id) => (ids && !ids.test(id) ? null : (el[id] ||= crearElemento())),
    createElement: crearElemento,
    querySelector: () => null,
    addEventListener: (t, f) => t === "DOMContentLoaded" && (doc.listo = f)
  };
  const ctx = vm.createContext({
    console, setTimeout, clearTimeout, URLSearchParams,
    URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
    document: doc, navigator: { onLine: true, mediaDevices: {} },
    location: { search, hostname, origin: `https://${hostname}`, pathname: "/pages/x.html", href: "" },
    addEventListener() {}, matchMedia: () => ({ matches: true }),
    sessionStorage: {
      getItem: (k) => guardado.get(k) ?? null,
      setItem: (k, v) => guardado.set(k, String(v)),
      removeItem: (k) => guardado.delete(k),
      clear: () => guardado.clear()
    },
    fetch: async (r) => ({ ok: true, json: async () => datos(r.replace("../", "")) }),
    ...extra
  });
  ctx.window = ctx;
  for (const s of scripts) vm.runInContext(leer(`js/${s}.js`), ctx);
  return { ctx, el, doc, guardado };
}

const IDS_ANALIZAR = /input-|btn-(tomar|elegir|cambiar|analizar|usar|webcam)|bloque-(subida|vista|webcam)|img-|video-|estado-analisis|resultado-red|badge-modo|texto-|barra-|fieldset|aviso-(paso2|modelo)|panel-|chk-/;
async function paginaAnalizar(clasificarHerida) {
  const p = crearPagina(["app"], {
    ids: IDS_ANALIZAR,
    extra: {
      AbortController,
      CuidaPataVision: { verificarServicio: async () => true, analizar: clasificarHerida }
    }
  });
  p.doc.listo();
  await espera();
  p.el["chk-consentimiento"].checked = true;
  p.subir = () => {
    p.el["input-galeria"].emitir("change", { target: { files: [{}] } });
    p.el["img-vista-previa"].onload();
  };
  return p;
}
const resultado = (clase) => ({ confiable: true, esSimulacion: false, clase, confianza: 0.9 });

test("P0-3: sin modelo se rechaza; la demo exige permiso explícito", async () => {
  const { ctx } = crearPagina(["calidad_imagen", "red_neuronal"], {
    extra: { document: { createElement: () => ({ getContext: () => ({
      drawImage() {},
      getImageData: (_x, _y, w, h) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => ((i >> 2) % 2 ? 200 : 40)) })
    }) }) } }
  });
  const f = ctx.CuidaPataRedNeuronal.clasificarHerida;
  const r = await f({ naturalWidth: 1 }, { claseDemo: "Rasguño", confianzaDemo: 0.85 });
  assert.equal(r.confiable, false);
  assert.equal(r.clase, null);
  assert.equal((await f({ naturalWidth: 1 }, { permitirDemo: true })).esSimulacion, true);
});

test("Modelo: solo se carga desde models/modelo/, sin buscar en el navegador", async () => {
  const rutas = [];
  const { ctx } = crearPagina(["calidad_imagen", "red_neuronal"], {
    extra: { tf: { loadLayersModel: async (r) => { rutas.push(r); throw new Error("404"); } } }
  });
  assert.equal(await ctx.CuidaPataRedNeuronal.cargarModeloHeridas(), null);
  assert.deepEqual(rutas, ["../models/modelo/model.json"]);
});

test("P0-4 y P0-5: cambiar de foto descarta el análisis y el resultado anteriores", async () => {
  const pendientes = [];
  const p = await paginaAnalizar(() => new Promise((r) => pendientes.push(r)));
  p.guardado.set("cuidapata_resultado", "{}");
  p.subir();
  assert.equal(p.guardado.has("cuidapata_resultado"), false);
  p.el["btn-cambiar-foto"].click();
  p.subir();
  assert.equal(pendientes.length, 2, "la segunda foto debe analizarse");
  pendientes[0](resultado("Quemadura"));
  await espera();
  assert.equal(p.guardado.has("cuidapata_modulo1"), false);
  assert.equal(p.el["fieldset-evaluacion"].disabled, true);
  pendientes[1](resultado("Mordedura"));
  await espera();
  assert.equal(JSON.parse(p.guardado.get("cuidapata_modulo1")).clase, "Mordedura");
  assert.equal(p.el["fieldset-evaluacion"].disabled, false);
});

test("P0-5: completar, cancelar o cambiar la foto reinicia el chat", async () => {
  const CHAT = "cuidapata_chat_historial";
  const p = await paginaAnalizar(async () => resultado("Mordedura"));
  const conversar = () => p.guardado.set(CHAT, "[1]");

  conversar();
  p.subir();
  assert.equal(p.guardado.has(CHAT), false, "cambiar");
  await espera();

  conversar();
  p.el["btn-cambiar-foto"].click();
  assert.equal(p.guardado.has(CHAT), false, "cancelar");

  const c = crearPagina(["sistema_experto", "app"], {
    ids: /input-|btn-(tomar|elegir)|form-evaluacion|estado-evaluacion/,
    extra: { FormData: class { get() { return "no"; } } }
  });
  c.doc.listo();
  c.guardado.set("cuidapata_modulo1", JSON.stringify({ clase: "Mordedura", confianza: 0.9 }));
  c.guardado.set(CHAT, "[1]");
  await c.el["form-evaluacion"].emitir("submit");
  assert.ok(c.guardado.has("cuidapata_resultado"));
  assert.equal(c.guardado.has(CHAT), false, "completar");
});

test("P0-9: una clínica demostrativa nunca ofrece ruta", () => {
  const { ctx } = crearPagina(["app"]);
  const c = { latitud: 1, longitud: 2 };
  assert.doesNotMatch(ctx.htmlComoLlegar({ ...c, esDemostrativo: true }, true), /maps\/dir/);
  assert.match(ctx.htmlComoLlegar(c, true), /maps\/dir/);
});

test("P1 y P2: la webcam habilita Analizar y no deja cámaras abiertas", async () => {
  const p = await paginaAnalizar(async () => resultado("Mordedura"));
  let abiertas = 0;
  p.ctx.navigator.mediaDevices.getUserMedia = async () => {
    await espera();
    abiertas++;
    return { getTracks: () => [{ stop: () => abiertas-- }] };
  };
  p.el["btn-usar-webcam"].click();
  p.el["btn-usar-webcam"].click();
  p.el["btn-webcam-cancelar"].click();
  await espera(30);
  assert.equal(abiertas, 0);
  p.ctx.document.createElement = () => ({ getContext: () => ({ drawImage() {} }), toBlob: (f) => f({}) });
  p.el["btn-analizar"].disabled = true;
  p.el["btn-usar-webcam"].click();
  await espera(30);
  p.el["btn-webcam-capturar"].click();
  assert.equal(p.el["btn-analizar"].disabled, false);
  assert.equal(abiertas, 0);
});

test("P0-6, P1 y P2 del chat: escapa HTML, no duplica la pregunta y conoce las clínicas", async () => {
  const p = crearPagina(["busqueda", "servicio_ia", "asistente_ia"]);
  p.guardado.set("cuidapata_ubicacion", JSON.stringify({ nombre: "Zona", latitud: -15.84, longitud: -70.02 }));
  const ia = p.ctx.CuidaPataServicioIA;
  await ia.cargarVeterinariasCercanas();
  let cuerpo;
  p.ctx.fetch = async (_u, o) => {
    if (!o.body) return { ok: true, json: async () => ({ ok: false }) };
    cuerpo = JSON.parse(o.body);
    return { ok: true, json: async () => ({ respuesta: "**a** <img src=x onerror=1>" }) };
  };
  assert.equal(await ia.verificarBackend(), false, "sin API key no debe figurar como disponible");
  p.ctx.CuidaPataAsistenteIA.inicializarAsistente();
  p.el["chat-input"].value = "hola";
  await p.el["chat-formulario"].emitir("submit");
  const html = p.el["chat-mensajes"].hijos.at(-1).innerHTML;
  assert.ok(html.includes("<strong>a</strong>") && html.includes("&lt;img") && !html.includes("<img"));
  assert.equal(cuerpo.contexto.historial.length, 0);
  assert.equal(cuerpo.contexto.veterinarias.length, 3);
  p.ctx.fetch = async () => { throw new Error("x"); };
  p.el["chat-input"].value = "otra";
  await p.el["chat-formulario"].emitir("submit");
  assert.ok(!p.guardado.get("cuidapata_chat_historial").includes("❌"));
});

test("P1: publicado sin backend configurado no apunta a localhost", async () => {
  const p = crearPagina(["servicio_ia"], { hostname: "x.github.io", extra: { fetch: () => assert.fail("no debe llamar") } });
  assert.equal(await p.ctx.CuidaPataServicioIA.verificarBackend(), false);
});

test("Reglas: casos existentes, orientaciones combinadas y respuestas ausentes", () => {
  const { ctx } = crearPagina(["sistema_experto"]);
  const base = datos("data/reglas.json");
  const evaluar = (h) => ctx.CuidaPataSistemaExperto.evaluarUrgencia(h, base);
  const casos = datos("data/casos_prueba.json");
  for (const c of casos.casosPrueba.filter((x) => x.respuestasPropietario)) {
    const r = evaluar({ tipoHerida: c.entradaModulo1.claseDemo, ...c.respuestasPropietario });
    assert.equal(r.nivelUrgencia, c.salidaEsperada.experto.nivelUrgencia, c.id);
  }
  for (const c of casos.testsExpertosDirectos) assert.equal(evaluar(c.hechos).nivelUrgencia, c.esperado.nivelUrgencia, c.id);
  assert.match(evaluar({ tipoHerida: "Quemadura", sangrado: true, decaidoONoCome: true }).orientacion, /No apliques cremas/);
  assert.equal(evaluar({ tipoHerida: "Rasguño" }).nivelUrgencia, "IR PRONTO");
});

test("P2: A* termina con coordenadas inválidas", { timeout: 3000 }, () => {
  const { ctx } = crearPagina(["busqueda"]);
  const grafo = { nodos: { A: {}, B: { lat: 1, lon: 1 } }, aristas: {} };
  assert.equal(ctx.CuidaPataBusqueda.buscarRutaAEstrella(grafo, "A", "B"), null);
});

test("P2: el mapa se recupera tras redibujarse sin conexión", async () => {
  let creados = 0;
  const enCadena = () => new Proxy({}, { get: (_t, k) => (k === "then" ? undefined : () => enCadena()) });
  const p = crearPagina(["geolocalizacion", "busqueda", "app"], {
    ids: /lista-veterinarias|select-zona-referencia|btn-obtener-gps|estado-gps$|mapa-|aviso-datos/,
    extra: { L: { map: () => (creados++, enCadena()), tileLayer: enCadena, layerGroup: enCadena, circleMarker: enCadena, marker: enCadena } }
  });
  p.doc.listo();
  await espera(20);
  const elegir = () => p.el["select-zona-referencia"].emitir("change");
  p.ctx.navigator.onLine = false;
  await elegir();
  p.ctx.navigator.onLine = true;
  await elegir();
  assert.equal(creados, 2);
  assert.ok(p.guardado.has("cuidapata_ubicacion"));
});

// --- Fase 1: cuentas, historial, interfaz común y PWA ---

const PAGINAS = ["index.html", ...fs.readdirSync(new URL("pages/", raiz)).filter((f) => f.endsWith(".html")).map((f) => `pages/${f}`)];
const textos = (n) => [n?.textContent, ...(n?.hijos || []).flatMap(textos)].filter(Boolean).join(" ");

/** Carga js/comun.js con un backend simulado y espera a que termine de pintar. */
async function paginaComun({ usuario = null, mascotas = [], tipo = "imagen", guardado = {}, falla = false } = {}) {
  const peticiones = [];
  const p = crearPagina(["servicio_ia", "comun"], {
    extra: {
      fetch: async (u, o) => {
        const ruta = new URL(u).pathname;
        peticiones.push({ ruta, ...o });
        if (falla) throw new TypeError("sin red");
        return { ok: true, json: async () => ({ usuario, mascotas, id: 1 }) };
      }
    }
  });
  Object.entries(guardado).forEach(([k, v]) => p.guardado.set(k, typeof v === "string" ? v : JSON.stringify(v)));
  p.ctx.document.getElementById("bloque-guardar").dataset.tipo = tipo;
  await p.doc.listo();
  return Object.assign(p, { peticiones });
}
const RESULTADO = {
  modulo1: { clase: "Mordedura", confianza: 0.876 },
  experto: { nivelUrgencia: "IR PRONTO", orientacion: "Acude pronto." }
};

test("Interfaz: todas las páginas comparten menú, pie, SRI y recursos existentes", () => {
  for (const p of ["login", "registro", "historial", "privacidad"]) assert.ok(PAGINAS.includes(`pages/${p}.html`), p);
  for (const f of PAGINAS) {
    const html = leer(f);
    const menu = [...html.match(/<nav[\s\S]*?<\/nav>/)[0].matchAll(/<\/i> ([^<]+)<\/a>/g)].map((m) => m[1]);
    assert.deepEqual(menu, ["CuidaPata", "Inicio", "Analizar", "Chat", "Clínicas", "Historial", "Iniciar sesión"], f);
    assert.match(html, /<footer[\s\S]*Orientación asistida por IA; no sustituye a un veterinario[\s\S]*privacidad\.html[\s\S]*<\/footer>/, f);
    for (const [etiqueta] of html.matchAll(/<(?:script|link)[^>]+https:[^>]+>/g)) assert.match(etiqueta, /integrity="sha384-[^"]{64}"/, f);
    const base = new URL(f, raiz);
    for (const [, r] of html.matchAll(/(?:href|src)="(?!https?:|#)([^"?#]+)/g)) assert.ok(fs.existsSync(new URL(r, base)), `${f} → ${r}`);
  }
});

test("Invitado: ve el aviso de que no se guarda y no puede guardar", async () => {
  for (const opciones of [{}, { falla: true }]) {
    const p = await paginaComun({ ...opciones, guardado: { cuidapata_resultado: RESULTADO, cuidapata_mascota: "7" } });
    assert.match(textos(p.el["bloque-mascota"]), /Modo invitado.*no se guarda historial/);
    assert.ok(p.el["bloque-guardar"].classList.contains("d-none"));
  }
});

test("Guardar en historial: exige mascota, envía el resultado y no lo duplica", async () => {
  const p = await paginaComun({ usuario: { nombre: "Ana", rol: "dueno" }, mascotas: [{ id: 7, nombre: "Luna" }], guardado: { cuidapata_resultado: RESULTADO } });
  assert.ok(p.el["bloque-guardar"].classList.contains("d-none"), "sin mascota elegida");
  const selector = p.el["bloque-mascota"].hijos[1];
  selector.value = "7";
  await selector.emitir("change");
  assert.ok(!p.el["bloque-guardar"].classList.contains("d-none"));
  await p.el["btn-guardar-historial"].click();
  const envio = p.peticiones.at(-1);
  assert.equal(envio.credentials, "include");
  assert.deepEqual(JSON.parse(envio.body), {
    tipo: "imagen", condicion: "Mordedura", porcentaje: 88, urgencia: "IR PRONTO", recomendacion: "Acude pronto.", mascota_id: 7
  });
  assert.equal(p.el["btn-guardar-historial"].disabled, true);
});

test("Guardar en historial: el chat guarda la última respuesta y la demo nunca se guarda", async () => {
  const sesion = { usuario: { nombre: "Ana", rol: "dueno" }, mascotas: [{ id: 7, nombre: "Luna" }] };
  const chat = [["usuario", "P1"], ["asistente", "R1"], ["usuario", "P2"], ["asistente", "**R2**"], ["usuario", "sin respuesta"]].map(([rol, texto]) => ({ rol, texto }));
  const p = await paginaComun({ ...sesion, tipo: "chat", guardado: { cuidapata_mascota: "7", cuidapata_chat_historial: chat } });
  await p.el["btn-guardar-historial"].click();
  const { condicion, recomendacion } = JSON.parse(p.peticiones.at(-1).body);
  assert.deepEqual([condicion, recomendacion], ["P2", "R2"]);

  const demo = { ...RESULTADO, modulo1: { ...RESULTADO.modulo1, esSimulacion: true } };
  const d = await paginaComun({ ...sesion, guardado: { cuidapata_mascota: "7", cuidapata_resultado: demo } });
  assert.ok(d.el["bloque-guardar"].classList.contains("d-none"));
});

test("Sesión: el backend se busca en el mismo host para que viaje la cookie", () => {
  for (const hostname of ["localhost", "127.0.0.1"]) {
    assert.equal(crearPagina(["servicio_ia"], { hostname }).ctx.CuidaPataServicioIA.obtenerBackendUrl(), `http://${hostname}:3001`);
  }
});

test("Despliegue: publicado usa su propio dominio como backend, salvo en GitHub Pages", () => {
  const url = (hostname) => crearPagina(["servicio_ia"], { hostname }).ctx.CuidaPataServicioIA.obtenerBackendUrl();
  assert.equal(url("cuidapata.up.railway.app"), "https://cuidapata.up.railway.app");
  assert.equal(url("x.github.io"), "");
});

test("Acceso: tras iniciar sesión solo se vuelve a páginas propias", async () => {
  const destino = async (search) => {
    const p = crearPagina(["servicio_ia", "comun", "acceso"], {
      search, extra: { FormData: class { *[Symbol.iterator]() {} }, fetch: async () => ({ ok: true, json: async () => ({}) }) }
    });
    p.ctx.document.getElementById("enlace-otro-acceso").getAttribute = () => "registro.html";
    Object.assign(p.ctx.document.getElementById("form-acceso"), { checkValidity: () => true, dataset: { ruta: "/api/auth/login" } });
    p.doc.listo();
    await p.el["form-acceso"].emitir("submit");
    return p.ctx.location.href;
  };
  assert.equal(await destino("?volver=chat.html"), "chat.html");
  assert.equal(await destino("?volver=https://malo.example"), "historial.html");
  assert.equal(await destino("?volver=javascript:alert(1)"), "historial.html");
});

test("PWA: manifest completo e iconos del tamaño declarado", () => {
  const m = datos("manifest.json");
  for (const k of ["name", "short_name", "start_url", "theme_color", "background_color"]) assert.ok(m[k], k);
  assert.equal(m.display, "standalone");
  assert.ok(fs.existsSync(new URL(m.start_url, raiz)));
  for (const t of [192, 512]) {
    const png = fs.readFileSync(new URL(m.icons.find((i) => i.sizes === `${t}x${t}`).src, raiz));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [t, t]);
  }
});

test("PWA: el service worker solo se registra fuera de localhost", () => {
  const registrar = (hostname) => {
    const rutas = [];
    const p = crearPagina(["servicio_ia", "comun"], {
      hostname, extra: { navigator: { serviceWorker: { register: async (r) => rutas.push(r) } }, fetch: async () => { throw new Error(); } }
    });
    p.doc.listo();
    return rutas;
  };
  assert.deepEqual(registrar("localhost"), []);
  assert.deepEqual(registrar("127.0.0.1"), []);
  assert.deepEqual(registrar("cuidapata.example"), ["../sw.js"]);
});

test("PWA: caché primero en estáticos, red primero en HTML, offline.html de respaldo y /api sin guardar", async () => {
  const BASE = "https://x.example/app/";
  const cache = new Map();
  const oyentes = {};
  const clave = (r) => (typeof r === "string" ? r : r.url);
  let red = async (r) => new Response(`red:${clave(r)}`);
  const pedidas = [];
  const traer = (r) => { pedidas.push(clave(r)); return red(r); };
  const caja = {
    addAll: (l) => Promise.all(l.map((r) => caja.add(r))),
    add: async (r) => cache.set(clave(r), await red(r)),
    put: async (r, v) => cache.set(clave(r), v)
  };
  const ctx = vm.createContext({
    URL, Response, Request, fetch: traer, console,
    caches: { open: async () => caja, keys: async () => [], match: async (r, o) => cache.get(o?.ignoreSearch ? clave(r).split("?")[0] : clave(r))?.clone() }
  });
  ctx.self = { location: { href: `${BASE}sw.js` }, addEventListener: (t, f) => (oyentes[t] = f), skipWaiting() {}, clients: { claim() {} } };
  vm.runInContext(leer("sw.js"), ctx);
  await new Promise((r) => oyentes.install({ waitUntil: (p) => p.then(r) }));
  for (const u of cache.keys()) if (u.startsWith(BASE)) assert.ok(fs.existsSync(new URL(u.slice(BASE.length), raiz)), u);
  for (const f of fs.readdirSync(new URL("js/", raiz)).filter((x) => x.endsWith(".js") && x !== "red_neuronal.js")) assert.ok(cache.has(`${BASE}js/${f}`), `falta ${f} en la precarga`);

  const pedir = async (url, mode = "cors", method = "GET") => {
    let r;
    oyentes.fetch({ request: { url, mode, method }, respondWith: (p) => (r = p) });
    return r && (await r).clone();
  };
  pedidas.length = 0;
  await pedir(`${BASE}css/estilos.css`);
  assert.deepEqual(pedidas, [], "estático desde caché");
  await pedir(`${BASE}pages/chat.html`, "navigate");
  assert.equal(pedidas.length, 1, "HTML desde la red");
  await pedir("https://api.example/api/mascotas");
  assert.ok(!cache.has("https://api.example/api/mascotas"), "los datos privados no se guardan");
  assert.equal(await pedir(`${BASE}models/modelo/model.json`), undefined);
  assert.equal(await pedir("https://api.example/api/chat", "cors", "POST"), undefined);

  red = async () => { throw new TypeError("sin red"); };
  assert.match(await (await pedir(`${BASE}pages/chat.html?x=1`, "navigate")).text(), /chat\.html/);
  assert.match(await (await pedir(`${BASE}pages/resultado.html`, "navigate")).text(), /offline\.html/);
  assert.equal((await pedir("https://api.example/api/mascotas")).status, 503);
  assert.match(leer("offline.html"), /no se pueden analizar imágenes ni usar el chat/);
});

// --- Fase 2: análisis con IA externa ---

test("IA: ninguna página carga TF.js, MobileNet ni el modelo local, y se pide consentimiento", () => {
  for (const f of PAGINAS) assert.doesNotMatch(leer(f), /tensorflow|mobilenet|red_neuronal/i, f);
  assert.match(leer("pages/analizar.html"), /id="chk-consentimiento"[\s\S]*la foto se envía a un servicio de IA externo/);
  assert.doesNotMatch(leer("pages/analizar.html"), /id="chk-consentimiento"[^>]*checked/);
});

test("IA: sin consentimiento no se envía; al marcarlo se analiza y al cancelar se aborta", async () => {
  const envios = [];
  const p = await paginaAnalizar((_img, o) => { envios.push(o); return new Promise(() => {}); });
  p.el["chk-consentimiento"].checked = false;
  p.subir();
  await p.el["btn-analizar"].click();
  assert.equal(envios.length, 0);
  assert.match(p.el["estado-analisis-foto"].textContent, /marca antes la casilla/);
  p.el["chk-consentimiento"].checked = true;
  p.el["chk-consentimiento"].emitir("change");
  assert.equal(envios.length, 1);
  assert.equal(envios[0].signal.aborted, false);
  p.el["btn-cambiar-foto"].click();
  assert.equal(envios[0].signal.aborted, true);
});

/** Ejecuta js/vision.js con una foto de calidad aceptable y la respuesta indicada del backend. */
async function vision(respuesta, opciones) {
  const llamadas = [];
  const { ctx } = crearPagina(["vision"], {
    extra: {
      CuidaPataCalidad: { evaluarCalidadImagen: () => ({ esValida: true }) },
      CuidaPataServicioIA: { obtenerBackendUrl: () => "http://x" },
      CuidaPataComun: { reducirFoto: async () => "foto", api: async (ruta) => { llamadas.push(ruta); return respuesta; } }
    }
  });
  return { r: await ctx.CuidaPataVision.analizar({ naturalWidth: 1 }, opciones), llamadas };
}

test("IA: solo una herida conocida con 60 % o más habilita las preguntas", async () => {
  const base = { condicion: "Corte", porcentaje: 60, urgencia: "rojo", urgencia_determinada: true, recomendacion: "R" };
  const { r, llamadas } = await vision(base, { zona: "patas", especie: "gato" });
  assert.deepEqual([r.confiable, r.clase, r.confianza, r.urgenciaIA], [true, "Corte", 0.6, "rojo"]);
  assert.deepEqual(llamadas, ["/api/analizar-imagen?zona=patas&especie=gato"]);
  for (const mal of [{ porcentaje: 59 }, { condicion: "Sin herida visible" }, { condicion: "Imagen No Válida" }, { condicion: "Análisis no concluyente" }]) {
    const { r: x } = await vision({ ...base, ...mal });
    assert.deepEqual([x.confiable, x.clase], [false, null], JSON.stringify(mal));
  }
  assert.equal((await vision({ ...base, urgencia: "verde", urgencia_determinada: false })).r.urgenciaIA, null);
});

test("Demo: no envía la foto y la interfaz dice que no se guarda en el historial", async () => {
  const { r, llamadas } = await vision(null, { demo: { clase: "Corte", confianza: 0.85 } });
  assert.deepEqual([r.esSimulacion, r.clase, llamadas.length], [true, "Corte", 0]);
  assert.match(leer("pages/analizar.html"), /panel-modo-demostrativo[\s\S]*no se guarda en el historial/);
  const p = await paginaAnalizar(async () => ({ confiable: true, esSimulacion: true, clase: "Corte", confianza: 0.85 }));
  p.subir();
  await espera();
  assert.match(p.el["estado-analisis-foto"].textContent, /no se guarda en el historial/);
});

test("Resultado: avisa si la IA vio más urgencia que las reglas, y se guarda su observación", async () => {
  const pintar = (urgenciaIA, nivelUrgencia) => {
    const p = crearPagina(["app"], { ids: /tarjeta-urgencia|titulo|resumen|texto-|bloque-orientacion|lista-reglas|aviso-urgencia-ia/ });
    p.ctx.document.getElementById("aviso-urgencia-ia").classList.add("d-none");
    p.guardado.set("cuidapata_resultado", JSON.stringify({ modulo1: { clase: "Corte", confianza: 0.8, urgenciaIA }, experto: { nivelUrgencia } }));
    p.ctx.inicializarPaginaResultado();
    return !p.el["aviso-urgencia-ia"].classList.contains("d-none");
  };
  assert.deepEqual(
    [pintar("rojo", "CUIDAR EN CASA"), pintar("amarillo", "CUIDAR EN CASA"), pintar("rojo", "IR YA"), pintar("verde", "CUIDAR EN CASA"), pintar(null, "CUIDAR EN CASA")],
    [true, true, false, false, false]
  );
  const conIA = { ...RESULTADO, modulo1: { ...RESULTADO.modulo1, urgenciaIA: "rojo", recomendacion: "Se ve profunda." } };
  const p = await paginaComun({ usuario: { nombre: "Ana", rol: "dueno" }, mascotas: [{ id: 7, nombre: "Luna" }], guardado: { cuidapata_mascota: "7", cuidapata_resultado: conIA } });
  await p.el["btn-guardar-historial"].click();
  assert.equal(JSON.parse(p.peticiones.at(-1).body).recomendacion, "Acude pronto.\n\nObservación de la IA sobre la foto (rojo): Se ve profunda.");
});

test("IA: si el servidor exige cuenta, el invitado lo sabe antes de subir la foto", async () => {
  const verificar = async (salud, usuario) => {
    const { ctx } = crearPagina(["vision"], {
      extra: {
        CuidaPataServicioIA: { obtenerBackendUrl: () => "http://x" },
        CuidaPataComun: { obtenerUsuario: async () => usuario },
        fetch: async () => ({ ok: true, json: async () => salud })
      }
    });
    return ctx.CuidaPataVision.verificarServicio();
  };
  const exige = { imagen: true, imagen_requiere_cuenta: true };
  assert.deepEqual(
    [await verificar(exige, null), await verificar(exige, { id: 1 }), await verificar({ imagen: true }, null), await verificar({ imagen: false }, { id: 1 })],
    ["cuenta", true, true, false]
  );
  assert.match(leer("js/app.js"), /disponible === "cuenta"\s*\? "Para analizar fotos necesitas iniciar sesión/);
});

test("Textos: la página de resultado dice qué urgencia manda y la baja avisa de lo que se conserva", () => {
  assert.match(leer("pages/resultado.html"), /el nivel lo deciden las reglas[^<]*nunca lo cambia/);
  assert.match(leer("pages/historial.html"), /id="modal-cuenta"[\s\S]*se conservarán en su historial, sin ningún dato tuyo/);
});

// --- Interfaz ---

test("Interfaz: misma barra y pie en todas las páginas, y el resultado muestra urgencia, condición y porcentaje en ese orden", () => {
  const bloque = (f, etiqueta) => leer(f).match(new RegExp(`<${etiqueta}[\\s\\S]*?</${etiqueta}>`))[0]
    .replace(/ active"| aria-current="page"/g, (x) => (x[1] === "a" && x.endsWith('active"') ? '"' : "")).replace(/\.\.\/|pages\//g, "");
  for (const etiqueta of ["nav", "footer"]) {
    for (const f of PAGINAS) assert.equal(bloque(f, etiqueta), bloque("index.html", etiqueta), `${etiqueta} de ${f}`);
  }
  const html = leer("pages/resultado.html");
  const orden = ["titulo-urgencia", "resumen-herida", "resumen-confianza", "badge-validacion-reglas", "cp-aviso-legal"].map((x) => html.indexOf(x));
  assert.ok(orden.every((x, i) => x > (orden[i - 1] ?? 0)), orden.join());
});

test("Interfaz: si falla el directorio de clínicas no queda el aviso de carga", async () => {
  const { el, doc } = crearPagina(["app"], {
    ids: /lista-veterinarias|estado-gps$|aviso-datos/,
    extra: {
      CuidaPataBusqueda: { cargarVeterinarias: async () => { throw new Error("404"); } },
      CuidaPataGeolocalizacion: {}
    }
  });
  doc.listo();
  await espera();
  assert.match(el["estado-gps"].textContent, /Error al cargar clínicas/);
  assert.match(el["lista-veterinarias"].innerHTML, /No hay clínicas para mostrar/);
  assert.ok(el["aviso-datos-clinicas"].classList.contains("d-none"));
});

// --- Mini-mapa de clínicas ---

/** Carga js/mini_mapa.js con un Leaflet simulado que anota lo que se dibuja; no pide teselas. */
async function paginaMiniMapa({ guardado = {}, fetch, leaflet = true, auto = false } = {}) {
  const mapas = [];
  const popups = [];
  const capa = { addTo: () => capa, clearLayers() { popups.length = 0; }, bindPopup: (c) => (popups.push(textos(c)), capa) };
  const L = {
    map: (id) => (mapas.push(id), { invalidateSize() {}, fitBounds() {}, remove() {} }),
    tileLayer: () => capa, layerGroup: () => capa, circleMarker: () => capa, marker: () => capa
  };
  const p = crearPagina(["busqueda", "mini_mapa"], { extra: { ...(leaflet && { L }), ...(fetch && { fetch }) } });
  p.ctx.document.head = { append: (n) => n.onerror?.() };
  Object.entries(guardado).forEach(([k, v]) => p.guardado.set(k, JSON.stringify(v)));
  p.ctx.document.getElementById("panel-mini-mapa").classList.add("d-none");
  if (auto) p.ctx.document.getElementById("bloque-mini-mapa").dataset.abrirSiUrgente = "";
  p.doc.listo();
  await espera(20);
  return Object.assign(p, { mapas, popups, abierto: () => !p.el["panel-mini-mapa"].classList.contains("d-none") });
}

test("Mini-mapa: existe en resultado y chat, y el botón lo muestra y oculta sin navegar", async () => {
  const sri = [...leer("pages/veterinarias.html").matchAll(/leaflet@[^>]*integrity="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(sri.length, 2);
  for (const hash of sri) assert.ok(leer("js/mini_mapa.js").includes(hash), "mismo SRI que veterinarias.html");
  for (const f of ["pages/resultado.html", "pages/chat.html"]) {
    const html = leer(f);
    assert.match(html, /<button type="button" id="btn-mini-mapa"[^>]*aria-expanded="false" aria-controls="panel-mini-mapa"/, f);
    assert.match(html, /id="panel-mini-mapa" class="d-none[\s\S]*id="mini-mapa-clinicas"[^>]*aria-label="Mapa de clínicas veterinarias cercanas"/, f);
    assert.doesNotMatch(html, /leaflet@/, `${f}: Leaflet no bloquea la carga`);
  }
  const p = await paginaMiniMapa();
  assert.deepEqual([p.abierto(), p.mapas.length], [false, 0], "nada se carga antes de pulsar");
  await p.el["btn-mini-mapa"].click();
  await espera(20);
  assert.deepEqual([p.abierto(), ...p.mapas], [true, "mini-mapa-clinicas"]);
  assert.ok(p.popups.length > 0 && p.popups.every((t) => /Clínica de demostración/.test(t) && !/Cómo llegar/.test(t)));
  await p.el["btn-mini-mapa"].click();
  assert.equal(p.abierto(), false);
  assert.equal(p.ctx.location.href, "");
});

test("Mini-mapa: se abre solo si conviene ir al veterinario; en el chat solo se ofrece", async () => {
  const con = (requiereVeterinaria, urgenciaIA) => ({ cuidapata_resultado: { modulo1: { urgenciaIA }, experto: { requiereVeterinaria } } });
  assert.equal((await paginaMiniMapa({ auto: true, guardado: con(true, "verde") })).abierto(), true);
  assert.equal((await paginaMiniMapa({ auto: true, guardado: con(false, "rojo") })).abierto(), true);
  assert.equal((await paginaMiniMapa({ auto: true, guardado: con(false, "verde") })).abierto(), false);
  const chat = await paginaMiniMapa({ guardado: con(true, "rojo") });
  assert.equal(chat.abierto(), false);
  const bloque = chat.el["bloque-mini-mapa"] || chat.ctx.document.getElementById("bloque-mini-mapa");
  bloque.classList.add("d-none");
  chat.ctx.CuidaPataMiniMapa.ofrecer("Limpia la zona y vigila su evolución.");
  assert.ok(bloque.classList.contains("d-none"));
  chat.ctx.CuidaPataMiniMapa.ofrecer("El nivel es IR YA: acude ahora.");
  assert.ok(!bloque.classList.contains("d-none"));
});

test("Mini-mapa: sin clínicas, sin datos o sin Leaflet muestra el estado vacío", async () => {
  const casos = [
    { fetch: async () => ({ ok: true, json: async () => ({ veterinarias: [], zonasReferencia: [] }) }) },
    { fetch: async () => { throw new TypeError("sin red"); } },
    { leaflet: false }
  ];
  for (const caso of casos) {
    const p = await paginaMiniMapa(caso);
    await p.el["btn-mini-mapa"].click();
    await espera(20);
    assert.match(textos(p.el["mini-mapa-clinicas"]), /No hay clínicas cercanas disponibles/);
    assert.equal(p.mapas.length, 0);
  }
});

test("PWA: el service worker no interviene en las teselas de OpenStreetMap", () => {
  const oyentes = {};
  const ctx = vm.createContext({ URL, self: { location: { href: "https://x.example/sw.js" }, addEventListener: (t, f) => (oyentes[t] = f) } });
  vm.runInContext(leer("sw.js"), ctx);
  oyentes.fetch({ request: { url: "https://a.tile.openstreetmap.org/14/1/1.png", mode: "cors", method: "GET" }, respondWith: () => assert.fail("no debe guardarse") });
});
