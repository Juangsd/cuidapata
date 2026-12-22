/* ============================================================================
   CuidaPata — Módulo 1: Red Neuronal para reconocimiento de heridas
   ----------------------------------------------------------------------------
   ANEXO: no forma parte del flujo activo. pages/analizar.html usa js/vision.js.
   Se conserva como referencia del modelo propio (ver docs/decision_ia.md).
   Necesita js/calidad_imagen.js.

   Responsabilidades:
   1. Evaluar calidad visual básica (nitidez por varianza del Laplaciano y brillo)
      para detectar fotos borrosas, oscuras o inutilizables.
   2. Cargar el modelo especializado desde ../models/modelo/model.json.
      Se genera offline con entrenamiento/entrenar.mjs (ver entrenamiento/README.md).
   3. Ejecutar inferencia real con TensorFlow.js + MobileNet v2 (Transfer Learning).
   4. Sin modelo disponible, rechazar el análisis. El MODO DEMOSTRATIVO solo
      funciona si se solicita de forma explícita (analizar.html?demo=1).
   ============================================================================ */

"use strict";

(function (global) {
  // Las 6 clases oficiales definidas en la propuesta de CuidaPata (índices 0 a 5).
  const CLASES_HERIDA = [
    "Rasguño",
    "Corte",
    "Herida profunda",
    "Mordedura",
    "Quemadura",
    "Posible infección"
  ];

  // Confianza mínima (60 %) para aceptar una clasificación.
  const UMBRAL_CONFIANZA = 0.60;

  // Ruta del modelo entrenado.
  const RUTA_MODELO_ARCHIVO = "../models/modelo/model.json";

  // Cachés en memoria para evitar recargas repetidas.
  let modeloCargado = null;
  let origenModeloCargado = null; // "archivo" | null
  let mobilenetBaseCargado = null;
  let promesaMobilenet = null;

  /**
   * Carga MobileNet v2 (extractor de características de 1280 dimensiones)
   * reutilizando una misma promesa en curso y con límite de espera.
   *
   * @returns {Promise<Object|null>}
   */
  async function cargarMobileNetBase() {
    if (mobilenetBaseCargado) {
      return mobilenetBaseCargado;
    }
    if (typeof global.mobilenet === "undefined") {
      return null;
    }
    if (!promesaMobilenet) {
      const carga = global.mobilenet.load({ version: 2, alpha: 1.0 });
      const tiempoLimite = new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("Se agotó el tiempo descargando MobileNet v2 (revisa tu conexión o los escudos del navegador).")),
          90000
        )
      );
      promesaMobilenet = Promise.race([carga, tiempoLimite])
        .then((modeloBase) => {
          mobilenetBaseCargado = modeloBase;
          return modeloBase;
        })
        .catch((err) => {
          promesaMobilenet = null;
          throw err;
        });
    }
    return promesaMobilenet;
  }

  /**
   * Limpia la caché en memoria (útil después de entrenar o borrar un modelo nuevo).
   */
  function reiniciarCacheModelo() {
    if (modeloCargado && typeof modeloCargado.dispose === "function") {
      modeloCargado.dispose();
    }
    modeloCargado = null;
    origenModeloCargado = null;
  }

  /**
   * Intenta cargar el modelo publicado en ../models/modelo/model.json.
   * Para generarlo o reemplazarlo: `npm install` y `node entrenar.mjs` en entrenamiento/.
   *
   * @param {string} [rutaArchivo] - Ruta alternativa a model.json.
   * @returns {Promise<Object|null>}
   */
  async function cargarModeloHeridas(rutaArchivo = RUTA_MODELO_ARCHIVO) {
    if (modeloCargado) {
      return modeloCargado;
    }
    if (typeof global.tf === "undefined") {
      return null;
    }

    try {
      modeloCargado = await global.tf.loadLayersModel(rutaArchivo);
      origenModeloCargado = "archivo";
      return modeloCargado;
    } catch (_errArchivo) {
      modeloCargado = null;
      origenModeloCargado = null;
      return null;
    }
  }

  /**
   * Devuelve de dónde proviene el modelo cargado actualmente ("archivo" o null).
   */
  function obtenerOrigenModelo() {
    return origenModeloCargado;
  }

  const { evaluarCalidadImagen, UMBRAL_NITIDEZ } = global.CuidaPataCalidad;

  /**
   * Dibuja cualquier imagen (aunque sea de alta resolución) en un lienzo de 224x224
   * para reducir consumo de memoria en celulares antes de pasarla a MobileNet.
   */
  function crearCanvas224(imgElement) {
    const canvas = document.createElement("canvas");
    canvas.width = 224;
    canvas.height = 224;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(imgElement, 0, 0, 224, 224);
    return canvas;
  }

  /**
   * Preprocesa la imagen con TensorFlow.js al formato [1, 224, 224, 3] en [-1, 1].
   *
   * @param {HTMLImageElement} imgElement - Elemento <img> cargado.
   * @returns {Object|null} Tensor de TensorFlow.js o null si tf no está disponible.
   */
  function preprocesarImagen(imgElement) {
    if (typeof global.tf === "undefined") {
      return null;
    }

    return global.tf.tidy(() => {
      return global.tf.browser
        .fromPixels(imgElement)
        .resizeBilinear([224, 224])
        .toFloat()
        .div(127.5)
        .sub(1)
        .expandDims(0);
    });
  }

  /**
   * Ejecuta el análisis completo del Módulo 1 sobre la fotografía cargada.
   *
   * @param {HTMLImageElement} imgElement - Imagen en vista previa.
   * @param {{permitirDemo?: boolean, claseDemo?: string, confianzaDemo?: number}} [opcionesDemo] - Valores de respaldo si falta el modelo.
   * @returns {Promise<Object>}
   */
  async function clasificarHerida(imgElement, opcionesDemo = {}) {
    if (!imgElement || !imgElement.naturalWidth) {
      return {
        confiable: false,
        esSimulacion: false,
        clase: null,
        confianza: 0,
        motivoRechazo: "No se encontró una fotografía válida cargada.",
        calidad: null,
        tensorInfo: null
      };
    }

    // Paso 1: Revisión real de nitidez, brillo y contraste en el navegador.
    const calidad = evaluarCalidadImagen(imgElement);
    if (!calidad.esValida) {
      return {
        confiable: false,
        esSimulacion: false,
        clase: null,
        confianza: 0,
        motivoRechazo: calidad.motivo,
        calidad,
        tensorInfo: null
      };
    }

    // Paso 2: Intentar cargar modelo entrenado (models/modelo/model.json).
    const modelo = await cargarModeloHeridas();

    if (modelo && typeof global.tf !== "undefined") {
      const formaEntrada = modelo.inputs && modelo.inputs[0] ? modelo.inputs[0].shape : [];
      let entradaModelo = null;
      let formaMostrada = [1, 224, 224, 3];

      try {
        if (formaEntrada.length === 2) {
          // Modelo entrenado por Transfer Learning: recibe vector de características MobileNet v2 [1, 1280]
          const base = await cargarMobileNetBase();
          if (!base) {
            throw new Error(
              "El modelo entrenado requiere la librería de MobileNet v2 (verifica tu conexión a Internet)."
            );
          }
          const canvas224 = crearCanvas224(imgElement);
          entradaModelo = base.infer(canvas224, true);
          formaMostrada = entradaModelo.shape.slice();
        } else {
          // Modelo completo [1, 224, 224, 3] (ej. exportado directamente desde Keras o Teachable Machine)
          entradaModelo = preprocesarImagen(imgElement);
          formaMostrada = entradaModelo.shape.slice();
        }

        const salida = modelo.predict(entradaModelo);
        const probabilidades = Array.from(await salida.data());
        salida.dispose();
        entradaModelo.dispose();

        let mejorIndice = 0;
        for (let i = 1; i < probabilidades.length; i++) {
          if (probabilidades[i] > probabilidades[mejorIndice]) {
            mejorIndice = i;
          }
        }

        const confianza = probabilidades[mejorIndice] || 0;
        const clase = CLASES_HERIDA[mejorIndice] || "Desconocida";
        const confiable = confianza >= UMBRAL_CONFIANZA;

        return {
          confiable,
          esSimulacion: false,
          origenModelo: origenModeloCargado,
          clase: confiable ? clase : null,
          confianza,
          probabilidades: CLASES_HERIDA.map((nombre, idx) => ({
            clase: nombre,
            probabilidad: probabilidades[idx] || 0
          })),
          motivoRechazo: confiable
            ? ""
            : `La confianza del modelo fue baja (${Math.round(confianza * 100)} %, menor al 60 %). Toma otra fotografía más clara y cercana a la herida.`,
          calidad,
          tensorInfo: { disponible: true, forma: formaMostrada }
        };
      } catch (error) {
        if (entradaModelo && typeof entradaModelo.dispose === "function") {
          entradaModelo.dispose();
        }
        throw error;
      }
    }

    if (opcionesDemo.permitirDemo !== true) {
      return {
        confiable: false,
        esSimulacion: false,
        clase: null,
        confianza: 0,
        motivoRechazo:
          "No se pudo cargar el modelo de reconocimiento. Revisa tu conexión y recarga la página; ante signos de alarma, acude al veterinario.",
        calidad,
        tensorInfo: null
      };
    }

    // Paso 3: Modo demostrativo solicitado de forma explícita -> preprocesamos tensor para verificar TF.js y pasamos a modo demostrativo.
    const tensor = preprocesarImagen(imgElement);
    const tensorInfo = tensor
      ? { disponible: true, forma: tensor.shape.slice() }
      : { disponible: false, forma: null };
    if (tensor) {
      tensor.dispose();
    }

    const claseDemo = opcionesDemo.claseDemo || CLASES_HERIDA[0];
    const confianzaDemo =
      typeof opcionesDemo.confianzaDemo === "number" ? opcionesDemo.confianzaDemo : 0.85;
    const confiable = confianzaDemo >= UMBRAL_CONFIANZA;

    return {
      confiable,
      esSimulacion: true,
      origenModelo: null,
      clase: confiable ? claseDemo : null,
      confianza: confianzaDemo,
      motivoRechazo: confiable
        ? ""
        : "La confianza seleccionada es menor al 60 %. La app solicita otra fotografía y no inventa clasificación.",
      calidad,
      tensorInfo
    };
  }

  global.CuidaPataRedNeuronal = {
    CLASES_HERIDA,
    UMBRAL_CONFIANZA,
    UMBRAL_NITIDEZ,
    cargarMobileNetBase,
    cargarModeloHeridas,
    reiniciarCacheModelo,
    obtenerOrigenModelo,
    evaluarCalidadImagen,
    crearCanvas224,
    preprocesarImagen,
    clasificarHerida
  };
})(typeof window !== "undefined" ? window : globalThis);
