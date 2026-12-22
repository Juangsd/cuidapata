/* ============================================================================
   CuidaPata — Módulo 2: Sistema Experto para determinar la urgencia (Etapa 4)
   ----------------------------------------------------------------------------
   Responsabilidades:
   1. Cargar la base de conocimiento desde data/reglas.json.
   2. Normalizar las entradas (tipo de herida + respuestas del propietario,
      sin superar 4 preguntas ni repetir preguntas).
   3. Evaluar reglas mediante estructuras IF / ELSE y funciones claras.
   4. Devolver el nivel de urgencia (CUIDAR EN CASA, IR PRONTO o IR YA),
      las reglas activadas y la explicación comprensible para el dueño.
   ============================================================================ */

"use strict";

(function (global) {
  const MAX_PREGUNTAS = 4;
  const RUTA_REGLAS_POR_DEFECTO = "../data/reglas.json";

  /**
   * Carga el archivo JSON de reglas desde el servidor local o GitHub Pages.
   *
   * @param {string} [ruta] - Ruta al archivo reglas.json.
   * @returns {Promise<Object>} Objeto con metadatos de validación y arreglo de reglas.
   */
  async function cargarReglas(ruta = RUTA_REGLAS_POR_DEFECTO) {
    const respuesta = await fetch(ruta, { cache: "no-store" });
    if (!respuesta.ok) {
      throw new Error(`No se pudo cargar reglas.json (HTTP ${respuesta.status})`);
    }
    return respuesta.json();
  }

  /**
   * Normaliza las respuestas crudas del formulario o de casos de prueba en hechos
   * booleanos consistentes. Soporta tanto los 4 campos agrupados del formulario
   * como los hechos individuales detallados (decaido, noCome, hinchazon, pus).
   *
   * @param {Object} entradas - Datos de entrada del análisis y propietario.
   * @returns {Object} Hechos normalizados.
   */
  function normalizarHechos(entradas) {
    const sangrado = Boolean(entradas.sangrado);
    const masDeUnDia = Boolean(entradas.masDeUnDia);
    const decaido = Boolean(entradas.decaido);
    const noCome = Boolean(entradas.noCome);
    const hinchazon = Boolean(entradas.hinchazon);
    const pus = Boolean(entradas.pus);

    // Si viene del formulario de 4 preguntas, combinamos ánimo/apetito e hinchazón/pus.
    const decaidoONoCome =
      entradas.decaidoONoCome !== undefined
        ? Boolean(entradas.decaidoONoCome)
        : decaido || noCome;

    const hinchazonOPus =
      entradas.hinchazonOPus !== undefined
        ? Boolean(entradas.hinchazonOPus)
        : hinchazon || pus;

    const sinDato = (v) => v === undefined || v === null;
    const respuestasIncompletas =
      sinDato(entradas.sangrado) ||
      (sinDato(entradas.decaidoONoCome) && (sinDato(entradas.decaido) || sinDato(entradas.noCome))) ||
      (sinDato(entradas.hinchazonOPus) && (sinDato(entradas.hinchazon) || sinDato(entradas.pus)));

    return {
      respuestasIncompletas,
      tipoHerida: String(entradas.tipoHerida || "").trim(),
      sangrado,
      masDeUnDia,
      decaido,
      noCome,
      decaidoONoCome,
      hinchazon,
      pus,
      hinchazonOPus
    };
  }

  /**
   * Evalúa si una regla específica del JSON se cumple usando estructuras IF / ELSE.
   *
   * @param {Object} hechos - Hechos normalizados de la consulta.
   * @param {Object} regla - Regla individual con su objeto "condiciones".
   * @returns {boolean} true si todas las condiciones de la regla se cumplen.
   */
  function cumpleRegla(hechos, regla) {
    const c = regla.condiciones || {};

    // Condición 1: Tipo de herida reconocido por la red neuronal
    if (Array.isArray(c.tipoHerida)) {
      if (!c.tipoHerida.includes(hechos.tipoHerida)) {
        return false;
      }
    }

    // Condición 2: Presencia de sangrado
    if (c.sangrado !== undefined) {
      if (hechos.sangrado !== c.sangrado) {
        return false;
      }
    }

    // Condición 3: Tiempo transcurrido (más de 24 horas)
    if (c.masDeUnDia !== undefined) {
      if (hechos.masDeUnDia !== c.masDeUnDia) {
        return false;
      }
    }

    // Condición 4: Estado de ánimo y apetito (decaído o no come)
    if (c.decaidoONoCome !== undefined) {
      if (hechos.decaidoONoCome !== c.decaidoONoCome) {
        return false;
      }
    }

    // Condición 5: Presencia de hinchazón o pus
    if (c.hinchazonOPus !== undefined) {
      if (hechos.hinchazonOPus !== c.hinchazonOPus) {
        return false;
      }
    }

    return true;
  }

  /**
   * Motor del Sistema Experto: evalúa todas las reglas mediante IF / ELSE
   * priorizando la seguridad del animal (primero IR YA, luego IR PRONTO,
   * por último CUIDAR EN CASA).
   *
   * @param {Object} entradas - Tipo de herida y respuestas del propietario.
   * @param {Object} baseReglas - Contenido cargado de data/reglas.json.
   * @returns {Object} Nivel de urgencia, reglas activadas, explicación y estado de validación.
   */
  function evaluarUrgencia(entradas, baseReglas) {
    const hechos = normalizarHechos(entradas);
    const listaReglas = Array.isArray(baseReglas && baseReglas.reglas)
      ? baseReglas.reglas
      : [];

    const reglasIrYa = [];
    const reglasIrPronto = [];
    const reglasCuidarCasa = [];

    // Clasificamos todas las reglas activadas según el nivel que concluyen.
    for (const regla of listaReglas) {
      if (cumpleRegla(hechos, regla)) {
        if (regla.nivel === "IR YA") {
          reglasIrYa.push(regla);
        } else if (regla.nivel === "IR PRONTO") {
          reglasIrPronto.push(regla);
        } else if (regla.nivel === "CUIDAR EN CASA") {
          reglasCuidarCasa.push(regla);
        }
      }
    }

    let nivelUrgencia = "";
    let reglasActivadas = [];
    let explicacion = "";
    let orientacion = "";
    let requiereVeterinaria = false;

    // Selección final con prioridad estricta en seguridad animal (IF / ELSE IF / ELSE).
    if (reglasIrYa.length > 0) {
      nivelUrgencia = "IR YA";
      reglasActivadas = reglasIrYa;
      explicacion = reglasIrYa.map((r) => r.explicacion).join(" ");
      orientacion = reglasIrYa.map((r) => r.orientacion).join(" ");
      requiereVeterinaria = true;
    } else if (reglasIrPronto.length > 0) {
      nivelUrgencia = "IR PRONTO";
      reglasActivadas = reglasIrPronto;
      explicacion = reglasIrPronto.map((r) => r.explicacion).join(" ");
      orientacion = reglasIrPronto.map((r) => r.orientacion).join(" ");
      requiereVeterinaria = true;
    } else if (reglasCuidarCasa.length > 0 && !hechos.respuestasIncompletas) {
      nivelUrgencia = "CUIDAR EN CASA";
      reglasActivadas = reglasCuidarCasa;
      explicacion = reglasCuidarCasa.map((r) => r.explicacion).join(" ");
      orientacion = reglasCuidarCasa[0].orientacion;
      requiereVeterinaria = false;
    } else {
      // Respaldo de seguridad si ninguna regla coincidió: nunca minimizar riesgos.
      nivelUrgencia = "IR PRONTO";
      reglasActivadas = [];
      explicacion =
        "No se cumplió una regla específica para descartar riesgo con seguridad, por lo que se prioriza la revisión profesional.";
      orientacion =
        "Consulta pronto con un veterinario para una evaluación presencial. No apliques medicamentos sin indicación médica.";
      requiereVeterinaria = true;
    }

    return {
      nivelUrgencia,
      requiereVeterinaria,
      reglasActivadas,
      idsReglasActivadas: reglasActivadas.map((r) => r.id),
      explicacion,
      orientacion,
      hechosEvaluados: hechos,
      estadoValidacion:
        (baseReglas && baseReglas.estadoValidacion) ||
        "PENDIENTE DE VALIDACIÓN VETERINARIA"
    };
  }

  global.CuidaPataSistemaExperto = {
    MAX_PREGUNTAS,
    cargarReglas,
    normalizarHechos,
    cumpleRegla,
    evaluarUrgencia
  };
})(typeof window !== "undefined" ? window : globalThis);
