/* ============================================================================
   CuidaPata — Asistente IA: lógica de chat y contexto (Etapa 8)
   ----------------------------------------------------------------------------
   Responsabilidades:
   1. Gestionar la interfaz de conversación (historial, burbujas, indicadores).
   2. Obtener contexto de los 3 módulos y pasárselo al servicio IA.
   3. Mantener historial en sessionStorage durante la sesión.
   4. Mostrar estado de conexión del backend.
   5. Mensaje de bienvenida contextual según datos disponibles.
   ============================================================================ */

"use strict";

(function (global) {
  const STORAGE_KEY = "cuidapata_chat_historial";
  const MAX_HISTORIAL = 20;

  let elementos = {};
  let historial = [];
  let enviando = false;

  /**
   * Inicializa el asistente en la página chat.html.
   */
  function inicializarAsistente() {
    cachearElementos();
    cargarHistorial();
    vincularEventos();
    verificarBackendYSaludar();
  }

  function cachearElementos() {
    elementos = {
      contenedorChat: document.getElementById("chat-contenedor"),
      listaMensajes: document.getElementById("chat-mensajes"),
      formulario: document.getElementById("chat-formulario"),
      input: document.getElementById("chat-input"),
      btnEnviar: document.getElementById("chat-btn-enviar"),
      indicador: document.getElementById("chat-indicador"),
      estadoBackend: document.getElementById("chat-estado-backend"),
      btnLimpiar: document.getElementById("chat-btn-limpiar")
    };
  }

  function vincularEventos() {
    if (elementos.formulario) {
      elementos.formulario.addEventListener("submit", manejarEnvio);
    }
    if (elementos.btnLimpiar) {
      elementos.btnLimpiar.addEventListener("click", limpiarConversacion);
    }
    if (elementos.input) {
      elementos.input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          manejarEnvio(e);
        }
      });
    }
  }

  async function verificarBackendYSaludar() {
    const disponible = await global.CuidaPataServicioIA.verificarBackend();
    actualizarEstadoBackend(disponible);

    if (historial.length === 0) {
      const mensajeBienvenida = construirBienvenida();
      agregarMensaje("asistente", mensajeBienvenida, false);
    } else {
      renderizarHistorial();
    }
  }

  function construirBienvenida() {
    const ctx = global.CuidaPataServicioIA.construirContexto();
    let msg = "¡Hola! Soy el Asistente IA de CuidaPata.\n\n";

    if (ctx.modulo1?.clase) {
      const pct = ctx.modulo1.confianza ? Math.round(ctx.modulo1.confianza * 100) : "?";
      msg += `Veo que analizaste una fotografía: **${ctx.modulo1.clase}** (confianza ${pct}%${ctx.modulo1.esSimulacion ? " · modo demo" : ""}).\n`;
    }
    if (ctx.experto?.nivelUrgencia) {
      msg += `El sistema experto determinó: **${ctx.experto.nivelUrgencia}**.\n`;
      if (ctx.experto.explicacion) msg += `${ctx.experto.explicacion}\n`;
    }
    if (ctx.veterinarias?.length) {
      msg += `Hay ${ctx.veterinarias.length} clínicas cercanas cargadas.\n`;
    }

    if (!ctx.modulo1?.clase && !ctx.experto?.nivelUrgencia) {
      msg += "Aún no hay resultados de análisis. Puedes:\n";
      msg += "1. Ir a **Analizar herida** para subir una foto y responder las 4 preguntas.\n";
      msg += "2. Preguntarme dudas generales sobre heridas en mascotas.\n";
      msg += "3. Consultar **Veterinarias** para ver clínicas cercanas.\n";
    } else {
      msg += "\n¿En qué te ayudo? Puedes preguntarme:\n";
      msg += "• Qué significa el nivel de urgencia.\n";
      msg += "• Qué reglas se aplicaron.\n";
      msg += "• Qué hacer mientras vas al veterinario.\n";
      msg += "• Cuál clínica te queda más cerca.\n";
    }

    msg += "\n**Recuerda:** no doy diagnósticos ni receto medicamentos. Siempre prioriza la evaluación veterinaria.";
    return msg;
  }

  async function manejarEnvio(e) {
    e.preventDefault();
    if (enviando) return;

    const texto = elementos.input?.value?.trim();
    if (!texto) return;

    enviando = true;
    setEstadoEnviando(true);
    const historialPrevio = historial.slice(-6);
    agregarMensaje("usuario", texto, true);
    elementos.input.value = "";
    elementos.input.focus();

    try {
      const ctx = global.CuidaPataServicioIA.construirContexto();
      ctx.historial = historialPrevio;

      const { respuesta } = await global.CuidaPataServicioIA.enviarMensaje({
        mensaje: texto,
        contexto: ctx
      });

      agregarMensaje("asistente", respuesta, true);
      global.CuidaPataComun?.actualizarGuardado();
    } catch (error) {
      agregarMensaje("asistente", `No pude obtener respuesta: ${error.message}\n\nSi tu mascota presenta signos de alarma, no esperes al asistente: acude al veterinario.`, false);
    } finally {
      enviando = false;
      setEstadoEnviando(false);
    }
  }

  function agregarMensaje(rol, texto, guardar = true) {
    const mensaje = { rol, texto, timestamp: Date.now() };
    if (guardar) {
      historial.push(mensaje);
      if (historial.length > MAX_HISTORIAL) historial.shift();
      guardarHistorial();
    }
    renderizarMensaje(mensaje);
    scrollAbajo();
  }

  function renderizarMensaje(m) {
    if (!elementos.listaMensajes) return;

    const burbuja = document.createElement("div");
    burbuja.className = `chat-burbuja ${m.rol === "usuario" ? "chat-usuario" : "chat-asistente"}`;

    const avatar = m.rol === "usuario" ? "person-fill" : "robot";
    const nombre = m.rol === "usuario" ? "Tú" : "CuidaPata IA";

    // Formato simple: convertir **negrita** y saltos de línea
    const html = textoAHtml(m.texto);

    burbuja.innerHTML = `
      <div class="chat-burbuja-header">
        <i class="chat-avatar bi bi-${avatar}" aria-hidden="true"></i>
        <strong class="chat-nombre">${nombre}</strong>
      </div>
      <div class="chat-burbuja-texto">${html}</div>
    `;

    elementos.listaMensajes.appendChild(burbuja);
    if (m.rol === "asistente") global.CuidaPataMiniMapa?.ofrecer(m.texto);
  }

  function renderizarHistorial() {
    if (!elementos.listaMensajes) return;
    elementos.listaMensajes.innerHTML = "";
    historial.forEach(m => renderizarMensaje(m));
    scrollAbajo();
  }

  function textoAHtml(texto) {
    return String(texto)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
  }

  function scrollAbajo() {
    if (elementos.contenedorChat) {
      elementos.contenedorChat.scrollTop = elementos.contenedorChat.scrollHeight;
    }
  }

  function setEstadoEnviando(enviando) {
    if (elementos.btnEnviar) elementos.btnEnviar.disabled = enviando;
    if (elementos.input) elementos.input.disabled = enviando;
    if (elementos.indicador) elementos.indicador.classList.toggle("d-none", !enviando);
  }

  function actualizarEstadoBackend(ok) {
    if (!elementos.estadoBackend) return;
    elementos.estadoBackend.className = `badge ${ok ? "text-bg-success" : "text-bg-danger"}`;
    elementos.estadoBackend.innerHTML = ok
      ? '<i class="bi bi-check-circle" aria-hidden="true"></i> Asistente disponible'
      : '<i class="bi bi-x-octagon" aria-hidden="true"></i> Asistente no disponible';
  }

  function limpiarConversacion() {
    historial = [];
    guardarHistorial();
    if (elementos.listaMensajes) elementos.listaMensajes.innerHTML = "";
    const bienvenida = construirBienvenida();
    agregarMensaje("asistente", bienvenida, false);
    global.CuidaPataComun?.actualizarGuardado();
  }

  function cargarHistorial() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) historial = JSON.parse(raw);
    } catch (_e) {
      historial = [];
    }
  }

  function guardarHistorial() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(historial));
    } catch (_e) { /* ignorar */ }
  }

  global.CuidaPataAsistenteIA = {
    inicializarAsistente,
    agregarMensaje,
    limpiarConversacion
  };
})(typeof window !== "undefined" ? window : globalThis);