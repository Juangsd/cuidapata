# CuidaPata Backend — Proxy seguro para LLM

Este backend protege las API keys (OpenAI para el chat, Groq para las fotos) y guarda las cuentas y el historial.

## Requisitos

- Node.js ≥ 22
- Cuenta en OpenAI (o proveedor compatible) con API key

## Configuración

1. **Instalar dependencias:**
   ```bash
   cd backend
   npm install
   ```

2. **Crear archivo `.env`:**
   ```bash
   cp .env.example .env
   ```
   Edita `.env` y agrega tu API key:
   ```env
   OPENAI_API_KEY=sk-tu-clave-secreta-aqui
   OPENAI_MODEL=gpt-4o-mini
   GROQ_API_KEY=tu-clave-de-groq
   # GROQ_MODEL=qwen/qwen3.8-27b
   # GEMINI_API_KEY=...  # Solo se usa si falta GROQ_API_KEY
   # OPENAI_BASE_URL=https://api.openai.com/v1  # Para Azure u otros compatibles
   PORT=3001
   ```

   > **Obtener API key de OpenAI:** https://platform.openai.com/api-keys
   > **Modelos recomendados:** `gpt-4o-mini` (rápido y barato), `gpt-4o` (máxima calidad)

3. **Ejecutar en desarrollo:**
   ```bash
   npm run dev
   ```
   El servidor escucha en `http://localhost:3001`.

4. **Verificar:**
   - Health check: `GET http://localhost:3001/api/health`
   - Chat: `POST http://localhost:3001/api/chat` con body `{ "mensaje": "hola", "contexto": {} }`

## Endpoints

### `GET /api/health`
Muestra el modelo configurado. `ok` es `false` si falta `OPENAI_API_KEY`; `imagen`, si faltan `GROQ_API_KEY` y `GEMINI_API_KEY`.

**Respuesta:**
```json
{ "ok": true, "imagen": true, "imagen_requiere_cuenta": false, "servicio": "cuidapata-backend", "modelo": "gpt-4o-mini" }
```

### `POST /api/chat`
Envía un mensaje al asistente IA con contexto opcional.

**Body:**
```json
{
  "mensaje": "Mi perro no come y tiene una herida",
  "contexto": {
    "modulo1": { "clase": "Rasguño", "confianza": 0.85, "esSimulacion": true },
    "experto": {
      "nivelUrgencia": "IR PRONTO",
      "reglasActivadas": ["R13"],
      "explicacion": "El decaimiento eleva la urgencia por seguridad.",
      "orientacion": "Acude pronto al veterinario...",
      "requiereVeterinaria": true
    },
    "veterinarias": [
      { "nombre": "Clínica Centro", "direccion": "Jr. Lima 250", "distanciaKm": 1.2, "telefono": "..." }
    ],
    "historial": [
      { "rol": "usuario", "texto": "Hola" },
      { "rol": "asistente", "texto": "¡Hola! ¿En qué te ayudo?" }
    ]
  }
}
```

**Respuesta exitosa:**
```json
{ "respuesta": "Entiendo tu preocupación..." }
```

**Respuesta de error:**
```json
{ "error": "Servicio de IA no configurado en el servidor." }
```

### `POST /api/analizar-imagen?especie=perro&zona=patas`
Envía la foto (cuerpo binario JPG, PNG o WebP, 5 MB) a Groq, o a Gemini si solo existe `GEMINI_API_KEY`. Con `NODE_ENV=production` exige sesión (401 a invitados); en local no. **No guarda nada**: para el historial se usa `POST /api/consultas`. `especie` y `zona` son opcionales y de lista cerrada.

```json
{ "condicion": "Corte", "porcentaje": 82, "urgencia": "amarillo", "urgencia_determinada": true, "recomendacion": "..." }
```

| Situación | Respuesta |
|---|---|
| Sin mascota o sin lesión | `Imagen No Válida` o `Sin herida visible`, 0 y verde |
| Respuesta ilegible de la IA | `Análisis no concluyente`, 0, verde y `urgencia_determinada: false` |
| Faltan las claves, o la IA sigue en 429 o 503 | 503 |
| Otro error de la IA · más de 20 s en total | 502 · 504 |

Con Groq, los 429, 503 y fallos de red se reintentan hasta 3 veces (1, 2 y 4 s, o lo que pida `Retry-After`), siempre dentro de los 20 s.

### Cuentas, mascotas e historial

La sesión viaja en una cookie `httpOnly`, `SameSite=Lax` y `Secure` con `NODE_ENV=production`. Dura 7 días y se anula en el servidor al cerrarla.

