/* ============================================================================
   CuidaPata — Script de interfaz (Etapas 2, 3, 4 y 5)
   Gestiona:
   - Módulo 1 (js/vision.js): vista previa, calidad visual y clasificación.
   - Módulo 2 (js/sistema_experto.js): evaluación de urgencia y resultado.
   - Módulo 3 (js/geolocalizacion.js + js/busqueda.js): GPS, mapa Leaflet,
     distancia Haversine y listado ordenado de veterinarias.
   - Aviso temporal para el botón PROBAR SISTEMA (Etapa 7).
   ============================================================================ */

"use strict";

const ENLACE_VETERINARIAS_REALES =
  `<a href="https://www.google.com/maps/search/?api=1&query=veterinaria" target="_blank" rel="noopener noreferrer" class="btn btn-cp-primario cp-btn-grande mt-2"><i class="bi bi-search" aria-hidden="true"></i> Buscar veterinarias reales en Google Maps</a>`;

/** Botón "Cómo llegar"; nunca ofrece ruta hacia un registro demostrativo. */
function htmlComoLlegar(clinica, enLinea) {
  if (clinica.esDemostrativo) {
    return `<p class="small text-danger fw-semibold mb-0">Registro de ejemplo: esta clínica no es real, no acudas a esta dirección.</p>`;
  }
  const urlMapa = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    clinica.latitud + "," + clinica.longitud
  )}`;
  return enLinea
    ? `<a href="${urlMapa}" target="_blank" rel="noopener noreferrer" class="btn btn-cp-primario cp-btn-grande mt-2"><i class="bi bi-signpost-2" aria-hidden="true"></i> Cómo llegar</a>`
    : `<button type="button" class="btn btn-outline-secondary cp-btn-grande mt-2" disabled><i class="bi bi-wifi-off" aria-hidden="true"></i> Cómo llegar requiere Internet</button>`;
}

/**
 * Muestra en pantalla el resultado obtenido por el Módulo 1 (análisis con IA).
 * Si la imagen es borrosa o la confianza es baja, solicita otra fotografía.
 */
function renderizarResultadoRedNeuronal(resultado) {
  const estadoFoto = document.getElementById("estado-analisis-foto");
  const cajaResultado = document.getElementById("resultado-red-neuronal");
  const badgeModo = document.getElementById("badge-modo-modelo");
  const textoValoracion = document.getElementById("texto-valoracion-ia");
  const textoRecomendacion = document.getElementById("texto-recomendacion-ia");
  const textoClase = document.getElementById("texto-clase-obtenida");
  const barraConfianza = document.getElementById("barra-confianza");
  const textoCalidad = document.getElementById("texto-calidad-imagen");

  const fieldsetEval = document.getElementById("fieldset-evaluacion");
  const avisoBloqueado = document.getElementById("aviso-paso2-bloqueado");

  if (!resultado.confiable) {
    cajaResultado.classList.add("d-none");
    estadoFoto.className = "alert alert-warning cp-no-concluyente mt-3 mb-0";
    estadoFoto.textContent = `No se puede emitir una clasificación confiable. ${resultado.motivoRechazo}`;
    if (resultado.urgenciaIA === "rojo" || resultado.urgenciaIA === "amarillo") {
      estadoFoto.className = "alert alert-danger cp-no-concluyente mt-3 mb-0";
      estadoFoto.textContent += " La foto sugiere una posible urgencia: no esperes a repetirla y acude al veterinario.";
    }
    if (fieldsetEval) fieldsetEval.disabled = true;
    if (avisoBloqueado) avisoBloqueado.classList.remove("d-none");
    try {
      sessionStorage.removeItem("cuidapata_modulo1");
    } catch (_e) {
      // Ignorar si sessionStorage no está disponible
    }
    return;
  }

  if (fieldsetEval) fieldsetEval.disabled = false;
  if (avisoBloqueado) avisoBloqueado.classList.add("d-none");

  const porcentaje = Math.round(resultado.confianza * 100);
  cajaResultado.classList.remove("d-none");

  if (resultado.esSimulacion) {
    badgeModo.className = "badge text-bg-warning";
    badgeModo.textContent = "MODO DEMOSTRATIVO";
    estadoFoto.className = "alert alert-warning mt-3 mb-0";
    estadoFoto.textContent =
      "Foto válida verificada. El resultado mostrado abajo usa la clase demostrativa seleccionada y no se guarda en el historial. Ahora responde las 4 preguntas del paso 2.";
  } else {
    badgeModo.className = "badge cp-nota";
    badgeModo.textContent = "Análisis con IA (puede equivocarse)";
    estadoFoto.className = "alert alert-success mt-3 mb-0";
    estadoFoto.textContent =
      "Fotografía analizada por una IA que puede equivocarse. Ahora responde las 4 preguntas del paso 2.";
  }

  const URGENCIA_IA = { verde: ["success", "sin signos visibles de gravedad"], amarillo: ["warning", "conviene revisión pronto"], rojo: ["danger", "parece grave"] };
  const [color, texto] = URGENCIA_IA[resultado.urgenciaIA] || ["secondary", "no determinada"];
  textoValoracion.className = `badge text-bg-${color}`;
  textoValoracion.textContent = resultado.esSimulacion ? "" : `Impresión visual: ${texto}`;
  textoRecomendacion.textContent = resultado.recomendacion || "";

  textoClase.textContent = `Tipo de herida probable: ${resultado.clase}`;
  barraConfianza.style.width = `${porcentaje}%`;
  barraConfianza.textContent = `${porcentaje} %`;
  barraConfianza.setAttribute("aria-valuenow", String(porcentaje));
  barraConfianza.className =
    porcentaje >= 80
      ? "progress-bar bg-success fw-bold"
      : "progress-bar bg-info text-dark fw-bold";

  if (resultado.calidad) {
    textoCalidad.textContent =
      `Calidad de imagen verificada — Nitidez: ${resultado.calidad.nitidez.toFixed(1)}, Brillo: ${resultado.calidad.brillo.toFixed(0)}/255.`;
  }

  try {
    sessionStorage.setItem(
      "cuidapata_modulo1",
      JSON.stringify({
        clase: resultado.clase,
        confianza: resultado.confianza,
        esSimulacion: resultado.esSimulacion,
        urgenciaIA: resultado.urgenciaIA,
        recomendacion: resultado.recomendacion
      })
    );
  } catch (_e) {
    // Continuar si sessionStorage está restringido
  }
}

/**
 * Inicializa la carga de fotografía, Módulo 1 y formulario del Módulo 2 en pages/analizar.html.
 */
function inicializarModuloAnalizar() {
  const inputCamara = document.getElementById("input-camara");
  const inputGaleria = document.getElementById("input-galeria");
  const btnTomarFoto = document.getElementById("btn-tomar-foto");
  const btnElegirGaleria = document.getElementById("btn-elegir-galeria");
  const btnCambiarFoto = document.getElementById("btn-cambiar-foto");
  const btnAnalizar = document.getElementById("btn-analizar");
  const bloqueSubida = document.getElementById("bloque-subida-foto");
  const bloquePreview = document.getElementById("bloque-vista-previa");
  const imgPreview = document.getElementById("img-vista-previa");
  const estadoFoto = document.getElementById("estado-analisis-foto");
  const cajaResultado = document.getElementById("resultado-red-neuronal");
  const rangoDemo = document.getElementById("rango-confianza-demo");
  const textoRangoDemo = document.getElementById("texto-confianza-demo");
  const selectClaseDemo = document.getElementById("select-clase-demo");
  const panelDemo = document.getElementById("panel-modo-demostrativo");
  const avisoModeloActivo = document.getElementById("aviso-modelo-activo");
  const consentimiento = document.getElementById("chk-consentimiento");

  if (!inputCamara || !inputGaleria) {
    return;
  }

  try {
    sessionStorage.removeItem("cuidapata_modulo1");
  } catch (_e) {
    // Ignorar
  }

  let servicioListo = false;
  let analisisEnCurso = false;
  let idAnalisis = 0;
  let cancelacion = null;
  const modoDemo = new URLSearchParams(window.location.search).get("demo") === "1";

  /** Descarta el análisis en curso y todo resultado de la fotografía anterior. */
  function invalidarAnalisis() {
    idAnalisis++;
    analisisEnCurso = false;
    cancelacion?.abort();
    cancelacion = null;
    const fieldsetEval = document.getElementById("fieldset-evaluacion");
    const avisoBloqueado = document.getElementById("aviso-paso2-bloqueado");
    if (fieldsetEval) fieldsetEval.disabled = true;
    if (avisoBloqueado) avisoBloqueado.classList.remove("d-none");
    if (cajaResultado) cajaResultado.classList.add("d-none");
    try {
      sessionStorage.removeItem("cuidapata_modulo1");
      sessionStorage.removeItem("cuidapata_resultado");
      sessionStorage.removeItem("cuidapata_chat_historial");
    } catch (_e) {
      // Ignorar
    }
  }

  if (modoDemo) {
    if (panelDemo) panelDemo.classList.remove("d-none");
    document.getElementById("bloque-consentimiento")?.classList.add("d-none");
  } else if (window.CuidaPataVision) {
    window.CuidaPataVision.verificarServicio().then((disponible) => {
      servicioListo = disponible === true;
      if (servicioListo) {
        if (avisoModeloActivo) avisoModeloActivo.classList.remove("d-none");
      } else if (estadoFoto && !analisisEnCurso) {
        estadoFoto.className = "alert alert-danger mt-3 mb-0";
        estadoFoto.textContent = disponible === "cuenta"
          ? "Para analizar fotos necesitas iniciar sesión. Si tu mascota presenta signos de alarma, acude al veterinario."
          : "El análisis de fotos no está disponible ahora. Inténtalo más tarde. Si tu mascota presenta signos de alarma, acude al veterinario.";
      }
    });
  }

  if (consentimiento) {
    consentimiento.addEventListener("change", () => {
      if (consentimiento.checked && servicioListo && !btnAnalizar.disabled) ejecutarAnalisisFoto();
      if (!consentimiento.checked && analisisEnCurso) {
        invalidarAnalisis();
        btnAnalizar.disabled = false;
        estadoFoto.className = "alert alert-secondary mt-3 mb-0";
        estadoFoto.textContent = "Análisis cancelado.";
      }
    });
  }

  if (rangoDemo && textoRangoDemo) {
    rangoDemo.addEventListener("input", () => {
      textoRangoDemo.textContent = `${rangoDemo.value} %`;
    });
  }

  let urlTemporal = null;

  const btnUsarWebcam = document.getElementById("btn-usar-webcam");
  const bloqueWebcam = document.getElementById("bloque-webcam");
  const videoWebcam = document.getElementById("video-webcam");
  const btnWebcamCapturar = document.getElementById("btn-webcam-capturar");
  const btnWebcamCancelar = document.getElementById("btn-webcam-cancelar");
  let streamWebcam = null;
  let solicitudWebcam = 0;

  function detenerWebcam() {
    solicitudWebcam++;
    if (streamWebcam) {
      streamWebcam.getTracks().forEach((track) => track.stop());
      streamWebcam = null;
    }
    if (videoWebcam) {
      videoWebcam.srcObject = null;
    }
  }

  function habilitarBotonesSubida(habilitar) {
    if (btnTomarFoto) btnTomarFoto.disabled = !habilitar;
    if (btnElegirGaleria) btnElegirGaleria.disabled = !habilitar;
    if (btnUsarWebcam) btnUsarWebcam.disabled = !habilitar;
  }

  async function iniciarWebcam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (estadoFoto) {
        estadoFoto.className = "alert alert-danger mt-3 mb-0";
        estadoFoto.textContent =
          "Tu navegador no soporta acceso a webcam. Usa Chrome, Edge o Firefox actualizado y abre la página en http://localhost o https.";
      }
      return;
    }
    if (bloqueWebcam) bloqueWebcam.classList.remove("d-none");
    habilitarBotonesSubida(false);
    const solicitud = ++solicitudWebcam;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      if (solicitud !== solicitudWebcam) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamWebcam = stream;
      if (videoWebcam) {
        videoWebcam.srcObject = streamWebcam;
      }
      if (estadoFoto) {
        estadoFoto.className = "alert alert-info mt-3 mb-0";
        estadoFoto.textContent = "Webcam activa. Posiciona la herida y pulsa \"Capturar foto\".";
      }
    } catch (error) {
      if (solicitud !== solicitudWebcam) {
        return;
      }
      detenerWebcam();
      if (bloqueWebcam) bloqueWebcam.classList.add("d-none");
      habilitarBotonesSubida(true);
      if (estadoFoto) {
        estadoFoto.className = "alert alert-danger mt-3 mb-0";
        estadoFoto.textContent =
          `No se pudo acceder a la webcam: ${error.message}. Verifica permisos y que la página esté en http://localhost o https.`;
      }
    }
  }

  function capturarWebcam() {
    if (!streamWebcam || !videoWebcam) {
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = videoWebcam.videoWidth || 1280;
    canvas.height = videoWebcam.videoHeight || 720;
    canvas.getContext("2d").drawImage(videoWebcam, 0, 0, canvas.width, canvas.height);

    canvas.toBlob((blob) => {
      if (!blob) {
        return;
      }
      detenerWebcam();
      if (bloqueWebcam) bloqueWebcam.classList.add("d-none");
      habilitarBotonesSubida(true);
      if (urlTemporal) {
        URL.revokeObjectURL(urlTemporal);
      }
      invalidarAnalisis();
      urlTemporal = URL.createObjectURL(blob);
      imgPreview.onload = () => {
        if (servicioListo) {
          ejecutarAnalisisFoto();
        }
      };
      imgPreview.src = urlTemporal;
      bloqueSubida.classList.add("d-none");
      bloquePreview.classList.remove("d-none");
      btnAnalizar.disabled = false;
      if (estadoFoto) {
        estadoFoto.className = "alert alert-info mt-3 mb-0";
        estadoFoto.textContent = "Fotografía capturada. Presiona \"Analizar fotografía\" para continuar.";
      }
    }, "image/jpeg", 0.9);
  }

  async function ejecutarAnalisisFoto() {
    if (!window.CuidaPataVision || analisisEnCurso) {
      return;
    }
    if (!modoDemo && !consentimiento?.checked) {
      estadoFoto.className = "alert alert-warning mt-3 mb-0";
      estadoFoto.textContent = "Para analizar la foto, marca antes la casilla que autoriza enviarla al servicio de IA.";
      return;
    }
    invalidarAnalisis();
    const id = idAnalisis;
    cancelacion = new AbortController();
    analisisEnCurso = true;
    btnAnalizar.disabled = true;
    estadoFoto.className = "alert alert-info cp-cargando mt-3 mb-0";
    estadoFoto.textContent =
      modoDemo ? "Preparando la demostración…" : "Analizando la fotografía con IA. Puede tardar unos segundos…";

    try {
      const resultado = await window.CuidaPataVision.analizar(imgPreview, {
        demo: modoDemo && { clase: selectClaseDemo.value, confianza: Number(rangoDemo.value) / 100 },
        zona: document.getElementById("select-zona-cuerpo")?.value,
        especie: document.getElementById("select-especie")?.value,
        signal: cancelacion.signal
      });
      if (id !== idAnalisis) {
        return;
      }
      renderizarResultadoRedNeuronal(resultado);
    } catch (error) {
      if (id !== idAnalisis) {
        return;
      }
      estadoFoto.className = "alert alert-danger mt-3 mb-0";
      estadoFoto.textContent = `No se pudo procesar la fotografía: ${error.message}`;
    } finally {
      if (id === idAnalisis) {
        analisisEnCurso = false;
        btnAnalizar.disabled = false;
      }
    }
  }

  function mostrarImagen(evento) {
    const archivo = evento.target.files && evento.target.files[0];
    if (!archivo) {
      return;
    }

    if (urlTemporal) {
      URL.revokeObjectURL(urlTemporal);
    }

    invalidarAnalisis();
    urlTemporal = URL.createObjectURL(archivo);
    imgPreview.onload = () => {
      // Con el servicio listo y el consentimiento dado, se analiza al subir la foto.
      if (servicioListo) {
        ejecutarAnalisisFoto();
      }
    };
    imgPreview.src = urlTemporal;
    bloqueSubida.classList.add("d-none");
    bloquePreview.classList.remove("d-none");
    btnAnalizar.disabled = false;

    if (estadoFoto && !servicioListo) {
      estadoFoto.className = "alert alert-info mt-3 mb-0";
      estadoFoto.textContent = "Fotografía lista. Presiona \"Analizar fotografía\" para continuar.";
    }
    evento.target.value = "";
  }

  btnTomarFoto.addEventListener("click", () => inputCamara.click());
  btnElegirGaleria.addEventListener("click", () => inputGaleria.click());
  inputCamara.addEventListener("change", mostrarImagen);
  inputGaleria.addEventListener("change", mostrarImagen);

  // Mostrar botón de webcam solo en equipos con puntero fino (computadora/laptop)
  if (btnUsarWebcam) {
    const soportaWebcam = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const punteroFino = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
    if (soportaWebcam && punteroFino) {
      btnUsarWebcam.classList.remove("d-none");
    }
    btnUsarWebcam.addEventListener("click", iniciarWebcam);
  }
  if (btnWebcamCapturar) {
    btnWebcamCapturar.addEventListener("click", capturarWebcam);
  }
  if (btnWebcamCancelar) {
    btnWebcamCancelar.addEventListener("click", () => {
      detenerWebcam();
      if (bloqueWebcam) bloqueWebcam.classList.add("d-none");
      habilitarBotonesSubida(true);
      if (estadoFoto) {
        estadoFoto.className = "alert alert-secondary mt-3 mb-0";
        estadoFoto.textContent = "Captura cancelada. Carga o toma una fotografía.";
      }
    });
  }

  if (btnCambiarFoto) {
    btnCambiarFoto.addEventListener("click", () => {
      detenerWebcam();
      if (bloqueWebcam) bloqueWebcam.classList.add("d-none");
      habilitarBotonesSubida(true);
      if (urlTemporal) {
        URL.revokeObjectURL(urlTemporal);
        urlTemporal = null;
      }
      imgPreview.removeAttribute("src");
      bloquePreview.classList.add("d-none");
      bloqueSubida.classList.remove("d-none");
      btnAnalizar.disabled = true;
      invalidarAnalisis();
      if (estadoFoto) {
        estadoFoto.className = "alert alert-secondary mt-3 mb-0";
        estadoFoto.textContent = "Carga o toma una fotografía para iniciar el análisis.";
      }
    });
  }

  if (btnAnalizar) {
    btnAnalizar.addEventListener("click", ejecutarAnalisisFoto);
  }

  const formEvaluacion = document.getElementById("form-evaluacion");
  const estadoEvaluacion = document.getElementById("estado-evaluacion");
  if (formEvaluacion && estadoEvaluacion) {
    formEvaluacion.addEventListener("submit", async (e) => {
      e.preventDefault();

      let modulo1 = null;
      try {
        const guardado = sessionStorage.getItem("cuidapata_modulo1");
        if (guardado) {
          modulo1 = JSON.parse(guardado);
        }
      } catch (_err) {
        modulo1 = null;
      }

      if (!modulo1 || !modulo1.clase) {
        estadoEvaluacion.className = "alert alert-warning mt-3 mb-0";
        estadoEvaluacion.classList.remove("d-none");
        estadoEvaluacion.textContent =
          "Primero debes cargar una fotografía válida y presionar \"Analizar fotografía\" en el paso 1.";
        return;
      }

      if (!window.CuidaPataSistemaExperto) {
        return;
      }

      const datos = new FormData(formEvaluacion);
      const entradas = {
        tipoHerida: modulo1.clase,
        sangrado: datos.get("sangrado") === "si",
        masDeUnDia: datos.get("tiempo") === "si",
        decaidoONoCome: datos.get("animo_apetito") === "si",
        hinchazonOPus: datos.get("infeccion") === "si"
      };

      try {
        const baseReglas = await window.CuidaPataSistemaExperto.cargarReglas();
        const resultadoExperto = window.CuidaPataSistemaExperto.evaluarUrgencia(entradas, baseReglas);

        sessionStorage.setItem(
          "cuidapata_resultado",
          JSON.stringify({
            modulo1,
            experto: resultadoExperto
          })
        );
        sessionStorage.removeItem("cuidapata_chat_historial");
        window.location.href = "resultado.html";
      } catch (error) {
        estadoEvaluacion.className = "alert alert-danger mt-3 mb-0";
        estadoEvaluacion.classList.remove("d-none");
        estadoEvaluacion.textContent =
          `No se pudieron evaluar las reglas (${error.message}). Verifica que estés ejecutando el proyecto desde un servidor HTTP local.`;
      }
    });
  }
}

