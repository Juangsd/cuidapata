/* CuidaPata — pages/historial.html: mascotas y sus consultas */
"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const { api, crear, icono, mostrarEstado, obtenerUsuario, reducirFoto, CLAVE_MASCOTA } = window.CuidaPataComun;
  const porId = (id) => document.getElementById(id);
  const LIMITE = 5;
  const COLOR_URGENCIA = { "CUIDAR EN CASA": "text-bg-success", "IR PRONTO": "text-bg-warning", "IR YA": "text-bg-danger" };
  const CLASE_URGENCIA = { "CUIDAR EN CASA": "cp-consulta-casa", "IR PRONTO": "cp-consulta-pronto", "IR YA": "cp-consulta-ya" };
  const estado = porId("estado-historial");
  const lista = porId("lista-mascotas");
  const zona = porId("lista-consultas");
  const paginacion = porId("paginacion-consultas");
  const formulario = porId("form-mascota");
  let mascotas = [];
  let elegida = null;
  let turno = 0; // descarta respuestas de una mascota o página que ya no se muestra

  mostrarEstado(estado, "cargando", "Cargando tu historial…");
  const usuario = await obtenerUsuario();
  if (!usuario) {
    mostrarEstado(estado, "vacio", "Inicia sesión para registrar mascotas y ver su historial.",
      crear("a", { className: "btn btn-cp-primario", href: "login.html?volver=historial.html", textContent: "Iniciar sesión" }));
    return;
  }
  const puedeValidar = usuario.rol !== "dueno";
  const puedeEditar = usuario.rol !== "veterinario";
  porId("titulo-mascotas").textContent = { dueno: "Mis mascotas", veterinario: "Mascotas vinculadas", admin: "Todas las mascotas" }[usuario.rol];
  porId("btn-nueva-mascota").classList.toggle("d-none", !puedeEditar);

  function edadLegible(meses) {
    if (meses === null) return null;
    return meses < 12 ? `${meses} meses` : `${Math.floor(meses / 12)} años`;
  }

  function fotoDe(m) {
    const provisional = () => crear("span", { className: "cp-foto-mascota" }, icono("heart-pulse"));
    if (!m.tiene_foto) return provisional();
    const img = crear("img", {
      className: "cp-foto-mascota", alt: "", crossOrigin: "use-credentials",
      src: `${window.CuidaPataServicioIA.obtenerBackendUrl()}/api/mascotas/${m.id}/foto?v=${Date.now()}`
    });
    img.addEventListener("error", () => img.replaceWith(provisional()));
    return img;
  }

  function pintarMascotas() {
    if (!mascotas.length) {
      mostrarEstado(lista, "vacio", puedeEditar ? "Aún no has registrado mascotas." : "Todavía no tienes mascotas vinculadas.");
      return;
    }
    lista.replaceChildren(crear("div", { className: "list-group" }, ...mascotas.map((m) => {
      const activa = m.id === elegida;
      const detalle = [m.especie, m.raza, edadLegible(m.edad_meses), m.peso_kg && `${m.peso_kg} kg`, usuario.rol !== "dueno" && `de ${m.dueno}`];
      const boton = crear("button", { type: "button", className: `list-group-item list-group-item-action d-flex align-items-center gap-3${activa ? " active" : ""}` },
        fotoDe(m), crear("span", {}, crear("strong", { className: "d-block", textContent: m.nombre }),
          crear("small", { textContent: detalle.filter(Boolean).join(" · ") })));
      if (activa) boton.setAttribute("aria-current", "true");
      boton.addEventListener("click", () => elegir(m.id));
      return boton;
    })));
  }

  const fechaLegible = (iso) => new Date(iso).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" });

  /** Estado de validación, con el botón "Validar" para veterinario y admin. */
  function validacion(c) {
    const zonaEstado = crear("div", { className: "d-flex flex-wrap align-items-center gap-2 mt-2" });
    const pintar = () => {
      zonaEstado.replaceChildren(c.validada
        ? crear("span", { className: "badge text-bg-success", title: fechaLegible(c.fecha_validacion) }, icono("patch-check"), " Validada")
        : crear("span", { className: "badge text-bg-secondary" }, icono("hourglass-split"), " Sin validar"));
      if (c.validada || !puedeValidar) return;
      const boton = crear("button", { type: "button", className: "btn btn-outline-success btn-sm", textContent: "Validar" });
      const aviso = crear("span", { className: "small text-danger" });
      boton.addEventListener("click", async () => {
        boton.disabled = true;
        try {
          Object.assign(c, await api(`/api/consultas/${c.id}/validar`, { metodo: "PATCH" }));
          pintar();
        } catch (error) {
          aviso.textContent = error.message;
          boton.disabled = false;
        }
      });
      zonaEstado.append(boton, aviso);
    };
    pintar();
    return zonaEstado;
  }

  function tarjeta(c) {
    const deChat = c.tipo === "chat";
    return crear("article", { className: `cp-consulta ${CLASE_URGENCIA[c.urgencia] || ""}` },
      crear("div", { className: "d-flex flex-wrap align-items-center gap-2 mb-2" },
        c.urgencia ? crear("span", { className: `badge fs-6 ${COLOR_URGENCIA[c.urgencia] || "text-bg-secondary"}`, textContent: c.urgencia }) : null,
        crear("time", { className: "small text-muted ms-auto", dateTime: c.fecha, textContent: fechaLegible(c.fecha) })),
      crear("h3", { className: "h5 fw-bold mb-1", textContent: c.porcentaje === null ? c.condicion : `${c.condicion} (${c.porcentaje} %)` }),
      crear("p", { className: "mb-0 small cp-texto-libre", textContent: c.recomendacion }),
      crear("div", { className: "d-flex flex-wrap gap-2 mt-2" },
        crear("span", { className: "badge cp-nota" }, icono(deChat ? "chat-dots" : "camera"), deChat ? " Chat" : " Imagen"),
        crear("span", { className: "badge cp-nota", textContent: c.origen === "veterinario" ? "Registrada por veterinario" : "Orientación de IA" })),
      validacion(c));
  }

  async function cargarConsultas(pagina = 1) {
    const mio = ++turno;
    paginacion.replaceChildren();
    mostrarEstado(zona, "cargando", "Cargando consultas…");
    try {
      const { consultas, total } = await api(`/api/mascotas/${elegida}/consultas?pagina=${pagina}&limite=${LIMITE}`);
      if (mio !== turno) return;
      if (!total) {
        mostrarEstado(zona, "vacio", "Aún no hay historial. Las consultas que guardes de esta mascota aparecerán aquí.",
          crear("a", { className: "btn btn-cp-primario", href: "analizar.html", textContent: "Analizar una herida" }));
        return;
      }
      zona.replaceChildren(crear("div", { className: "d-flex flex-column gap-3" }, ...consultas.map(tarjeta)));
      const paginas = Math.ceil(total / LIMITE);
      if (paginas < 2) return;
      const ir = (texto, destino) => {
        const b = crear("button", { type: "button", className: "btn btn-outline-secondary btn-sm", textContent: texto, disabled: destino < 1 || destino > paginas });
        b.addEventListener("click", () => cargarConsultas(destino));
        return b;
      };
      paginacion.replaceChildren(ir("Más recientes", pagina - 1),
        crear("span", { className: "small text-muted", textContent: `Página ${pagina} de ${paginas}` }), ir("Más antiguas", pagina + 1));
    } catch (error) {
      if (mio === turno) mostrarEstado(zona, "error", error.message);
    }
  }

  function elegir(id) {
    elegida = id;
    const m = mascotas.find((x) => x.id === id);
    porId("titulo-consultas").textContent = m ? `Historial de ${m.nombre}` : "Historial";
    porId("acciones-mascota").classList.toggle("d-none", !m || !puedeEditar);
    pintarMascotas();
    if (m) {
      sessionStorage.setItem(CLAVE_MASCOTA, String(id));
      cargarConsultas();
    } else {
      turno++;
      sessionStorage.removeItem(CLAVE_MASCOTA);
      paginacion.replaceChildren();
      mostrarEstado(zona, "vacio", "Elige o registra una mascota para ver su historial.");
    }
  }

  async function cargarMascotas(preferida) {
    ({ mascotas } = await api("/api/mascotas"));
    elegir((mascotas.find((m) => m.id === preferida) || mascotas[0])?.id ?? null);
  }

  let editando = null;
  function abrirFormulario(m) {
    editando = m?.id ?? null;
    formulario.reset();
    formulario.classList.remove("was-validated");
    porId("estado-mascota").replaceChildren();
    porId("titulo-modal-mascota").textContent = m ? "Editar mascota" : "Registrar mascota";
    if (m) for (const campo of ["nombre", "especie", "raza", "edad_meses", "peso_kg"]) formulario.elements[campo].value = m[campo] ?? "";
    bootstrap.Modal.getOrCreateInstance(porId("modal-mascota")).show();
  }

  porId("btn-nueva-mascota").addEventListener("click", () => abrirFormulario(null));
  porId("btn-editar-mascota").addEventListener("click", () => abrirFormulario(mascotas.find((m) => m.id === elegida)));
  porId("btn-borrar-mascota").addEventListener("click", () => {
    porId("nombre-a-borrar").textContent = mascotas.find((m) => m.id === elegida).nombre;
    porId("estado-borrar").replaceChildren();
    bootstrap.Modal.getOrCreateInstance(porId("modal-borrar")).show();
  });

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    formulario.classList.add("was-validated");
    if (!formulario.checkValidity()) return;
    const campos = formulario.elements;
    const aviso = porId("estado-mascota");
    const boton = porId("btn-guardar-mascota");
    const cifra = (v) => (v === "" ? null : Number(v));
    boton.disabled = true;
    mostrarEstado(aviso, "cargando", "Guardando…");
    try {
      const { mascota } = await api(editando ? `/api/mascotas/${editando}` : "/api/mascotas", {
        metodo: editando ? "PUT" : "POST",
        cuerpo: {
          nombre: campos.nombre.value, especie: campos.especie.value, raza: campos.raza.value,
          edad_meses: cifra(campos.edad_meses.value), peso_kg: cifra(campos.peso_kg.value)
        }
      });
      editando = mascota.id; // si falla la foto, reintentar no duplica la mascota
      if (campos.foto.files[0]) {
        await api(`/api/mascotas/${mascota.id}/foto`, { metodo: "PUT", cuerpo: await reducirFoto(campos.foto.files[0], 800) });
      }
      await cargarMascotas(mascota.id);
      bootstrap.Modal.getInstance(porId("modal-mascota")).hide();
    } catch (error) {
      mostrarEstado(aviso, "error", error.message);
    } finally {
      boton.disabled = false;
    }
  });

  porId("btn-eliminar-cuenta").addEventListener("click", () => {
    porId("estado-cuenta").replaceChildren();
    bootstrap.Modal.getOrCreateInstance(porId("modal-cuenta")).show();
  });
  porId("btn-confirmar-cuenta").addEventListener("click", async (evento) => {
    evento.target.disabled = true;
    try {
      await api("/api/auth/cuenta", { metodo: "DELETE" });
      sessionStorage.clear();
      window.location.href = "../index.html";
    } catch (error) {
      evento.target.disabled = false;
      mostrarEstado(porId("estado-cuenta"), "error", error.message);
    }
  });

  porId("btn-confirmar-borrado").addEventListener("click", async (evento) => {
    evento.target.disabled = true;
    try {
      await api(`/api/mascotas/${elegida}`, { metodo: "DELETE" });
      await cargarMascotas();
      bootstrap.Modal.getInstance(porId("modal-borrar")).hide();
    } catch (error) {
      mostrarEstado(porId("estado-borrar"), "error", error.message);
    } finally {
      evento.target.disabled = false;
    }
  });

  try {
    await cargarMascotas(Number(sessionStorage.getItem(CLAVE_MASCOTA)));
    estado.classList.add("d-none");
    porId("contenido-historial").classList.remove("d-none");
  } catch (error) {
    mostrarEstado(estado, "error", error.message);
  }
});
