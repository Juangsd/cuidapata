/* ============================================================================
   CuidaPata — Común a todas las páginas: sesión, selector de mascota,
   "Guardar en historial", estados visuales y registro de la PWA.
   Necesita js/servicio_ia.js, que resuelve la URL del backend.
   ============================================================================ */

"use strict";

(function (global) {
  const enPaginas = /\/pages\//.test(global.location.pathname);
  const RAIZ = enPaginas ? "../" : "";
  const PAGINAS = enPaginas ? "" : "pages/";
  const ROLES = { dueno: "Dueño", veterinario: "Veterinario", admin: "Administrador" };
  const CLAVE_MASCOTA = "cuidapata_mascota";
  const CLAVE_GUARDADO = "cuidapata_guardado";
  const porId = (id) => document.getElementById(id);

  /** Crea un elemento sin pasar nunca por innerHTML. */
  function crear(etiqueta, propiedades = {}, ...hijos) {
    const el = Object.assign(document.createElement(etiqueta), propiedades);
    el.append(...hijos.filter((h) => h !== null && h !== undefined));
    return el;
  }
  const icono = (nombre) => crear("i", { className: `bi bi-${nombre}`, ariaHidden: "true" });

  /** Estados visuales únicos de la app: "cargando", "vacio", "error", "exito" e "info". */
  function mostrarEstado(contenedor, tipo, mensaje, ...acciones) {
    if (!contenedor) return;
    contenedor.classList.remove("d-none");
    if (tipo === "cargando") {
      contenedor.replaceChildren(crear("div", { className: "cp-estado" },
        crear("div", { className: "spinner-border text-success", ariaHidden: "true" }), crear("p", { textContent: mensaje })));
    } else if (tipo === "vacio") {
      contenedor.replaceChildren(crear("div", { className: "cp-estado" }, icono("inbox"), crear("p", { textContent: mensaje }), ...acciones));
    } else {
      const [clase, nombre] = { error: ["danger", "exclamation-triangle"], exito: ["success", "check-circle"], info: ["info", "info-circle"] }[tipo];
      contenedor.replaceChildren(crear("div", { className: `alert alert-${clase} d-flex align-items-center flex-wrap gap-2 mb-0` },
        icono(nombre), crear("span", { textContent: mensaje }), ...acciones));
    }
  }

  /** Llama al backend con la cookie de sesión y convierte los fallos en mensajes legibles. */
  async function api(ruta, { metodo = "GET", cuerpo, signal } = {}) {
    const base = global.CuidaPataServicioIA.obtenerBackendUrl();
    if (!base) throw new Error("Las cuentas y el historial no están disponibles en esta versión publicada.");
    const binario = typeof Blob !== "undefined" && cuerpo instanceof Blob;
    let resp;
    try {
      resp = await fetch(base + ruta, {
        method: metodo,
        signal,
        credentials: "include",
        headers: cuerpo ? { "Content-Type": binario ? cuerpo.type : "application/json" } : {},
        body: cuerpo ? (binario ? cuerpo : JSON.stringify(cuerpo)) : undefined
      });
    } catch (_e) {
      throw new Error("No hay conexión con el servidor. Inténtalo de nuevo en un momento.");
    }
    const datos = await resp.json().catch(() => ({}));
    if (!resp.ok) throw Object.assign(new Error(datos.error || `Error del servidor (${resp.status}).`), { codigo: resp.status });
    return datos;
  }

  /** Reduce una foto antes de subirla; al redibujarla también se pierden los metadatos (GPS). */
  async function reducirFoto(origen, lado) {
    let mapa;
    try {
      mapa = await createImageBitmap(origen);
    } catch (_e) {
      throw new Error("No se pudo leer la foto. Prueba con otra imagen JPG, PNG o WebP.");
    }
    const escala = Math.min(1, lado / Math.max(mapa.width, mapa.height));
    const lienzo = crear("canvas", { width: Math.max(1, Math.round(mapa.width * escala)), height: Math.max(1, Math.round(mapa.height * escala)) });
    const ctx = lienzo.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
    return new Promise((r) => lienzo.toBlob(r, "image/jpeg", 0.85));
  }

  let consultaSesion = null;
  /** Usuario con sesión o null si es invitado (también si el backend no responde). */
  function obtenerUsuario() {
    consultaSesion ||= global.CuidaPataServicioIA.obtenerBackendUrl()
      ? api("/api/auth/yo").then((d) => d.usuario || null, () => null)
      : Promise.resolve(null);
    return consultaSesion;
  }

  async function cerrarSesion() {
    await api("/api/auth/logout", { metodo: "POST" });
    // En un equipo compartido no debe quedar nada de la sesión anterior.
    sessionStorage.clear();
    global.location.href = `${RAIZ}index.html`;
  }

  function pintarSesion(usuario) {
    const hueco = porId("nav-sesion");
    if (!hueco || !usuario) return;
    const salir = crear("button", { type: "button", className: "dropdown-item" }, icono("box-arrow-right"), " Cerrar sesión");
    salir.addEventListener("click", () => cerrarSesion().catch((e) => { salir.textContent = e.message; }));
    const boton = crear("button", { type: "button", className: "nav-link dropdown-toggle" }, icono("person-circle"), ` ${usuario.nombre}`);
    boton.setAttribute("data-bs-toggle", "dropdown");
    boton.setAttribute("aria-expanded", "false");
    hueco.className = "nav-item dropdown";
    hueco.replaceChildren(boton, crear("ul", { className: "dropdown-menu dropdown-menu-end" },
      crear("li", {}, crear("span", { className: "dropdown-item-text small text-muted", textContent: `${usuario.email} · ${ROLES[usuario.rol]}` })),
      crear("li", {}, crear("a", { className: "dropdown-item", href: `${PAGINAS}historial.html` }, icono("clock-history"), " Mascotas e historial")),
      crear("li", {}, salir)));
  }

  const paginaActual = () => global.location.pathname.split("/").pop();
  const enlaceLogin = () => crear("a", {
    className: "alert-link", href: `${PAGINAS}login.html?volver=${encodeURIComponent(paginaActual())}`, textContent: "Inicia sesión"
  });
  const mascotaElegida = () => Number(sessionStorage.getItem(CLAVE_MASCOTA)) || null;

  /** Muestra el selector con sesión, o el aviso de modo invitado sin ella. */
  async function prepararMascota(usuario) {
    const bloque = porId("bloque-mascota");
    if (!bloque) return;
    if (!usuario) {
      mostrarEstado(bloque, "info", "Modo invitado: no se guarda historial.", enlaceLogin());
      return;
    }
    mostrarEstado(bloque, "cargando", "Cargando tus mascotas…");
    try {
      const { mascotas } = await api("/api/mascotas");
      if (!mascotas.length) {
        sessionStorage.removeItem(CLAVE_MASCOTA);
        const enlace = crear("a", { className: "alert-link", href: `${PAGINAS}historial.html`, textContent: "Ir a mascotas" });
        mostrarEstado(bloque, "info", usuario.rol === "veterinario"
          ? "Todavía no tienes mascotas vinculadas." : "Registra una mascota para guardar el historial.", enlace);
        return;
      }
      const selector = crear("select", { id: "select-mascota", className: "form-select" },
        crear("option", { value: "", textContent: "Sin mascota (no se guarda)" }),
        ...mascotas.map((m) => crear("option", { value: String(m.id), textContent: m.nombre })));
      selector.value = mascotas.some((m) => m.id === mascotaElegida()) ? String(mascotaElegida()) : "";
      const recordar = () => {
        if (selector.value) sessionStorage.setItem(CLAVE_MASCOTA, selector.value);
        else sessionStorage.removeItem(CLAVE_MASCOTA);
        actualizarGuardado();
      };
      selector.addEventListener("change", recordar);
      bloque.replaceChildren(crear("label", { className: "form-label fw-semibold", htmlFor: "select-mascota" }, icono("heart"), " ¿Para qué mascota es?"), selector);
      recordar();
    } catch (error) {
      mostrarEstado(bloque, "error", error.message);
    }
  }

  const leer = (clave) => {
    try { return JSON.parse(sessionStorage.getItem(clave)); } catch (_e) { return null; }
  };

  /** Consulta que se guardaría ahora mismo, o null si todavía no hay nada que guardar. */
  function consultaActual(tipo) {
    const resultado = leer("cuidapata_resultado");
    if (tipo === "imagen") {
      if (!resultado?.modulo1 || !resultado.experto || resultado.modulo1.esSimulacion) return null;
      return {
        tipo,
        condicion: resultado.modulo1.clase,
        porcentaje: Math.round(resultado.modulo1.confianza * 100),
        urgencia: resultado.experto.nivelUrgencia,
        recomendacion: resultado.modulo1.recomendacion
          ? `${resultado.experto.orientacion}\n\nObservación de la IA sobre la foto${resultado.modulo1.urgenciaIA ? ` (${resultado.modulo1.urgenciaIA})` : ""}: ${resultado.modulo1.recomendacion}`
          : resultado.experto.orientacion
      };
    }
    const mensajes = leer("cuidapata_chat_historial") || [];
    const respuesta = mensajes.findLastIndex((m) => m.rol === "asistente");
    const pregunta = mensajes.slice(0, Math.max(respuesta, 0)).findLast((m) => m.rol === "usuario");
    if (!pregunta) return null;
    return { tipo, condicion: pregunta.texto, urgencia: resultado?.experto?.nivelUrgencia, recomendacion: mensajes[respuesta].texto.replaceAll("**", "") };
  }

  const huella = (consulta) => JSON.stringify([mascotaElegida(), consulta]);

  /** El botón solo aparece con sesión, mascota elegida y algo que guardar. */
  function actualizarGuardado() {
    const bloque = porId("bloque-guardar");
    if (!bloque) return;
    const consulta = consultaActual(bloque.dataset.tipo);
    const visible = Boolean(sesionActiva && mascotaElegida() && consulta);
    bloque.classList.toggle("d-none", !visible);
    if (!visible) return;
    const guardada = sessionStorage.getItem(CLAVE_GUARDADO) === huella(consulta);
    porId("btn-guardar-historial").disabled = guardada;
    if (!guardada) porId("estado-guardar").replaceChildren();
  }

  async function guardarEnHistorial() {
    const bloque = porId("bloque-guardar");
    const boton = porId("btn-guardar-historial");
    const estado = porId("estado-guardar");
    const consulta = consultaActual(bloque.dataset.tipo);
    if (!consulta) return;
    const marca = huella(consulta);
    boton.disabled = true;
    mostrarEstado(estado, "cargando", "Guardando…");
    try {
      await api("/api/consultas", { metodo: "POST", cuerpo: { ...consulta, mascota_id: mascotaElegida() } });
      sessionStorage.setItem(CLAVE_GUARDADO, marca);
      mostrarEstado(estado, "exito", "Guardado en el historial.",
        crear("a", { className: "alert-link", href: `${PAGINAS}historial.html`, textContent: "Ver historial" }));
    } catch (error) {
      boton.disabled = false;
      mostrarEstado(estado, "error", error.message);
    }
  }

  let sesionActiva = false;

  function registrarServiceWorker() {
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(global.location.hostname);
    if (!local && global.navigator.serviceWorker) {
      global.navigator.serviceWorker.register(`${RAIZ}sw.js`).catch((e) => console.warn("PWA no disponible:", e.message));
    }
  }

  global.CuidaPataComun = { api, crear, icono, mostrarEstado, obtenerUsuario, actualizarGuardado, reducirFoto, CLAVE_MASCOTA };

  document.addEventListener("DOMContentLoaded", async () => {
    registrarServiceWorker();
    porId("btn-guardar-historial")?.addEventListener("click", guardarEnHistorial);
    const usuario = await obtenerUsuario();
    sesionActiva = Boolean(usuario);
    pintarSesion(usuario);
    await prepararMascota(usuario);
    actualizarGuardado();
  });
})(window);
