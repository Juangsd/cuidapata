/* ============================================================================
   CuidaPata — Módulo 7: Pruebas del Sistema (Etapa 7)
   ----------------------------------------------------------------------------
   Responsabilidades:
   1. Separar las pruebas reales de calidad de imagen de las pruebas del Sistema
      Experto y del Módulo de Búsqueda (sin simular predicciones neuronales para
      afirmar que el modelo superó una prueba).
   2. Validar los 5 casos obligatorios (CP1–CP5) definidos en data/casos_prueba.json.
   3. Validar las reglas directas del sistema experto (EXP1–EXP7) y Haversine/A*.
   4. Funcionar tanto desde index.html como desde GitHub Pages (rutas relativas).
   ============================================================================ */

"use strict";

(function (global) {
  /** Devuelve "../" si se ejecuta desde pages/*.html, o "" si está en la raíz (index.html). */
  function obtenerPrefijoRuta() {
    if (typeof window !== "undefined" && window.location && window.location.pathname) {
      return window.location.pathname.includes("/pages/") ? "../" : "";
    }
    return "";
  }

  let casosPruebaCache = null;
  let reglasCache = null;
  let veterinariasCache = null;

  async function cargarCasosPrueba() {
    if (casosPruebaCache) return casosPruebaCache;
    const ruta = `${obtenerPrefijoRuta()}data/casos_prueba.json`;
    const resp = await fetch(ruta, { cache: "no-store" });
    if (!resp.ok) {
      throw new Error(`No se pudo cargar ${ruta} (HTTP ${resp.status})`);
    }
    casosPruebaCache = await resp.json();
    return casosPruebaCache;
  }

  async function cargarReglasParaPruebas() {
    if (reglasCache) return reglasCache;
    if (!global.CuidaPataSistemaExperto) {
      throw new Error("Sistema experto no disponible (js/sistema_experto.js)");
    }
    const ruta = `${obtenerPrefijoRuta()}data/reglas.json`;
    reglasCache = await global.CuidaPataSistemaExperto.cargarReglas(ruta);
    return reglasCache;
  }

  async function cargarVeterinariasParaPruebas() {
    if (veterinariasCache) return veterinariasCache;
    if (!global.CuidaPataBusqueda) {
      throw new Error("Módulo de búsqueda no disponible (js/busqueda.js)");
    }
    const ruta = `${obtenerPrefijoRuta()}data/veterinarias.json`;
    veterinariasCache = await global.CuidaPataBusqueda.cargarVeterinarias(ruta);
    return veterinariasCache;
  }

  /**
   * PRUEBAS REALES DEL MÓDULO 1 (Calidad Visual)
   * No inventa predicciones: comprueba el rechazo real de una imagen borrosa.
   */
  async function ejecutarPruebasRedNeuronal() {
    const pruebasRN = [];
    const rn = global.CuidaPataCalidad;

    if (!rn) {
      return [
        {
          id: "RN1",
          nombre: "Control de calidad de imagen cargado",
          exito: false,
          detalle: "No se encontró CuidaPataCalidad."
        }
      ];
    }

    // RN2 (Caso 4 real): Detección de fotografía borrosa/uniforme sin inventar clasificación
    try {
      const canvasBorroso = document.createElement("canvas");
      canvasBorroso.width = 160;
      canvasBorroso.height = 160;
      const ctx = canvasBorroso.getContext("2d");
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, 160, 160);

      const calidad = rn.evaluarCalidadImagen(canvasBorroso);
      const ok = calidad.esValida === false;
      pruebasRN.push({
        id: "RN2 (Caso 4)",
        nombre: "Rechazo de imagen uniforme sin inventar clasificación",
        exito: ok,
        detalle: ok
          ? `Rechazada correctamente (nitidez: ${calidad.nitidez.toFixed(1)}). Motivo: ${calidad.motivo}`
          : "Debió rechazar la imagen uniforme."
      });
    } catch (e) {
      pruebasRN.push({
        id: "RN2 (Caso 4)",
        nombre: "Rechazo de imagen uniforme",
        exito: false,
        detalle: e.message
      });
    }

    // RN3: Aceptación de imagen nítida con bordes reales
    try {
      const canvasNitido = document.createElement("canvas");
      canvasNitido.width = 160;
      canvasNitido.height = 160;
      const ctx = canvasNitido.getContext("2d");
      ctx.fillStyle = "#dcdcdc";
      ctx.fillRect(0, 0, 160, 160);
      ctx.fillStyle = "#2b2b2b";
      for (let i = 0; i < 160; i += 8) {
        ctx.fillRect(i, 0, 3, 160);
      }

      const calidad = rn.evaluarCalidadImagen(canvasNitido);
      const ok = calidad.esValida === true;
      pruebasRN.push({
        id: "RN3",
        nombre: "Validación real de imagen nítida e iluminada",
        exito: ok,
        detalle: ok
          ? `Aceptada (nitidez: ${calidad.nitidez.toFixed(1)}, brillo: ${calidad.brillo.toFixed(0)}/255).`
          : `Rechazada inesperadamente: ${calidad.motivo}`
      });
    } catch (e) {
      pruebasRN.push({
        id: "RN3",
        nombre: "Validación real de imagen nítida e iluminada",
        exito: false,
        detalle: e.message
      });
    }

    return pruebasRN;
  }

  /**
   * Evalúa los casos CP1–CP5 usando las entradas declaradas (sin fingir predicción neuronal)
   * y comprobando integración con Módulo 2 (Sistema Experto) y Módulo 3 (Veterinarias).
   */
  async function evaluarCasosPropuesta(data) {
    const reglas = await cargarReglasParaPruebas();
    const datosVet = await cargarVeterinariasParaPruebas();
    const ubicacionRef = datosVet.zonasReferencia[0];
    const resultados = [];

    for (const caso of data.casosPrueba) {
      if (caso.modulo === "modulo1_rechazo") {
        // Caso 4: cuando Módulo 1 rechaza, se solicita otra foto y no se calcula urgencia.
        const canvasBorroso = document.createElement("canvas");
        canvasBorroso.width = 160;
        canvasBorroso.height = 160;
        const ctx = canvasBorroso.getContext("2d");
        ctx.fillStyle = "#7a7a7a";
        ctx.fillRect(0, 0, 160, 160);
        const calidad = global.CuidaPataCalidad.evaluarCalidadImagen(canvasBorroso);

        const ok = calidad.esValida === false;
        resultados.push({
          id: caso.id,
          nombre: caso.nombre,
          exito: ok,
          esperado: "Solicitar otra foto (no inventar urgencia)",
          obtenido: ok ? `Foto rechazada (${calidad.motivo})` : "No rechazó la foto",
          reglasActivadas: [],
          clinicaCercana: null
        });
        continue;
      }

      const tipoDeclarado = caso.entradaModulo1.claseDemo;
      const resExp = global.CuidaPataSistemaExperto.evaluarUrgencia(
        {
          tipoHerida: tipoDeclarado,
          ...caso.respuestasPropietario
        },
        reglas
      );

      let clinicaCercana = null;
      let busquedaOk = true;
      if (resExp.requiereVeterinaria) {
        const cercanas = global.CuidaPataBusqueda.ordenarVeterinariasPorCercania(
          ubicacionRef,
          datosVet.veterinarias,
          1
        );
        clinicaCercana = cercanas[0] || null;
        busquedaOk = Boolean(clinicaCercana && clinicaCercana.distanciaKm >= 0);
      }

      const ok =
        resExp.nivelUrgencia === caso.salidaEsperada.experto.nivelUrgencia &&
        resExp.requiereVeterinaria === caso.salidaEsperada.experto.requiereVeterinaria &&
        busquedaOk;

      resultados.push({
        id: caso.id,
        nombre: caso.nombre,
        exito: ok,
        esperado: `${caso.salidaEsperada.experto.nivelUrgencia} (vet=${caso.salidaEsperada.experto.requiereVeterinaria})`,
        obtenido: `${resExp.nivelUrgencia} (vet=${resExp.requiereVeterinaria})`,
        reglasActivadas: resExp.idsReglasActivadas,
        clinicaCercana
      });
    }

    return resultados;
  }

  /**
   * Evalúa los tests directos de reglas del Sistema Experto (EXP1–EXP7).
   */
  async function evaluarTestsExpertosDirectos(data) {
    const reglas = await cargarReglasParaPruebas();
    const resultados = [];

    for (const test of data.testsExpertosDirectos) {
      const resultado = global.CuidaPataSistemaExperto.evaluarUrgencia(test.hechos, reglas);
      const ok = resultado.nivelUrgencia === test.esperado.nivelUrgencia;
      resultados.push({
        id: test.id,
        nombre: test.nombre,
        exito: ok,
        esperado: test.esperado.nivelUrgencia,
        obtenido: resultado.nivelUrgencia,
        reglasActivadas: resultado.idsReglasActivadas,
        explicacion: resultado.explicacion
      });
    }

    return resultados;
  }

  /**
   * Pruebas directas del Módulo 3 (Haversine y A*).
   */
  async function ejecutarPruebasBusqueda() {
    const b = global.CuidaPataBusqueda;
    const datosVet = await cargarVeterinariasParaPruebas();
    const pruebas = [];

    // B1: Ordenamiento Haversine desde Plaza de Armas
    const ordenadas = b.ordenarVeterinariasPorCercania(
      datosVet.zonasReferencia[0],
      datosVet.veterinarias
    );
    let ordenValido = ordenadas.length >= 5;
    for (let i = 1; i < ordenadas.length; i++) {
      if (ordenadas[i].distanciaKm < ordenadas[i - 1].distanciaKm) {
        ordenValido = false;
      }
    }
    pruebas.push({
      id: "BUS1",
      nombre: "Haversine ordena clínicas de menor a mayor distancia",
      exito: ordenValido,
      detalle: ordenValido
        ? `Más cercana: ${ordenadas[0].nombre} (${ordenadas[0].distanciaKm.toFixed(2)} km).`
        : "Orden incorrecto de clínicas."
    });

    // B2: Algoritmo A* sobre grafo de prueba
    const grafo = {
      nodos: {
        A: { lat: -15.84, lon: -70.022 },
        B: { lat: -15.843, lon: -70.022 },
        C: { lat: -15.846, lon: -70.022 }
      },
      aristas: {
        A: [{ hacia: "B", pesoKm: 0.5 }, { hacia: "C", pesoKm: 2.5 }],
        B: [{ hacia: "C", pesoKm: 0.7 }],
        C: []
      }
    };
    const ruta = b.buscarRutaAEstrella(grafo, "A", "C");
    const rutaOk = Boolean(ruta && ruta.camino.join("->") === "A->B->C");
    pruebas.push({
      id: "BUS2",
      nombre: "Algoritmo A* encuentra la ruta más corta en grafo vial",
      exito: rutaOk,
      detalle: rutaOk
        ? `Ruta elegida: ${ruta.camino.join(" → ")} (${ruta.distanciaTotalKm} km).`
        : "Ruta A* incorrecta."
    });

    return pruebas;
  }

  /** Ejecuta las tres suites separadas y devuelve el reporte completo. */
  async function ejecutarTodasLasPruebas() {
    const data = await cargarCasosPrueba();
    const pruebasRed = await ejecutarPruebasRedNeuronal();
    const casosPropuesta = await evaluarCasosPropuesta(data);
    const expertosDirectos = await evaluarTestsExpertosDirectos(data);
    const pruebasBusqueda = await ejecutarPruebasBusqueda();

    const todas = [...pruebasRed, ...casosPropuesta, ...expertosDirectos, ...pruebasBusqueda];
    const total = todas.length;
    const satisfactorias = todas.filter((p) => p.exito).length;

    return {
      timestamp: new Date().toISOString(),
      resumen: {
        total,
        satisfactorias,
        fallidas: total - satisfactorias
      },
      pruebasRed,
      casosPropuesta,
      expertosDirectos,
      pruebasBusqueda
    };
  }

  function renderizarResultadosHTML(resultados) {
    const { resumen, pruebasRed, casosPropuesta, expertosDirectos, pruebasBusqueda } = resultados;
    const badge = (ok) =>
      ok
        ? '<span class="badge text-bg-success me-2"><i class="bi bi-check-lg" aria-hidden="true"></i> SATISFACTORIO</span>'
        : '<span class="badge text-bg-danger me-2"><i class="bi bi-x-lg" aria-hidden="true"></i> FALLÓ</span>';

    const tablaSimple = (titulo, subtitulo, items, mostrarReglas = false) => `
      <div class="mb-4">
        <h4 class="h6 fw-bold mb-1">${titulo}</h4>
        <p class="small text-muted mb-2">${subtitulo}</p>
        <div class="list-group">
          ${items
            .map(
              (item) => `
            <div class="list-group-item">
              <div class="d-flex justify-content-between align-items-start flex-wrap gap-2">
                <div>${badge(item.exito)}<strong>${item.id}: ${item.nombre}</strong></div>
              </div>
              <div class="small text-muted mt-1">
                ${
                  item.detalle
                    ? item.detalle
                    : `Esperado: <code>${item.esperado}</code> | Obtenido: <code>${item.obtenido}</code>`
                }
                ${
                  mostrarReglas && item.reglasActivadas && item.reglasActivadas.length > 0
                    ? `<br>Reglas activadas: <strong>${item.reglasActivadas.join(", ")}</strong>`
                    : ""
                }
                ${
                  item.clinicaCercana
                    ? `<br>Clínica recomendada: ${item.clinicaCercana.nombre} (${item.clinicaCercana.distanciaKm.toFixed(2)} km)`
                    : ""
                }
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>
    `;

    return `
      <div class="mb-3">
        <h3 class="h5 fw-bold mb-1">Resultado general: ${resumen.satisfactorias} de ${resumen.total} pruebas satisfactorias</h3>
        <p class="small text-muted mb-0">Ejecutadas el ${new Date(resultados.timestamp).toLocaleString("es-PE")}</p>
      </div>
      ${tablaSimple(
        "1. Calidad de imagen (pruebas reales, sin simular predicciones)",
        "Comprueba que se rechaza una imagen uniforme y se acepta una nítida. NO mide la precisión de la IA, que es experimental.",
        pruebasRed
      )}
      ${tablaSimple(
        "2. Los 5 casos obligatorios de la propuesta (CP1–CP5)",
        "Evalúan la integración de Sistema Experto + Búsqueda usando la clase declarada en cada caso de prueba.",
        casosPropuesta,
        true
      )}
      ${tablaSimple(
        "3. Reglas directas del Sistema Experto (EXP1–EXP7)",
        "Validan de forma aislada data/reglas.json mediante estructuras IF / ELSE.",
        expertosDirectos,
        true
      )}
      ${tablaSimple(
        "4. Módulo de Búsqueda (Haversine y A*)",
        "Verifica ordenamiento por cercanía y algoritmo A* sobre grafo vial.",
        pruebasBusqueda
      )}
    `;
  }

  async function inicializarBotonPruebas() {
    const btn = document.getElementById("btn-probar-sistema");
    const caja = document.getElementById("caja-resultado-pruebas");
    if (!btn || !caja) return;

    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2"></span>Ejecutando pruebas...`;
      caja.classList.remove("d-none");
      caja.className = "alert alert-info cp-cargando mt-3 mb-0";
      caja.innerHTML = "Ejecutando pruebas de Calidad de imagen, Sistema Experto y Búsqueda...";

      try {
        const resultados = await ejecutarTodasLasPruebas();
        caja.className = `alert ${
          resultados.resumen.fallidas === 0 ? "alert-light border border-success" : "alert-warning"
        } mt-3 mb-0`;
        caja.innerHTML = renderizarResultadosHTML(resultados);
      } catch (error) {
        caja.className = "alert alert-danger mt-3 mb-0";
        caja.innerHTML = `<strong>Error al ejecutar pruebas:</strong> ${error.message}`;
      } finally {
        btn.disabled = false;
        btn.innerHTML = `<i class="bi bi-clipboard-check" aria-hidden="true"></i> PROBAR SISTEMA`;
      }
    });
  }

  global.CuidaPataPruebas = {
    obtenerPrefijoRuta,
    cargarCasosPrueba,
    ejecutarTodasLasPruebas,
    renderizarResultadosHTML,
    inicializarBotonPruebas
  };
})(typeof window !== "undefined" ? window : globalThis);
