/* CuidaPata — Mini-mapa de clínicas dentro de resultado.html y chat.html.
   Leaflet y las teselas se piden solo cuando el mapa se despliega y queda a la vista. */
"use strict";

(function (global) {
  const LEAFLET = "https://unpkg.com/leaflet@1.9.4/dist/leaflet";
  const SRI = {
    css: "sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H",
    js: "sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH"
  };
  const MAXIMO = 5;
  const HAY_URGENCIA = /IR YA|IR PRONTO|urgente|emergencia|inmediat|acude al veterinario/i;

  const porId = (id) => document.getElementById(id);
  const crear = (etiqueta, props, ...hijos) => {
    const nodo = Object.assign(document.createElement(etiqueta), props);
    nodo.append(...hijos);
    return nodo;
  };
  let mapa = null;
  let capa = null;
  let descarga = null;
  let visible = false;
  let turno = 0;

  function cargarLeaflet() {
    if (global.L) return Promise.resolve();
    const pedir = (nodo) => new Promise((listo, fallo) => {
      nodo.crossOrigin = "anonymous";
      nodo.onload = listo;
      nodo.onerror = () => { nodo.remove(); fallo(new Error("Leaflet no disponible")); };
      document.head.append(nodo);
    });
    descarga ||= Promise.all([
      pedir(crear("link", { rel: "stylesheet", href: `${LEAFLET}.css`, integrity: SRI.css })),
      pedir(crear("script", { src: `${LEAFLET}.js`, integrity: SRI.js }))
    ]).catch((error) => { descarga = null; throw error; });
    return descarga;
  }

  function leerSesion(clave) {
    try {
      return JSON.parse(sessionStorage.getItem(clave));
    } catch (_e) {
      return null;
    }
  }

  function contenidoPopup(c) {
    const caja = crear("div", {}, crear("strong", { textContent: c.nombre }),
      crear("div", { textContent: `A ${c.distanciaKm.toFixed(2).replace(".", ",")} km en línea recta` }));
    caja.append(c.esDemostrativo
      ? crear("span", { className: "badge text-bg-warning mt-1", textContent: "Clínica de demostración" })
      : crear("a", {
        href: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${c.latitud},${c.longitud}`)}`,
        target: "_blank", rel: "noopener noreferrer", textContent: "Cómo llegar"
      }));
    return caja;
  }

  function mostrarVacio(detalle = "") {
    mapa?.remove();
    mapa = capa = null;
    porId("origen-mini-mapa").textContent = "";
    porId("mini-mapa-clinicas").replaceChildren(crear("div", { className: "cp-estado" },
      crear("img", { src: "../iconos/clinica.svg", width: 72, height: 72, alt: "" }),
      crear("p", { textContent: `No hay clínicas cercanas disponibles.${detalle}` })));
  }

  async function pintar() {
    const mio = ++turno;
    try {
      const { veterinarias, zonasReferencia } = await global.CuidaPataBusqueda.cargarVeterinarias();
      const guardada = leerSesion("cuidapata_ubicacion");
      const ubicacion = typeof guardada?.latitud === "number" && typeof guardada?.longitud === "number" ? guardada : zonasReferencia?.[0];
      const clinicas = ubicacion ? global.CuidaPataBusqueda.ordenarVeterinariasPorCercania(ubicacion, veterinarias, MAXIMO) : [];
      if (clinicas.length) await cargarLeaflet();
      if (mio !== turno) return;
      if (!clinicas.length) return mostrarVacio();

      const { L } = global;
      const centro = [ubicacion.latitud, ubicacion.longitud];
      if (!mapa) {
        porId("mini-mapa-clinicas").replaceChildren();
        // Sin zoom con la rueda: atraparía el desplazamiento de la página.
        mapa = L.map("mini-mapa-clinicas", { scrollWheelZoom: false });
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
        }).addTo(mapa);
        capa = L.layerGroup().addTo(mapa);
      }
      mapa.invalidateSize();
      capa.clearLayers();
      mapa.fitBounds([centro, ...clinicas.map((c) => [c.latitud, c.longitud])], { padding: [30, 30], maxZoom: 16 });
      L.circleMarker(centro, { radius: 9, color: "#14284B", fillColor: "#D7A62A", fillOpacity: 0.95, interactive: false }).addTo(capa);
      for (const c of clinicas) {
        L.marker([c.latitud, c.longitud], { title: c.nombre, alt: c.nombre }).bindPopup(contenidoPopup(c), { maxWidth: 200, autoPanPaddingTopLeft: [50, 8] }).addTo(capa);
      }
      porId("origen-mini-mapa").textContent = `Punto dorado: ${ubicacion.nombre || "tu ubicación"}. Se muestran las ${clinicas.length} clínicas más cercanas.`;
    } catch (_e) {
      if (mio === turno) mostrarVacio(" Revisa tu conexión y vuelve a abrir el mapa.");
    }
  }

  function alternar(abrir) {
    porId("panel-mini-mapa").classList.toggle("d-none", !abrir);
    const boton = porId("btn-mini-mapa");
    boton.setAttribute("aria-expanded", String(abrir));
    porId("texto-btn-mini-mapa").textContent = abrir ? "Ocultar mapa" : "Ver clínicas cercanas";
    visible = false;
    if (!abrir) return;
    const empezar = () => { visible = true; return pintar(); };
    if (!global.IntersectionObserver) return empezar();
    const observador = new global.IntersectionObserver((entradas) => {
      if (!entradas.some((e) => e.isIntersecting)) return;
      observador.disconnect();
      empezar();
    });
    observador.observe(porId("mini-mapa-clinicas"));
  }

  /** Vuelve a dibujar el mapa abierto cuando cambia la ubicación (js/app.js). */
  function actualizar() {
    return visible ? pintar() : undefined;
  }

  /** En el chat, el botón aparece si la respuesta habla de acudir pronto (js/asistente_ia.js). */
  function ofrecer(respuesta) {
    if (HAY_URGENCIA.test(respuesta)) porId("bloque-mini-mapa")?.classList.remove("d-none");
  }

  document.addEventListener("DOMContentLoaded", () => {
    const boton = porId("btn-mini-mapa");
    if (!boton) return;
    boton.addEventListener("click", () => alternar(porId("panel-mini-mapa").classList.contains("d-none")));
    const resultado = leerSesion("cuidapata_resultado");
    const conviene = resultado?.experto?.requiereVeterinaria || ["amarillo", "rojo"].includes(resultado?.modulo1?.urgenciaIA);
    if (conviene && "abrirSiUrgente" in porId("bloque-mini-mapa").dataset) alternar(true);
  });

  global.CuidaPataMiniMapa = { actualizar, ofrecer };
})(window);
