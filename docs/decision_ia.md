# Decisión: análisis de fotos con Gemini en lugar del modelo propio

**Fecha:** diciembre de 2026 · **Estado:** aplicada en la fase 2

> **Actualización (22/12/2026): Groq sustituye a Gemini** como proveedor de fotos, con `qwen/qwen3.8-27b`. Gemini queda de respaldo si solo existe su clave. La arquitectura, la precedencia de la urgencia y la medición pendiente son iguales para ambos; el script de medición usa el proveedor configurado.
>
> - **Modelo:** se había pedido `qwen/qwen3.6-27b`, pero [Groq lo retiró el 14/09/2026](https://console.groq.com/docs/deprecations).
> - **Formato:** Groq documenta el modo JSON con imágenes, no el esquema estricto. Por eso el backend valida toda la respuesta.
> - **Datos:** según [su documentación](https://console.groq.com/docs/your-data), no guarda las entradas por defecto; puede conservarlas hasta 30 días por fallos o abusos. Su contrato no permite usarlas para entrenar.
> - **Condiciones, sin resolver: también bloquean la publicación.** El [contrato de Groq](https://console.groq.com/docs/legal/services-agreement) dice que el servicio no es para consumo, exige 18 años y desaconseja usarlo para consejo médico. No menciona el caso veterinario. Si pueden acceder menores, el responsable es quien publica la app.

## El modelo propio

- **Técnica:** transfer learning con MobileNet v2 (TensorFlow.js) y un clasificador de 6 clases.
- **Datos:** 108 fotos de entrenamiento, 11 de validación y 5 de prueba. No hay ninguna de *Rasguño* ni de *Corte*.
- **Resultado:** 108/108 en entrenamiento y **6/16 (37,5 %) en fotos no vistas**. Al reentrenar desde cero volvió a dar 6/16, así que no era un mal entrenamiento puntual.

| Clase | Aciertos en validación + prueba (reentrenado) |
|---|---|
| Herida profunda | 1/4 |
| Mordedura | 0/3 |
| Quemadura | 2/5 |
| Posible infección | 3/4 |
| Rasguño, Corte | sin fotos |

## Motivo del cambio

El modelo memoriza las fotos de entrenamiento (100 % desde la época 5) y no generaliza. Además falla con seguridad: de 9 respuestas con confianza del 60 % o más, 4 eran incorrectas. Corregirlo exige muchas más fotos etiquetadas por un veterinario, que el proyecto no tiene.

**Lo que este cambio no demuestra:** Gemini **no se ha medido** con estas 16 fotos ni con ninguna otra del proyecto. No se puede afirmar que acierte más hasta hacerlo. El porcentaje que devuelve es una estimación del propio modelo, no una probabilidad calibrada.

## Arquitectura final

```text
Foto → control de calidad en el navegador (js/calidad_imagen.js)
     → consentimiento → reducción a 1024 px, sin metadatos (js/vision.js)
     → POST /api/analizar-imagen (backend/vision.js) → Gemini
     → condición, porcentaje, impresión visual y recomendación
     → 4 preguntas → sistema experto (sin cambios) → nivel de urgencia
     → "Guardar en historial" (opcional, con sesión)
```

- **El sistema experto decide el nivel** (ver "Precedencia de la urgencia").
- Gemini solo puede elegir entre las 6 clases, "Sin herida visible" e "Imagen No Válida". El backend comprueba la respuesta de nuevo.
- Una urgencia desconocida o una respuesta ilegible devuelve "verde" con `urgencia_determinada: false`, y la interfaz no la muestra como leve.
- Se usa `generateContent`: no crea conversaciones almacenadas y sigue soportado, aunque Google recomienda la API Interactions para proyectos nuevos.

## Qué se conserva como anexo

`entrenamiento/`, `dataset/`, `models/modelo/` y `js/red_neuronal.js` no se cargan en ninguna página. Se mantienen como evidencia del trabajo y para comparar en el futuro.

## Precedencia de la urgencia

**Manda el sistema experto.** La urgencia que Gemini ve en la foto nunca cambia el nivel, ni lo sube ni lo baja.

| Situación | Qué ve el usuario |
|---|---|
| La IA ve más urgencia que las reglas | El nivel de las reglas y un aviso: "Ante la duda, sigue la opción más prudente y acude al veterinario" |
| La IA ve la misma o menos | Solo el nivel de las reglas |
| Urgencia no determinada | Solo el nivel de las reglas; no se presenta como "leve" |

- **Influencia indirecta:** las reglas usan el tipo de herida que propone Gemini. Si se equivoca de tipo, el nivel también puede ser incorrecto.
- **Por qué no el máximo de ambos:** es la alternativa más prudente, pero hoy dejaría el nivel en manos de un modelo sin medir. Además, exigiría textos de orientación nuevos, que debe aprobar un veterinario. Conviene revisarlo cuando haya medición y validación clínica.

La página de resultado explica esta regla.

## Medición de Gemini: pendiente

**No se ha ejecutado:** el 21/12/2026 no había una clave real en el entorno. No hay ningún dato de aciertos.

| Clase | Gemini real | Modelo local (reentrenado) |
|---|---|---|
| Herida profunda | sin medir | 1/4 |
| Mordedura | sin medir | 0/3 |
| Quemadura | sin medir | 2/5 |
| Posible infección | sin medir | 3/4 |
| **Total** | **sin medir** | **6/16** |
| 5 perros sanos | sin medir | no aplica |
| 3 objetos | sin medir | no aplica |

Para medir:

1. Pon `GEMINI_API_KEY` en `backend/.env` (está en `.gitignore`).
2. Coloca 5 fotos de perros sanos en `dataset/control/perro_sano/` y 3 de objetos en `dataset/control/no_mascota/`. El proyecto no trae ninguna.
3. Ejecuta `node pruebas/medir_gemini.mjs` y copia aquí las tablas.

El script usa el mismo código del servidor. Si una llamada falla (cuota, permisos o tiempo), se detiene sin calcular aciertos. No pasa por el control de calidad ni la reducción a 1024 px del navegador. Con 16 fotos, una diferencia de una o dos no es concluyente, y no hay ninguna de *Rasguño* ni de *Corte*. El dataset no trae urgencias reales, así que la urgencia se registra pero no se puntúa.

## Condiciones de Google y decisiones

Fuente: [Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms), vigentes desde el 23/03/2026 y consultadas el 21/12/2026. Es una lectura técnica del equipo, no asesoría legal.

| Tema | Qué dicen | Decisión del proyecto |
|---|---|---|
| Consejo médico | No se puede usar en la práctica clínica ni para dar consejo médico. No mencionan el caso veterinario | **Sin resolver: bloquea la publicación.** Consultar a Google o a la asesoría de la universidad. Mientras tanto, solo uso local y académico |
| Tipo de uso | Para desarrolladores con fines profesionales o de negocio, no para consumo | Incluirlo en la misma consulta |
| Menores | Quien usa la API debe tener 18 años o más. No se permite en apps dirigidas a menores o a las que probablemente accedan | **Sin resolver: bloquea la publicación.** La app no comprueba la edad |
| Plan gratuito | Google usa el contenido para mejorar sus productos y puede revisarlo con personas. Pide no enviar información sensible, confidencial ni personal | **Prohibido con fotos de usuarios** |
| Plan de pago | No usa el contenido para mejorar sus productos. Lo registra un tiempo limitado para detectar abusos y por obligación legal | **Obligatorio en producción**, con tope de gasto. El código no puede comprobarlo: hay que verificarlo en la consola de Google |
| Europa (EEE), Suiza y Reino Unido | Solo se permite el plan de pago si hay usuarios allí | Cubierto por la decisión anterior |

### Cuenta obligatoria en producción

Con `NODE_ENV=production`, `/api/analizar-imagen` exige sesión y responde 401 a los invitados. En local se siguen admitiendo.

- **Motivo:** limita el gasto y el abuso, y vincula el uso a una cuenta.
- **Lo que no resuelve:** el registro no verifica el correo ni la edad, así que no cumple por sí solo la condición sobre menores.
