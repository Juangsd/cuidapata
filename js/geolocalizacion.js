/* ============================================================================
   CuidaPata — Módulo de Geolocalización del Navegador (Etapa 5)
   ----------------------------------------------------------------------------
   Responsabilidades:
   1. Solicitar la ubicación GPS del usuario mediante navigator.geolocation.
   2. Manejar errores (permiso denegado, señal no disponible o tiempo agotado).
   3. Consultar si el navegador reporta conexión a Internet.
   ============================================================================ */

"use strict";

(function (global) {
  /**
   * Solicita las coordenadas GPS actuales del dispositivo usando una Promesa.
   *
   * @param {Object} [opciones] - Configuración opcional de Geolocation API.
   * @returns {Promise<{latitud: number, longitud: number, precisionMetros: number}>}
   */
  function obtenerUbicacionGPS(opciones = {}) {
    return new Promise((resolve, reject) => {
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        reject(new Error("Tu navegador no soporta geolocalización GPS."));
        return;
      }

      const config = {
        enableHighAccuracy: true,
        timeout: 6000,
        maximumAge: 60000,
        ...opciones
      };

      navigator.geolocation.getCurrentPosition(
        (posicion) => {
          resolve({
            latitud: posicion.coords.latitude,
            longitud: posicion.coords.longitude,
            precisionMetros: Math.round(posicion.coords.accuracy || 0)
          });
        },
        (error) => {
          if (error.code === 1) {
            reject(new Error("No diste permiso para acceder al GPS. Puedes elegir una zona de referencia."));
          } else if (error.code === 2) {
            reject(new Error("No se pudo determinar tu ubicación GPS en este momento."));
          } else if (error.code === 3) {
            reject(new Error("Se agotó el tiempo de espera del GPS. Selecciona una zona de referencia."));
          } else {
            reject(new Error("Error desconocido al obtener la ubicación."));
          }
        },
        config
      );
    });
  }

  /**
   * Indica si el navegador detecta conexión activa a Internet.
   *
   * @returns {boolean}
   */
  function hayConexionInternet() {
    if (typeof navigator === "undefined") {
      return true;
    }
    return navigator.onLine !== false;
  }

  global.CuidaPataGeolocalizacion = {
    obtenerUbicacionGPS,
    hayConexionInternet
  };
})(typeof window !== "undefined" ? window : globalThis);