/**
 * Renderiza en pages/resultado.html la salida combinada de los Módulos 1 y 2.
 */
function inicializarPaginaResultado() {
  const tarjetaUrgencia = document.getElementById("tarjeta-urgencia");
  if (!tarjetaUrgencia) {
    return;
  }

  let datosGuardados = null;
  try {
    const raw = sessionStorage.getItem("cuidapata_resultado");
    if (raw) {
      datosGuardados = JSON.parse(raw);
    }
  } catch (_e) {
    datosGuardados = null;
  }

  const avisoSinResultado = document.getElementById("aviso-sin-resultado");
  if (!datosGuardados || !datosGuardados.modulo1 || !datosGuardados.experto) {
    if (avisoSinResultado) {
      avisoSinResultado.classList.remove("d-none");
    }
    return;
  }

  const { modulo1, experto } = datosGuardados;
  const tituloUrgencia = document.getElementById("titulo-urgencia");
  const resumenHerida = document.getElementById("resumen-herida");
  const resumenConfianza = document.getElementById("resumen-confianza");
  const textoExplicacion = document.getElementById("texto-explicacion");
  const bloqueOrientacion = document.getElementById("bloque-orientacion");
  const textoOrientacion = document.getElementById("texto-orientacion");
  const listaReglas = document.getElementById("lista-reglas-activadas");
  const badgeValidacion = document.getElementById("badge-validacion-reglas");
  const badgeOrigen = document.getElementById("badge-origen-clasificacion");
  const btnVeterinarias = document.getElementById("btn-ir-veterinarias");

  tarjetaUrgencia.classList.remove("cp-urgencia-casa", "cp-urgencia-pronto", "cp-urgencia-ya");

  const pintarNivel = (texto, icono) => {
    tituloUrgencia.textContent = texto;
    const iconoUrgencia = document.getElementById("icono-urgencia");
    if (iconoUrgencia) iconoUrgencia.className = `bi bi-${icono}`;
  };
  if (experto.nivelUrgencia === "CUIDAR EN CASA") {
    tarjetaUrgencia.classList.add("cp-urgencia-casa");
    pintarNivel("CUIDAR EN CASA", "house-heart-fill");
  } else if (experto.nivelUrgencia === "IR PRONTO") {
    tarjetaUrgencia.classList.add("cp-urgencia-pronto");
    pintarNivel("IR PRONTO AL VETERINARIO", "clock-fill");
  } else {
    tarjetaUrgencia.classList.add("cp-urgencia-ya");
    pintarNivel("IR YA AL VETERINARIO", "exclamation-octagon-fill");
  }

  const pct = Math.round(modulo1.confianza * 100);
  resumenHerida.innerHTML = `<span class="cp-dato-etiqueta">Tipo de herida probable</span><strong class="cp-dato-valor">${modulo1.clase}</strong>`;
  resumenConfianza.innerHTML = `<span class="cp-dato-etiqueta">Confianza de la IA</span><strong class="cp-dato-valor">${pct} %</strong>`;

  if (badgeOrigen) {
    badgeOrigen.classList.remove("d-none");
    if (modulo1.esSimulacion) {
      badgeOrigen.className = "badge text-bg-warning";
      badgeOrigen.textContent = "Modo demostrativo: no se guarda en el historial";
    } else {
      badgeOrigen.className = "badge cp-nota";
      badgeOrigen.textContent = "Clasificación de IA (puede equivocarse)";
    }
  }

  // Las reglas deciden el nivel; si la foto pareció más grave, se dice en vez de ocultarlo.
  const NIVEL = { "CUIDAR EN CASA": 0, "IR PRONTO": 1, "IR YA": 2 };
  const NIVEL_IA = { amarillo: 1, rojo: 2 };
  if (NIVEL_IA[modulo1.urgenciaIA] > NIVEL[experto.nivelUrgencia]) {
    document.getElementById("aviso-urgencia-ia")?.classList.remove("d-none");
  }

  if (badgeValidacion) {
    badgeValidacion.textContent = experto.estadoValidacion;
  }

  textoExplicacion.textContent = experto.explicacion;
  bloqueOrientacion.classList.remove("d-none");
  textoOrientacion.textContent = experto.orientacion;

  listaReglas.innerHTML = "";
  if (experto.reglasActivadas && experto.reglasActivadas.length > 0) {
    for (const regla of experto.reglasActivadas) {
      const li = document.createElement("li");
      li.innerHTML = `<strong>${regla.id}</strong> (${regla.nivel}): ${regla.descripcion}`;
      listaReglas.appendChild(li);
    }
  } else {
    const li = document.createElement("li");
    li.textContent = "Regla de respaldo por seguridad (sin coincidencia exacta, se prioriza revisión veterinaria).";
    listaReglas.appendChild(li);
  }

  if (btnVeterinarias) {
    btnVeterinarias.innerHTML = experto.requiereVeterinaria
      ? '<i class="bi bi-geo-alt" aria-hidden="true"></i> Ver directorio completo de clínicas'
      : '<i class="bi bi-geo-alt" aria-hidden="true"></i> Ver directorio de clínicas (si aparecen signos de alarma)';
  }

  // Integración Etapa 6: si es IR PRONTO o IR YA, buscamos automáticamente la veterinaria más cercana.
  if (experto.requiereVeterinaria) {
    integrarBusquedaVeterinariaEnResultado();
  }
}

