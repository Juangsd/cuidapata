/* CuidaPata — Calidad visual de la foto (nitidez, brillo y contraste), calculada en el navegador. */
"use strict";

(function (global) {
  // Umbral calibrable de nitidez (varianza del operador Laplaciano sobre escala 0-255).
  const UMBRAL_NITIDEZ = 45;

  // Límites de brillo promedio (0 a 255) y contraste mínimo.
  const BRILLO_MINIMO = 25;
  const BRILLO_MAXIMO = 240;
  const CONTRASTE_MINIMO = 10;

  /**
   * Evalúa la nitidez, brillo y contraste de una imagen usando un canvas local (160x160).
   * Permite detectar fotografías borrosas, muy oscuras o quemadas por luz excesiva.
   *
   * @param {HTMLImageElement} imgElement - Elemento <img> ya cargado.
   * @returns {{esValida: boolean, nitidez: number, brillo: number, contraste: number, motivo: string}}
   */
  function evaluarCalidadImagen(imgElement) {
    const ancho = 160;
    const alto = 160;
    const canvas = document.createElement("canvas");
    canvas.width = ancho;
    canvas.height = alto;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(imgElement, 0, 0, ancho, alto);
    const datos = ctx.getImageData(0, 0, ancho, alto).data;

    const totalPixeles = ancho * alto;
    const grises = new Float32Array(totalPixeles);
    let sumaBrillo = 0;

    for (let i = 0; i < totalPixeles; i++) {
      const idx = i * 4;
      const luminancia = 0.299 * datos[idx] + 0.587 * datos[idx + 1] + 0.114 * datos[idx + 2];
      grises[i] = luminancia;
      sumaBrillo += luminancia;
    }

    const brillo = sumaBrillo / totalPixeles;

    let sumaDesv = 0;
    for (let i = 0; i < totalPixeles; i++) {
      const diff = grises[i] - brillo;
      sumaDesv += diff * diff;
    }
    const contraste = Math.sqrt(sumaDesv / totalPixeles);

    let sumaLap = 0;
    let sumaLapCuad = 0;
    let conteoLap = 0;

    for (let y = 1; y < alto - 1; y++) {
      for (let x = 1; x < ancho - 1; x++) {
        const i = y * ancho + x;
        const lap =
          4 * grises[i] -
          grises[i - 1] -
          grises[i + 1] -
          grises[i - ancho] -
          grises[i + ancho];
        sumaLap += lap;
        sumaLapCuad += lap * lap;
        conteoLap++;
      }
    }

    const mediaLap = sumaLap / conteoLap;
    const nitidez = sumaLapCuad / conteoLap - mediaLap * mediaLap;

    if (brillo < BRILLO_MINIMO) {
      return {
        esValida: false,
        nitidez,
        brillo,
        contraste,
        motivo: "La fotografía está demasiado oscura. Toma otra foto en un lugar más iluminado."
      };
    }

    if (brillo > BRILLO_MAXIMO) {
      return {
        esValida: false,
        nitidez,
        brillo,
        contraste,
        motivo: "La fotografía tiene demasiada luz o reflejo. Toma otra foto evitando el flash directo."
      };
    }

    if (contraste < CONTRASTE_MINIMO || nitidez < UMBRAL_NITIDEZ) {
      return {
        esValida: false,
        nitidez,
        brillo,
        contraste,
        motivo: "La fotografía parece borrosa o sin enfoque claro. Toma otra foto más cerca y sin mover el celular."
      };
    }

    return {
      esValida: true,
      nitidez,
      brillo,
      contraste,
      motivo: "Calidad visual aceptable para análisis."
    };
  }

  global.CuidaPataCalidad = { evaluarCalidadImagen, UMBRAL_NITIDEZ };
})(typeof window !== "undefined" ? window : globalThis);
