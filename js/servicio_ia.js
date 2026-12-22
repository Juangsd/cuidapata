/* ============================================================================
   CuidaPata — Servicio IA: comunicación con backend LLM (Etapa 8)
   ----------------------------------------------------------------------------
   Responsabilidades:
   1. Enviar mensajes al backend propio (que protege la API key).
   2. Incluir contexto de los 3 módulos (análisis de imagen, Sistema Experto, Búsqueda).
   3. Manejar historial de conversación.
   4. Gestión de errores y estados de carga.
   ============================================================================ */

"use strict";

(function (global) {
  // Publicado, el backend sirve también esta página (mismo dominio). Si está en otro sitio, manda
  // <meta name="cuidapata-backend" content="https://...">. GitHub Pages no tiene backend.
  function resolverBackendUrl() {
    const meta = global.document?.querySelector('meta[name="cuidapata-backend"]')?.content?.trim();
    if (meta) return meta.replace(/\/$/, "");
    const host = global.location?.hostname;
    // Mismo nombre de host que la página: si no, el navegador no enviaría la cookie de sesión.
    if (host === "localhost" || host === "127.0.0.1") return `http://${host}:3001`;
    return !host || host.endsWith(".github.io") ? "" : global.location.origin;
  }

  let backendUrl = resolverBackendUrl();
  let veterinariasCercanas = null;
  let origenUbicacion = "";

  /**
   * Configura la URL del backend (útil para producción).
   * @param {string} url - Base URL del backend (ej. "https://api.cuidapata.com")
   */
  function configurarBackend(url) {
    backendUrl = url.replace(/\/$/, "");
  }

  /**
   * Verifica si el backend está disponible.
   * @returns {Promise<boolean>}
   */
  async function verificarBackend() {
    if (!backendUrl) return false;
    try {
      const resp = await fetch(`${backendUrl}/api/health`, {
        method: "GET",
        cache: "no-store"
      });
      return resp.ok && (await resp.json()).ok === true;
    } catch (_e) {
      return false;
    }
  }

  /**
   * Envía un mensaje al asistente IA con el contexto del sistema.
   *
   * @param {Object} params
   * @param {string} params.mensaje - Texto del usuario.
   * @param {Object} [params.contexto] - Datos de los 3 módulos + historial.
   * @param {Object} [params.contexto.modulo1] - { clase, confianza, esSimulacion }
   * @param {Object} [params.contexto.experto] - { nivelUrgencia, reglasActivadas, explicacion, orientacion, requiereVeterinaria }
   * @param {Array} [params.contexto.veterinarias] - [{ nombre, direccion, distanciaKm, telefono }...]
   * @param {Array} [params.contexto.historial] - [{ rol: "usuario"|"asistente", texto }...]
   * @returns {Promise<{ respuesta: string }>}
   */
  async function enviarMensaje({ mensaje, contexto = {} }) {
    if (!backendUrl) {
      throw new Error("El asistente no está disponible en esta versión publicada.");
    }
    const resp = await fetch(`${backendUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mensaje, contexto })
    });

    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
      throw new Error(err.error || `Error del servidor (${resp.status})`);
    }

    return resp.json();
  }

  /**
   * Prepara las 3 clínicas más cercanas a la última ubicación obtenida o elegida (si existe).
   */
  async function cargarVeterinariasCercanas() {
    try {
      const ubicacion = JSON.parse(sessionStorage.getItem("cuidapata_ubicacion"));
      if (!ubicacion || !global.CuidaPataBusqueda) return;
      const datos = await global.CuidaPataBusqueda.cargarVeterinarias();
      veterinariasCercanas = global.CuidaPataBusqueda
        .ordenarVeterinariasPorCercania(ubicacion, datos.veterinarias, 3)
        .map(({ nombre, direccion, telefono, distanciaKm, esDemostrativo }) => ({
          nombre, direccion, telefono, distanciaKm, esDemostrativo
        }));
      origenUbicacion = ubicacion.nombre || "ubicación GPS";
    } catch (_e) { /* el chat funciona sin clínicas */ }
  }

  /**
   * Construye el objeto de contexto a partir del estado actual de la app.
   * Lee sessionStorage y datos en memoria de los otros módulos.
   */
  function construirContexto() {
    const ctx = {};

    // Módulo 1: análisis de imagen
    try {
      const m1 = sessionStorage.getItem("cuidapata_modulo1");
      if (m1) {
        const parsed = JSON.parse(m1);
        ctx.modulo1 = {
          clase: parsed.clase,
          confianza: parsed.confianza,
          esSimulacion: parsed.esSimulacion
        };
      }
    } catch (_e) { /* ignorar */ }

    // Módulo 2: Sistema Experto
    try {
      const res = sessionStorage.getItem("cuidapata_resultado");
      if (res) {
        const parsed = JSON.parse(res);
        if (parsed.experto) {
          // La clase debe ser la misma con la que se calculó esta urgencia.
          ctx.modulo1 = parsed.modulo1;
          ctx.experto = {
            nivelUrgencia: parsed.experto.nivelUrgencia,
            reglasActivadas: parsed.experto.idsReglasActivadas || [],
            explicacion: parsed.experto.explicacion,
            orientacion: parsed.experto.orientacion,
            requiereVeterinaria: parsed.experto.requiereVeterinaria
          };
        }
      }
    } catch (_e) { /* ignorar */ }

    // Módulo 3: Veterinarias (requiere cargarVeterinariasCercanas)
    if (veterinariasCercanas) {
      ctx.veterinarias = veterinariasCercanas;
      ctx.origenUbicacion = origenUbicacion;
    }

    return ctx;
  }

  global.CuidaPataServicioIA = {
    configurarBackend,
    obtenerBackendUrl: () => backendUrl,
    verificarBackend,
    enviarMensaje,
    cargarVeterinariasCercanas,
    construirContexto
  };
})(typeof window !== "undefined" ? window : globalThis);