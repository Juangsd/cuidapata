/* ============================================================================
   CuidaPata — Módulo 1: análisis de la foto con IA (Gemini, vía backend propio)
   La foto se revisa en el navegador, se reduce y solo entonces se envía.
   El modelo local anterior queda como anexo: ver docs/decision_ia.md.
   ============================================================================ */

"use strict";

(function (global) {
  const CLASES_HERIDA = ["Rasguño", "Corte", "Herida profunda", "Mordedura", "Quemadura", "Posible infección"];
  const UMBRAL_CONFIANZA = 0.60;
  const LADO_MAXIMO = 1024;

  const rechazo = (motivoRechazo, extra = {}) =>
    ({ confiable: false, esSimulacion: false, clase: null, confianza: 0, motivoRechazo, ...extra });

  /** true si se puede analizar, "cuenta" si antes hay que iniciar sesión, false si no hay servicio. */
  async function verificarServicio() {
    const base = global.CuidaPataServicioIA.obtenerBackendUrl();
    if (!base) return false;
    try {
      const resp = await fetch(`${base}/api/health`, { cache: "no-store" });
      const salud = resp.ok ? await resp.json() : {};
      if (salud.imagen !== true) return false;
      return salud.imagen_requiere_cuenta && !(await global.CuidaPataComun.obtenerUsuario()) ? "cuenta" : true;
    } catch (_e) {
      return false;
    }
  }

  /** Traduce la respuesta del backend al formato que usa la interfaz. */
  function interpretar(r, calidad) {
    const extra = {
      calidad,
      confianza: r.porcentaje / 100,
      urgenciaIA: r.urgencia_determinada ? r.urgencia : null,
      recomendacion: r.recomendacion
    };
    if (!CLASES_HERIDA.includes(r.condicion)) return rechazo(`${r.condicion}. ${r.recomendacion}`, extra);
    if (extra.confianza < UMBRAL_CONFIANZA) {
      return rechazo(`La confianza fue baja (${r.porcentaje} %, menor al 60 %). Toma otra fotografía más clara y cercana a la herida.`, extra);
    }
    return { confiable: true, esSimulacion: false, clase: r.condicion, motivoRechazo: "", ...extra };
  }

  /**
   * @param {HTMLImageElement} img
   * @param {{ demo?: {clase: string, confianza: number}, zona?: string, especie?: string, signal?: AbortSignal }} opciones
   */
  async function analizar(img, { demo, zona = "", especie = "", signal } = {}) {
    if (!img || !img.naturalWidth) return rechazo("No se encontró una fotografía válida cargada.");
    const calidad = global.CuidaPataCalidad.evaluarCalidadImagen(img);
    if (!calidad.esValida) return rechazo(calidad.motivo, { calidad });

    // La demostración nunca envía la foto.
    if (demo) {
      return demo.confianza >= UMBRAL_CONFIANZA
        ? { confiable: true, esSimulacion: true, clase: demo.clase, confianza: demo.confianza, motivoRechazo: "", calidad }
        : rechazo("La confianza seleccionada es menor al 60 %. La app solicita otra fotografía y no inventa clasificación.", { calidad, esSimulacion: true });
    }
    if (!global.CuidaPataServicioIA.obtenerBackendUrl()) {
      throw new Error("El análisis de fotos no está disponible en esta versión publicada.");
    }
    const foto = await global.CuidaPataComun.reducirFoto(img, LADO_MAXIMO);
    if (signal?.aborted) throw new Error("Análisis cancelado.");
    const respuesta = await global.CuidaPataComun.api(`/api/analizar-imagen?${new URLSearchParams({ zona, especie })}`, {
      metodo: "POST", cuerpo: foto, signal
    });
    return interpretar(respuesta, calidad);
  }

  global.CuidaPataVision = { CLASES_HERIDA, UMBRAL_CONFIANZA, verificarServicio, analizar };
})(window);