/**
 * Ejecuta automáticamente el Módulo 3 dentro de resultado.html cuando la urgencia
 * requiere acudir al veterinario (IR PRONTO o IR YA).
 */
async function integrarBusquedaVeterinariaEnResultado() {
  const seccionVet = document.getElementById("seccion-veterinaria-resultado");
  const estadoGpsRes = document.getElementById("estado-gps-resultado");
  const bloqueZonaRes = document.getElementById("bloque-zona-resultado");
  const selectZonaRes = document.getElementById("select-zona-resultado");
  const tarjetaClinica = document.getElementById("tarjeta-clinica-cercana");

  if (!seccionVet || !window.CuidaPataBusqueda || !window.CuidaPataGeolocalizacion) {
    return;
  }

  seccionVet.classList.remove("d-none");

  try {
    const datosClinicas = await window.CuidaPataBusqueda.cargarVeterinarias();
    const enLinea = window.CuidaPataGeolocalizacion.hayConexionInternet();

    function dibujarMasCercana(ubicacion, textoEstado) {
      estadoGpsRes.textContent = textoEstado;
      const cercanas = window.CuidaPataBusqueda.ordenarVeterinariasPorCercania(
        ubicacion,
        datosClinicas.veterinarias,
        1
      );
      const principal = cercanas[0];
      if (!principal) {
        return;
      }

      try {
        sessionStorage.setItem("cuidapata_ubicacion", JSON.stringify(ubicacion));
      } catch (_e) {
        // Ignorar
      }
      window.CuidaPataMiniMapa?.actualizar();

      const badgeDemo = principal.esDemostrativo
        ? `<span class="badge text-bg-warning ms-1">Registro demostrativo</span>`
        : "";
      const badgeCercana = principal.esDemostrativo
        ? ""
        : `<span class="badge text-bg-success"><i class="bi bi-star-fill" aria-hidden="true"></i> Más cercana</span>`;
      const botonLlegar =
        htmlComoLlegar(principal, enLinea) + (principal.esDemostrativo ? ENLACE_VETERINARIAS_REALES : "");

      tarjetaClinica.innerHTML = `
        <div class="border border-2 border-success rounded p-3 bg-light">
          <div class="mb-2">
            ${badgeCercana}${badgeDemo}
          </div>
          <h3 class="h5 fw-bold mb-1">${principal.nombre}</h3>
          <p class="mb-1"><strong>Dirección:</strong> ${principal.direccion}</p>
          <p class="mb-1"><strong>Teléfono:</strong> ${principal.telefono || "No disponible"}</p>
          <p class="mb-2"><strong>Distancia aproximada:</strong> ${principal.distanciaKm.toFixed(2).replace(".", ",")} km</p>
          <div class="d-grid d-sm-inline-block">${botonLlegar}</div>
        </div>
      `;
    }

    selectZonaRes.innerHTML = "";
    datosClinicas.zonasReferencia.forEach((zona, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = zona.nombre;
      selectZonaRes.appendChild(opt);
    });

    const zonaDefecto = datosClinicas.zonasReferencia[0];
    dibujarMasCercana(
      zonaDefecto,
      `Mostrando clínica más cercana desde: ${zonaDefecto.nombre}. Intentando obtener tu GPS...`
    );

    selectZonaRes.addEventListener("change", () => {
      const z = datosClinicas.zonasReferencia[Number(selectZonaRes.value)];
      dibujarMasCercana(z, `Calculado desde zona elegida: ${z.nombre}.`);
    });

    try {
      const gps = await window.CuidaPataGeolocalizacion.obtenerUbicacionGPS({ timeout: 4000 });
      bloqueZonaRes.classList.add("d-none");
      dibujarMasCercana(
        gps,
        `Ubicación GPS obtenida (precisión aproximada ±${gps.precisionMetros} m).`
      );
    } catch (_errGps) {
      bloqueZonaRes.classList.remove("d-none");
      dibujarMasCercana(
        zonaDefecto,
        "No se obtuvo permiso GPS; elige tu zona de referencia para ajustar la clínica más cercana."
      );
    }
  } catch (error) {
    estadoGpsRes.textContent = `No se pudo cargar el directorio de clínicas (${error.message}).`;
  }
}