| Ruta | Acceso |
|------|--------|
| `POST /api/auth/registro` (`nombre`, `email`, `password`) · `POST /api/auth/login` | Público, con límite por IP |
| `POST /api/auth/logout` · `GET /api/auth/yo` (`usuario: null` si es invitado) | Público |
| `DELETE /api/auth/cuenta` (borra también sus mascotas, con fotos y consultas; en mascotas ajenas, las consultas quedan sin autor ni validador) | Con sesión |
| `GET /api/mascotas` · `GET /api/mascotas/:id` | Según rol |
| `POST /api/mascotas` | Dueño y admin |
| `PUT`/`DELETE /api/mascotas/:id` · `PUT /api/mascotas/:id/foto` (JPG, PNG o WebP, 5 MB) | Dueño de la mascota y admin |
| `GET /api/mascotas/:id/foto` · `GET /api/mascotas/:id/consultas?pagina=&limite=` | Según rol |
| `POST /api/consultas` | Dueño, veterinario vinculado y admin |
| `PATCH /api/consultas/:id/validar` | Veterinario vinculado y admin |

- **Dueño:** solo sus mascotas. **Veterinario:** las vinculadas, sin poder editarlas; si se le desvincula, conserva solo las consultas que creó. **Admin:** todo.
- Una mascota a la que no se tiene acceso responde 404, igual que si no existiera.

Los roles y vínculos se asignan en el servidor, no por HTTP:

```bash
node administrar.mjs rol vet@correo.pe veterinario
node administrar.mjs vincular 3 vet@correo.pe      # 3 = id de la mascota
node administrar.mjs desvincular 3 vet@correo.pe
```

## Seguridad

- La API key **nunca** sale del servidor.
- Solo se aceptan los orígenes de `ORIGENES_PERMITIDOS`, con límite de peticiones por IP y de tamaño.
- El chat no exige cuenta, y el análisis de fotos solo en producción: un cliente que no sea navegador puede omitir el origen. Configura un tope de gasto en OpenAI y en Google antes de publicar.
- Las fotos de heridas y las claves nunca se escriben en el registro.

## Despliegue en producción

> En Railway, sigue la guía del `README.md` principal: un solo servicio con la web incluida. Lo de abajo es para otros proveedores.

1. Variables de entorno en el proveedor (Render, Railway, Fly.io, Vercel, etc.)
2. `NODE_ENV=production` (escucha en `0.0.0.0`), `ORIGENES_PERMITIDOS=https://tu-sitio` si la web está en otro dominio y, si hay un proxy delante, `TRUST_PROXY=1` con `PROXY_CONFIRMADO=1`.
   > **Riesgo:** con `TRUST_PROXY=1` y sin un proxy real, basta falsificar `X-Forwarded-For` para evadir el límite (verificado: 25 de 25 peticiones aceptadas). Por eso el backend **no arranca** con `TRUST_PROXY` activo sin `PROXY_CONFIRMADO=1`. Con la confirmación, avisa al arrancar y ante la primera petición sin esa cabecera, pero no puede detectar una cabecera falsificada. El valor debe ser el número exacto de proxies y el backend no debe ser accesible sin pasar por ellos.
3. Cambiar `PORT` si el proveedor lo requiere (ej. `process.env.PORT`).
4. Configurar dominio propio y HTTPS, con `NODE_ENV=production`. Frontend y backend deben compartir dominio (`app.` y `api.`) para que funcione la sesión.
5. Guardar la base de datos y las fotos en un disco persistente (`RUTA_BD`, `RUTA_FOTOS`) y hacer copias de seguridad. En los planes sin disco, **los datos se borran en cada despliegue**.

## Estructura

```
backend/
├── package.json
├── server.js          # Servidor Express + proxy a OpenAI
├── db.js              # Esquema SQLite y migración
├── vision.js          # Análisis de fotos con Groq (respaldo: Gemini)
├── usuarios.js        # Cuentas, mascotas e historial
├── administrar.mjs    # Roles y vínculos con veterinarios
├── datos/, uploads/   # Base de datos y fotos (NO commitear)
├── .env.example       # Plantilla de configuración
└── .env               # Tu configuración real (NO commitear)
```

## Solución de problemas

| Problema | Solución |
|----------|----------|
| `503 Servicio no configurado` | Falta `OPENAI_API_KEY` en `.env` |
| `401 Unauthorized` | API key inválida o sin créditos |
| `CORS error` | Agregar el origen del frontend a `ORIGENES_PERMITIDOS` |
| `Timeout` | Aumentar timeout en `fetch` o usar modelo más rápido |

## Costos estimados (OpenAI, precios 2024)

- `gpt-4o-mini`: ~$0.15 / 1M tokens entrada, $0.60 / 1M tokens salida
- Conversación típica (5-10 mensajes): < $0.001
- Muy económico para uso académico/prototipo.