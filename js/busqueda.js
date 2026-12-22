/* ============================================================================
   CuidaPata — Módulo 3: Búsqueda de la veterinaria más cercana (Etapa 5)
   ----------------------------------------------------------------------------
   Responsabilidades:
   1. Cargar el directorio de clínicas desde data/veterinarias.json.
   2. Calcular la distancia en línea recta (km) con la fórmula de Haversine.
   3. Ordenar las veterinarias de la más cercana a la más lejana.
   4. Dejar implementado el algoritmo A* (buscarRutaAEstrella) para cálculo
      futuro de rutas reales sobre un grafo de calles.
   ============================================================================ */

"use strict";

(function (global) {
  const RADIO_TIERRA_KM = 6371;
  const RUTA_VETERINARIAS_POR_DEFECTO = "../data/veterinarias.json";

  /**
   * Carga las veterinarias y zonas de referencia desde data/veterinarias.json.
   *
   * @param {string} [ruta] - Ruta relativa al archivo JSON.
   * @returns {Promise<Object>}
   */
  async function cargarVeterinarias(ruta = RUTA_VETERINARIAS_POR_DEFECTO) {
    const respuesta = await fetch(ruta, { cache: "no-store" });
    if (!respuesta.ok) {
      throw new Error(`No se pudo cargar veterinarias.json (HTTP ${respuesta.status})`);
    }
    return respuesta.json();
  }

  /**
   * Extrae latitud y longitud aceptando objetos con {latitud, longitud} o {lat, lon}.
   */
  function extraerCoordenadas(punto) {
    const lat = punto.latitud !== undefined ? punto.latitud : punto.lat;
    const lon = punto.longitud !== undefined ? punto.longitud : punto.lon;
    return { lat: Number(lat), lon: Number(lon) };
  }

  /**
   * Calcula la distancia en línea recta (en kilómetros) sobre la superficie terrestre
   * entre dos coordenadas geográficas usando la fórmula de Haversine.
   *
   * @param {Object} origen - Punto A ({latitud, longitud} o {lat, lon}).
   * @param {Object} destino - Punto B ({latitud, longitud} o {lat, lon}).
   * @returns {number} Distancia en kilómetros.
   */
  function calcularDistanciaHaversine(origen, destino) {
    const a = extraerCoordenadas(origen);
    const b = extraerCoordenadas(destino);
    const aRadianes = (grados) => (grados * Math.PI) / 180;

    const dLat = aRadianes(b.lat - a.lat);
    const dLon = aRadianes(b.lon - a.lon);
    const lat1 = aRadianes(a.lat);
    const lat2 = aRadianes(b.lat);

    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);

    const anguloCentral = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    return RADIO_TIERRA_KM * anguloCentral;
  }

  /**
   * Ordena una lista de veterinarias desde la más cercana hasta la más lejana
   * respecto a la ubicación del usuario.
   *
   * @param {Object} ubicacionUsuario - Coordenadas del usuario.
   * @param {Array} listaVeterinarias - Lista de clínicas.
   * @param {number} [limite] - Máximo opcional de resultados a devolver.
   * @returns {Array} Clínicas ordenadas con la propiedad distanciaKm.
   */
  function ordenarVeterinariasPorCercania(ubicacionUsuario, listaVeterinarias, limite) {
    const ordenadas = listaVeterinarias
      .map((clinica) => ({
        ...clinica,
        distanciaKm: calcularDistanciaHaversine(ubicacionUsuario, clinica)
      }))
      .sort((a, b) => a.distanciaKm - b.distanciaKm);

    if (typeof limite === "number" && limite > 0) {
      return ordenadas.slice(0, limite);
    }
    return ordenadas;
  }

  /**
   * MÓDULO PREPARADO PARA RUTAS REALES POR CALLES: Algoritmo A* (A-Estrella).
   * ----------------------------------------------------------------------------
   * Diferencia clave frente a Haversine:
   * - Haversine mide distancia en línea recta ("a vuelo de pájaro"), sin considerar
   *   cuadras, sentidos de calles, cerros ni rodeos urbanos.
   * - A* busca la ruta real más corta sobre un grafo de calles (nodos = esquinas,
   *   aristas = tramos con longitud real en km) usando Haversine como heurística h(n)
   *   admisible para guiar la búsqueda hacia el destino.
   *
   * @param {{nodos: Object, aristas: Object}} grafoCalles - Grafo vial.
   * @param {string} nodoInicio - ID del nodo de partida.
   * @param {string} nodoObjetivo - ID del nodo destino.
   * @returns {{camino: Array<string>, distanciaTotalKm: number}|null}
   */
  function buscarRutaAEstrella(grafoCalles, nodoInicio, nodoObjetivo) {
    if (!grafoCalles || !grafoCalles.nodos[nodoInicio] || !grafoCalles.nodos[nodoObjetivo]) {
      return null;
    }

    const abiertos = new Set([nodoInicio]);
    const vinoDe = {};
    const costoG = { [nodoInicio]: 0 };
    const costoF = {
      [nodoInicio]: calcularDistanciaHaversine(
        grafoCalles.nodos[nodoInicio],
        grafoCalles.nodos[nodoObjetivo]
      )
    };

    while (abiertos.size > 0) {
      // Elegimos el nodo abierto con menor f(n) = g(n) + h(n)
      let actual = null;
      let mejorF = Infinity;
      for (const nodo of abiertos) {
        const f = costoF[nodo] !== undefined ? costoF[nodo] : Infinity;
        if (f < mejorF) {
          mejorF = f;
          actual = nodo;
        }
      }

      // Coordenadas o pesos inválidos (NaN): no hay nodo comparable.
      if (actual === null) {
        return null;
      }

      if (actual === nodoObjetivo) {
        const camino = [actual];
        while (vinoDe[actual]) {
          actual = vinoDe[actual];
          camino.unshift(actual);
        }
        return {
          camino,
          distanciaTotalKm: costoG[nodoObjetivo]
        };
      }

      abiertos.delete(actual);
      const vecinos = grafoCalles.aristas[actual] || [];

      for (const tramo of vecinos) {
        const tentativoG = costoG[actual] + tramo.pesoKm;
        const previoG = costoG[tramo.hacia] !== undefined ? costoG[tramo.hacia] : Infinity;

        if (tentativoG < previoG) {
          vinoDe[tramo.hacia] = actual;
          costoG[tramo.hacia] = tentativoG;
          const heuristicaH = calcularDistanciaHaversine(
            grafoCalles.nodos[tramo.hacia],
            grafoCalles.nodos[nodoObjetivo]
          );
          costoF[tramo.hacia] = tentativoG + heuristicaH;
          abiertos.add(tramo.hacia);
        }
      }
    }

    return null;
  }

  global.CuidaPataBusqueda = {
    cargarVeterinarias,
    calcularDistanciaHaversine,
    ordenarVeterinariasPorCercania,
    buscarRutaAEstrella
  };
})(typeof window !== "undefined" ? window : globalThis);