/**
 * Inicializa el Módulo 3 (Geolocalización, Mapa y Búsqueda) en pages/veterinarias.html.
 */
async function inicializarPaginaVeterinarias() {
  const listaContenedor = document.getElementById("lista-veterinarias");
  const selectZona = document.getElementById("select-zona-referencia");
  const btnGps = document.getElementById("btn-obtener-gps");
  const estadoGps = document.getElementById("estado-gps");
  const mapaContenedor = document.getElementById("mapa-veterinarias");
  const avisoDatos = document.getElementById("aviso-datos-clinicas");

  if (!listaContenedor || !window.CuidaPataBusqueda || !window.CuidaPataGeolocalizacion) {
    return;
  }

  let datosClinicas = null;
  let mapaLeaflet = null;
  let capaMarcadores = null;

  function actualizarMapa(ubicacionUsuario, clinicasOrdenadas) {
    const enLinea = window.CuidaPataGeolocalizacion.hayConexionInternet();
    if (!enLinea || typeof window.L === "undefined") {
      if (mapaLeaflet) {
        mapaLeaflet.remove();
        mapaLeaflet = null;
        capaMarcadores = null;
      }
      mapaContenedor.style.padding = "1.25rem";
      mapaContenedor.innerHTML = `
        <div>
          <p class="fw-bold mb-1"><i class="bi bi-wifi-off" aria-hidden="true"></i> Sin conexión a Internet o mapa no disponible</p>
          <p class="text-muted small mb-0">
            El mapa interactivo requiere Internet, pero el cálculo de distancia Haversine y la lista ordenada de clínicas siguen funcionando localmente.
          </p>
        </div>
      `;
      return;
    }

    if (!mapaLeaflet) {
      mapaContenedor.innerHTML = "";
      mapaContenedor.style.padding = "0";
      mapaLeaflet = window.L.map("mapa-veterinarias").setView(
        [ubicacionUsuario.latitud, ubicacionUsuario.longitud],
        14
      );
      window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap"
      }).addTo(mapaLeaflet);
      capaMarcadores = window.L.layerGroup().addTo(mapaLeaflet);
    } else {
      capaMarcadores.clearLayers();
      mapaLeaflet.setView([ubicacionUsuario.latitud, ubicacionUsuario.longitud], 14);
    }

    // Marcador de ubicación del usuario
    window.L.circleMarker([ubicacionUsuario.latitud, ubicacionUsuario.longitud], {
      radius: 9,
      color: "#14284B",
      fillColor: "#3F7772",
      fillOpacity: 0.9
    })
      .bindPopup("<strong>Tu ubicación actual / zona elegida</strong>")
      .addTo(capaMarcadores);

    // Marcadores de las clínicas
    for (const c of clinicasOrdenadas) {
      window.L.marker([c.latitud, c.longitud])
        .bindPopup(
          `<strong>${c.nombre}</strong><br>${c.direccion}<br>Distancia: ${c.distanciaKm.toFixed(2)} km`
        )
        .addTo(capaMarcadores);
    }
  }

  function renderizarListado(ubicacionUsuario, elegidaPorUsuario = false) {
    if (elegidaPorUsuario) {
      try {
        sessionStorage.setItem("cuidapata_ubicacion", JSON.stringify(ubicacionUsuario));
      } catch (_e) {
        // Ignorar
      }
    }
    const ordenadas = window.CuidaPataBusqueda.ordenarVeterinariasPorCercania(
      ubicacionUsuario,
      datosClinicas.veterinarias
    );
    const enLinea = window.CuidaPataGeolocalizacion.hayConexionInternet();

    listaContenedor.innerHTML = "";
    ordenadas.forEach((clinica, indice) => {
      const tarjeta = document.createElement("article");
      tarjeta.className = indice === 0 ? "border border-2 border-success rounded p-3 bg-light" : "border rounded p-3";

      const badgeMasCercana =
        indice === 0 && !clinica.esDemostrativo
          ? `<span class="badge text-bg-success me-2"><i class="bi bi-star-fill" aria-hidden="true"></i> Más cercana</span>`
          : "";
      const badgeDemo = clinica.esDemostrativo
        ? `<span class="badge text-bg-warning">Registro demostrativo</span>`
        : "";

      const botonComoLlegar = htmlComoLlegar(clinica, enLinea);

      tarjeta.innerHTML = `
        <div class="mb-2">${badgeMasCercana}${badgeDemo}</div>
        <h3 class="h5 fw-bold mb-1">${clinica.nombre}</h3>
        <p class="mb-1"><strong>Dirección:</strong> ${clinica.direccion}</p>
        <p class="mb-1"><strong>Teléfono:</strong> ${clinica.telefono || "No disponible"}</p>
        <p class="mb-2"><strong>Distancia aproximada:</strong> ${clinica.distanciaKm.toFixed(2).replace(".", ",")} km</p>
        <div class="d-grid d-sm-inline-block">${botonComoLlegar}</div>
      `;
      listaContenedor.appendChild(tarjeta);
    });

    actualizarMapa(ubicacionUsuario, ordenadas);
  }

  try {
    datosClinicas = await window.CuidaPataBusqueda.cargarVeterinarias();
    if (avisoDatos) {
      avisoDatos.innerHTML = `<strong><i class="bi bi-exclamation-triangle" aria-hidden="true"></i> Directorio de clínicas:</strong> ${datosClinicas.estadoDatos}`;
      if (datosClinicas.veterinarias.some((v) => v.esDemostrativo)) {
        avisoDatos.innerHTML += `<br>${ENLACE_VETERINARIAS_REALES}`;
      }
    }

    selectZona.innerHTML = "";
    datosClinicas.zonasReferencia.forEach((zona, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = zona.nombre;
      selectZona.appendChild(opt);
    });

    // Si ya viene una ubicación de resultado.html, la reutilizamos automáticamente
    let ubicacionInicial = datosClinicas.zonasReferencia[0];
    let mensajeInicial = `Mostrando distancias desde: ${ubicacionInicial.nombre}. Pulsa "Usar mi ubicación GPS" para usar tu posición exacta.`;
    try {
      const ubiGuardada = sessionStorage.getItem("cuidapata_ubicacion");
      if (ubiGuardada) {
        const parsed = JSON.parse(ubiGuardada);
        if (parsed && typeof parsed.latitud === "number" && typeof parsed.longitud === "number") {
          ubicacionInicial = parsed;
          mensajeInicial = parsed.nombre
            ? `Mostrando distancias desde: ${parsed.nombre}.`
            : "Mostrando distancias desde tu ubicación obtenida en la evaluación.";
        }
      }
    } catch (_e) {
      // Ignorar si sessionStorage no está disponible
    }

    estadoGps.className = "alert alert-info mt-3 mb-0";
    estadoGps.textContent = mensajeInicial;
    renderizarListado(ubicacionInicial);

    selectZona.addEventListener("change", () => {
      const zona = datosClinicas.zonasReferencia[Number(selectZona.value)];
      estadoGps.className = "alert alert-info mt-3 mb-0";
      estadoGps.textContent = `Mostrando distancias desde zona de referencia: ${zona.nombre}.`;
      renderizarListado(zona, true);
    });

    btnGps.addEventListener("click", async () => {
      btnGps.disabled = true;
      estadoGps.className = "alert alert-info cp-cargando mt-3 mb-0";
      estadoGps.textContent = "Solicitando ubicación GPS al dispositivo...";

      try {
        const ubicacion = await window.CuidaPataGeolocalizacion.obtenerUbicacionGPS();
        estadoGps.className = "alert alert-success mt-3 mb-0";
        estadoGps.textContent =
          `Ubicación GPS obtenida (lat: ${ubicacion.latitud.toFixed(4)}, lon: ${ubicacion.longitud.toFixed(4)}, precisión ±${ubicacion.precisionMetros} m).`;
        renderizarListado(ubicacion, true);
      } catch (error) {
        estadoGps.className = "alert alert-warning mt-3 mb-0";
        estadoGps.textContent = error.message;
      } finally {
        btnGps.disabled = false;
      }
    });
  } catch (error) {
    estadoGps.className = "alert alert-danger mt-3 mb-0";
    if (avisoDatos) avisoDatos.classList.add("d-none");
    listaContenedor.innerHTML = `<div class="cp-estado"><i class="bi bi-inbox" aria-hidden="true"></i><p>No hay clínicas para mostrar.</p></div>`;
    estadoGps.textContent = `Error al cargar clínicas (${error.message}). Ejecuta el proyecto con un servidor HTTP local.`;
  }
}

/**
 * Muestra u oculta el aviso de modo sin conexión (#aviso-offline) si existe en la página.
 */
function inicializarIndicadorConexion() {
  const avisoOffline = document.getElementById("aviso-offline");
  if (!avisoOffline) {
    return;
  }
  const actualizar = () => {
    avisoOffline.classList.toggle("d-none", navigator.onLine !== false);
  };
  actualizar();
  window.addEventListener("online", actualizar);
  window.addEventListener("offline", actualizar);
}

/**
 * Inicializa el botón PROBAR SISTEMA con la lógica real de la Etapa 7.
 */
function inicializarBotonPruebas() {
  if (window.CuidaPataPruebas && window.CuidaPataPruebas.inicializarBotonPruebas) {
    window.CuidaPataPruebas.inicializarBotonPruebas();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  inicializarIndicadorConexion();
  inicializarModuloAnalizar();
  inicializarPaginaResultado();
  inicializarPaginaVeterinarias();
  inicializarBotonPruebas();
});
