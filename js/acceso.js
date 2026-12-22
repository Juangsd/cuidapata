/* CuidaPata — Formularios de pages/login.html y pages/registro.html */
"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const { api, mostrarEstado } = window.CuidaPataComun;
  const formulario = document.getElementById("form-acceso");
  const estado = document.getElementById("estado-acceso");
  const boton = document.getElementById("btn-acceso");

  // Solo se vuelve a páginas propias: "volver" llega en la URL y puede venir manipulado.
  const pedido = new URLSearchParams(window.location.search).get("volver") || "";
  const volver = /^(analizar|chat|resultado|historial|veterinarias)\.html$/.test(pedido) ? pedido : "historial.html";
  const otro = document.getElementById("enlace-otro-acceso");
  otro.href = `${otro.getAttribute("href")}?volver=${volver}`;

  formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    formulario.classList.add("was-validated");
    if (!formulario.checkValidity()) return;
    boton.disabled = true;
    mostrarEstado(estado, "cargando", "Un momento…");
    try {
      await api(formulario.dataset.ruta, { metodo: "POST", cuerpo: Object.fromEntries(new FormData(formulario)) });
      window.location.href = volver;
    } catch (error) {
      mostrarEstado(estado, "error", error.message);
      boton.disabled = false;
    }
  });
});
