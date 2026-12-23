# CuidaPata 🐾

**Asistente inteligente web para orientar a propietarios ante posibles heridas en mascotas (UNA Puno — Inteligencia Artificial).**

> ⚠️ **Aviso importante:** CuidaPata es una herramienta de orientación. No proporciona diagnósticos médicos ni reemplaza la evaluación de un veterinario.

---

## Estado actual del proyecto

- **Etapa 1 (Arquitectura y configuración):** Completada.
- **Etapa 2 (Interfaz web):** Completada.
- **Etapa 3 (Red neuronal — TensorFlow.js):** Completada y **retirada del flujo activo** (6 de 16 aciertos en fotos no vistas). Queda como anexo: ver `docs/decision_ia.md`.
- **Etapa 4 (Sistema experto — Reglas IF/ELSE):** Completada.
- **Etapa 5 (Búsqueda de veterinarias — Haversine + GPS):** Completada.
- **Etapa 6 (Integración flujo completo):** Completada.
- **Etapa 7 (Pruebas — 5 casos obligatorios + tests expertos):** Completada.
- **Etapa 8 (Asistente IA conversacional — LLM vía backend seguro):** Completada.
- **Fase 1 (cuentas con roles, historial, interfaz común y PWA):** Completada.
- **Fase 2 (análisis de fotos con IA externa, baja de cuenta y validación de consultas):** Completada; falta medirla con una clave real (`node pruebas/medir_gemini.mjs`, ver `docs/decision_ia.md`).
- **Etapa 9 (Publicación en GitHub Pages):** Pendiente (solo frontend estático).

---

## Arquitectura general

CuidaPata funciona en el navegador (celular, tablet o computadora) con un backend ligero. **La foto de la herida se envía a Groq (o a Google Gemini, si solo está su clave) solo si el usuario lo acepta**, y CuidaPata no la guarda:

| Componente | Ubicación | Tecnología |
|------------|-----------|------------|
| Presentación | `pages/*.html`, `css/estilos.css` | HTML5 + CSS3 + Bootstrap 5 |
| Módulo 1 — Análisis de imagen | `js/calidad_imagen.js`, `js/vision.js`, `backend/vision.js` | Groq (Qwen) vía backend proxy; Gemini de respaldo |
| Módulo 2 — Sistema Experto | `js/sistema_experto.js` + `data/reglas.json` | JavaScript puro (IF/ELSE) |
| Módulo 3 — Búsqueda | `js/busqueda.js`, `js/geolocalizacion.js` + `data/veterinarias.json` | Haversine + Geolocation API |
| **Etapa 8 — Asistente IA** | `js/asistente_ia.js`, `js/servicio_ia.js`, `pages/chat.html`, `css/chat.css`, `backend/` | LLM (OpenAI/Gemini) vía **backend proxy** |

| Fase 1 — Cuentas e historial | `js/comun.js`, `js/acceso.js`, `js/historial.js`, `backend/usuarios.js`, `backend/db.js` | Express + SQLite (`better-sqlite3`) |
| Fase 1 — PWA | `manifest.json`, `sw.js`, `offline.html`, `iconos/` | Service worker |

**Novedad Etapa 8:** El asistente conversacional **requiere un backend ligero** (`backend/server.js`) para proteger la API key del modelo de lenguaje. El frontend nunca ve la clave.

---

## Estructura de carpetas

```text
CuidaPata/
├── .nojekyll
├── index.html
├── README.md
├── manifest.json, sw.js, offline.html            # PWA
├── iconos/               # Iconos de la app, ilustraciones SVG y mascotas/ (WebP con transparencia)
├── pages/
│   ├── analizar.html      # Paso 1: Foto + Paso 2: 4 preguntas
│   ├── resultado.html     # Urgencia + reglas + veterinaria cercana
│   ├── veterinarias.html  # Lista completa + mapa Leaflet
│   ├── chat.html          # Asistente IA conversacional
│   ├── login.html, registro.html, historial.html
│   └── privacidad.html
├── css/
│   ├── estilos.css        # Estilos principales
│   └── chat.css           # 🆕 Estilos del chat
├── js/
│   ├── app.js             # Orquestador + integración páginas
│   ├── calidad_imagen.js  # Módulo 1: nitidez, brillo y contraste
│   ├── vision.js          # Módulo 1: envío de la foto y lectura del resultado
│   ├── red_neuronal.js    # ANEXO: modelo propio, ninguna página lo carga
│   ├── sistema_experto.js # Módulo 2: Reglas + evaluación urgencia
│   ├── busqueda.js        # Módulo 3: Haversine + ordenamiento
│   ├── geolocalizacion.js # Módulo 3: GPS + fallback zonas
│   ├── mini_mapa.js       # Mini-mapa plegable en resultado y chat
│   ├── pruebas.js         # Etapa 7: 5 casos + 7 tests expertos
│   ├── servicio_ia.js     # 🆕 Cliente HTTP → backend LLM
│   ├── asistente_ia.js    # Lógica chat + historial + contexto
│   ├── comun.js           # Sesión, selector de mascota, guardar, estados y registro de la PWA
│   ├── acceso.js          # Formularios de login y registro
│   └── historial.js       # Mascotas y consultas
├── data/
│   ├── reglas.json        # 15 reglas (R1–R15) pendientes de validación vet
│   ├── veterinarias.json  # 5 clínicas demostrativas (Puno)
│   └── casos_prueba.json  # CP1–CP5 + EXP1–EXP7
├── models/
│   └── modelo/            # ANEXO: modelo propio entrenado
├── docs/decision_ia.md    # Por qué se cambió el modelo propio por una IA externa
└── backend/               # 🆕 Proxy seguro para LLM
    ├── package.json
    ├── server.js
    ├── vision.js          # Análisis de fotos con Groq (respaldo: Gemini)
    ├── db.js, usuarios.js, administrar.mjs   # Cuentas, mascotas e historial
    ├── .env.example
    └── README.md
```

---

## Cómo ejecutar el proyecto localmente

### 1. Frontend (obligatorio: servidor HTTP local)

Los archivos JSON se cargan con `fetch()`, por lo que **no se puede abrir `index.html` directamente con `file://`** (CORS lo bloquea).

```bash
# Opción A: Python (recomendado, simple)
python -m http.server 8000
# → http://localhost:8000

# Opción B: Node.js (npx serve)
npx serve .
# → http://localhost:3000

# Opción C: VS Code Live Server
# Extensión "Live Server" → clic derecho en index.html → Open with Live Server
```

### 2. Backend (análisis de fotos, chat, cuentas e historial)

El análisis de fotos y el chat **requieren** el backend corriendo en paralelo para proteger las API keys.

```bash
cd backend
npm install                 # Solo la primera vez
cp .env.example .env        # Crear configuración
# Editar .env y poner GROQ_API_KEY (fotos) y OPENAI_API_KEY (chat)
npm run dev                 # Con --watch para desarrollo
# → http://localhost:3001
```

**Verificar backend:**
```bash
curl http://localhost:3001/api/health
# {"ok":true,"imagen":true,...}  ("ok" es false si falta OPENAI_API_KEY; "imagen", si faltan GROQ_API_KEY y GEMINI_API_KEY)
```

### 3. Probar el flujo completo

1. Abre `http://localhost:8000` (frontend)
2. Ve a **Analizar herida** → acepta el envío y sube la foto (`?demo=1` activa una demostración que no la envía) → responde 4 preguntas
3. Ver **Resultado** → nivel de urgencia + clínica más cercana
4. Ve a **Asistente IA** → pregunta: *"¿Por qué es IR PRONTO?"*, *"¿Cuál clínica me queda más cerca?"*

---

## Configuración del Asistente IA (Etapa 8)

### Obtener API Key de OpenAI

1. Crear cuenta en https://platform.openai.com
2. Ir a **API Keys** → **Create new secret key**
3. Copiar la clave (empieza con `sk-...`)
4. Pegar en `backend/.env`:
   ```env
   OPENAI_API_KEY=sk-tu-clave-aqui
   OPENAI_MODEL=gpt-4o-mini
   ```

### Modelos recomendados

| Modelo | Calidad | Velocidad | Costo (USD/1M tokens) |
|--------|---------|-----------|------------------------|
| `gpt-4o-mini` | ⭐⭐⭐⭐ | Muy rápido | $0.15 / $0.60 |
| `gpt-4o` | ⭐⭐⭐⭐⭐ | Rápido | $2.50 / $10.00 |
| `gpt-3.5-turbo` | ⭐⭐⭐ | Muy rápido | $0.50 / $1.50 |

> Para uso académico/prototipo, **`gpt-4o-mini`** es ideal: calidad alta, costo casi cero.

### Usar otro proveedor (Azure, Gemini, etc.)

Cambia `OPENAI_BASE_URL` en `.env`:
- Azure OpenAI: no verificado; puede requerir cabecera `api-key` y `api-version`, que el backend aún no envía.
- Modelos compatibles con API OpenAI: ajusta `OPENAI_BASE_URL` y `OPENAI_MODEL`.

---

## Cuentas, historial y roles (Fase 1)

- Sin cuenta, la app funciona en **modo invitado**: analiza y conversa, pero no guarda nada en el servidor.
- Con cuenta se registran mascotas y se guardan resultados y chats con **Guardar en historial**. Los resultados del modo demostrativo no se guardan.
- **Una consulta sin validar es orientación de una IA, no un diagnóstico.** El historial marca cada una como "Validada" o "Sin validar"; solo pueden validarlas el veterinario vinculado a la mascota o un admin.
- Cada persona puede eliminar su cuenta desde Historial: se borran sus mascotas, fotos y consultas. Si es veterinario, las consultas que registró o validó en mascotas ajenas se conservan sin sus datos.
- **La urgencia la decide el sistema experto.** La que la IA ve en la foto nunca la cambia; si es mayor, se avisa.
- En producción (`NODE_ENV=production`), analizar fotos exige cuenta.
- Toda cuenta nueva es de **dueño**. Los roles `veterinario` y `admin`, y la vinculación de un veterinario con una mascota, se asignan desde el servidor (ver `backend/README.md`).

## Instalación como app (PWA) y uso sin conexión

**CuidaPata no analiza imágenes sin conexión, y el chat tampoco funciona sin ella.** Sin Internet solo se ven las páginas ya visitadas; en las demás aparece `offline.html`.

- El service worker se registra solo con HTTPS y fuera de `localhost`/`127.0.0.1`.
- Los CSS, JS e iconos se sirven desde la caché: **al publicar cambios hay que subir `VERSION` en `sw.js`** o los usuarios seguirán con la versión anterior.
- Las respuestas de `/api` nunca se guardan en la caché, porque son datos privados.

---

## Cámara y webcam (cómo funciona)

El botón **“Tomar foto con cámara”** usa un `<input type="file" capture="environment">`:

- **En Android/iOS (celular):** abre directamente la **cámara nativa del sistema** (no se instala ninguna app). Solo sirve que la página se abra por `http(s)://` y que el dispositivo acceda a ella (misma Wi-Fi + IP del laptop, o publicado en GitHub Pages). Al aceptar permisos y tomar la foto, la imagen vuelve al navegador y se analiza si el usuario aceptó el envío.
- **En computadora/laptop:** el `capture` normalmente no abre webcam; por eso se agregó el botón **“🖥️ Usar webcam (computadora)”**, que usa `navigator.mediaDevices.getUserMedia` (API del navegador, sin app). Funciona en `http://localhost` o `https`; si abres el archivo con `file://` no funcionará. Se pide permiso de cámara al primer uso.
- **Requisitos:** Chrome/Edge/Firefox actualizados. Para webcam en laptop, el navegador debe ser un contexto seguro (`localhost` cuenta como seguro). Para cámara en celular vía Wi-Fi, la URL debe ser `http://<ip-del-laptop>:8000` (no `file://`).

---

## Flujo de uso típico

```mermaid
flowchart TD
    A[Usuario abre CuidaPata] --> B{Analizar herida}
    B --> C[Sube/toma foto]
    C --> D[Análisis con IA: tipo + confianza]
    D --> E[Sistema Experto: 4 preguntas]
    E --> F[Urgencia: Casa / Pronto / YA]
    F --> G{Requiere vet?}
    G -- Sí --> H[Búsqueda: GPS + Haversine]
    H --> I[Clínicas ordenadas + mapa]
    G -- No --> J[Orientación casa]
    I & J --> K[🆕 Asistente IA: explica, orienta, conversa]
```

---

## Pruebas (Etapa 7)

Botón **🧪 PROBAR SISTEMA** en `index.html` ejecuta:

| Caso | Entrada | Esperado |
|------|---------|----------|
| CP1 | Rasguño, sin alarma | CUIDAR EN CASA |
| CP2 | Herida profunda + sangrado + decaimiento | IR YA |
| CP3 | Mordedura >1 día + hinchazón/pus | IR PRONTO |
| CP4 | Foto borrosa | Rechazo Módulo 1 |
| CP5 | Rasguño + decaimiento oculto | IR PRONTO (R13) |

**Tests directos del experto (EXP1–EXP7):** Validaciones aisladas de reglas R14, R1/R2/R3, R6, R13, R15, R7, R11.

---

**Entrenamiento del modelo propio (anexo, solo offline):** la app ya no usa este modelo. No existe una página para entrenar en el navegador. Coloca las fotos en `dataset/`, y en `entrenamiento/` ejecuta `npm install` y `node entrenar.mjs`. El script genera `models/modelo/model.json` y `weights.bin`, que ninguna página carga. Detalles en `entrenamiento/README.md`.

**Pruebas automáticas** (Node.js ≥ 22.15; antes, `npm install` en `backend/`): `node --test "pruebas/*.test.mjs"`

> **Límite de la verificación:** la cámara física **no se probó**. El panel de navegador usado la bloquea, así que solo se comprobó el rechazo real del permiso. La captura, el doble clic y la cancelación (cierre de P2) se verificaron con **video sintético**. Antes de publicar, pruébalos con una cámara real en Chrome y en un celular.

---

## Despliegue en Railway

Un solo servicio sirve la web y la API, con SQLite y las fotos en un volumen. Usa `Dockerfile` y `railway.json`.

> **Antes de abrirlo al público:** `docs/decision_ia.md` tiene pendientes las condiciones de Groq y Google sobre consejo médico y menores. Mientras no se resuelvan, puedes publicar **sin `GROQ_API_KEY` ni `GEMINI_API_KEY`**: todo funciona menos el análisis de fotos, que se muestra como no disponible.

1. **Repositorio.** Sube a GitHub el contenido de `cuidapata-main/` de forma que `Dockerfile` y `railway.json` queden en la raíz. Si no, indica la carpeta en *Settings → Root Directory* y la ruta de `railway.json`. Comprueba antes con `git status` que no aparece ningún `.env`.
2. **Proyecto.** En Railway: *New Project → Deploy from GitHub repo*.
3. **Volumen.** Añade un volumen al servicio, montado en **`/data`**. Sin él, la app arranca igual, pero **cada despliegue borra las cuentas y las fotos**.
4. **Variables** (en el panel, pestaña *Variables*; nunca en el repositorio):

   | Variable | Valor |
   |---|---|
   | `NODE_ENV` | `production` |
   | `RUTA_BD` | `/data/cuidapata.db` |
   | `RUTA_FOTOS` | `/data/uploads` |
   | `TRUST_PROXY` | `1` |
   | `PROXY_CONFIRMADO` | `1` |
   | `GROQ_API_KEY` | Opcional. Tu clave: sin ella (ni la de Gemini) no hay análisis de fotos |
   | `GROQ_MODEL` | Opcional; por defecto `qwen/qwen3.8-27b` |
   | `GEMINI_API_KEY` | Opcional; solo se usa si falta `GROQ_API_KEY`. De un proyecto con facturación |
   | `OPENAI_API_KEY` | Opcional. Tu clave: sin ella no hay chat |

   - Las cinco primeras son **obligatorias**; las claves de IA, opcionales.
   - `PORT` lo pone Railway: no lo definas.
   - `HOST` no hace falta: en producción es `0.0.0.0`.
   - `SESSION_SECRET` **no se usa**. Las sesiones no van firmadas: cada una es un código aleatorio de 256 bits, y la base solo guarda su hash.
   - `ORIGENES_PERMITIDOS` no hace falta: el propio dominio se acepta solo.
5. **Dominio.** *Settings → Networking → Generate Domain*.
6. **Comprobar.** Abre `https://tu-dominio/api/health`: `ok` es `true` si está la clave de OpenAI, e `imagen` si está la de Groq o la de Gemini.
7. **Persistencia.** Registra una cuenta y una mascota con foto, y analiza una foto si configuraste Groq. Reinicia el servicio (*Deployments → Restart*) y **vuelve a desplegar** (*Redeploy*). La cuenta, la foto de la mascota y el historial deben seguir. La foto de la herida no se guarda nunca.
8. **Límite por IP.** Desde una red, recarga el inicio de sesión fallido más de 20 veces en un minuto hasta ver "Demasiadas consultas". Desde **otra red**, inicia sesión enseguida: debe funcionar. Si también falla, todos comparten límite porque `TRUST_PROXY` no recibe la IP real.
9. **Roles.** Con la CLI de Railway, abre una consola en el servicio (`railway ssh`) y ejecuta `node backend/administrar.mjs rol <correo> admin`.

Usa **una sola réplica**, porque SQLite no se comparte entre varias. Haz copias de seguridad del volumen.

**Probar el modo producción en local** (PowerShell, desde `cuidapata-main/`):

```powershell
$env:NODE_ENV="production"; $env:RUTA_BD="./data/test.db"; $env:RUTA_FOTOS="./uploads"; $env:TRUST_PROXY="1"; $env:PROXY_CONFIRMADO="1"; node backend/server.js
```

Abre `http://localhost:3001/`. Al terminar, cierra esa terminal para descartar las variables, y borra `data/test.db*` y `uploads/`.

---

## Publicación en GitHub Pages (Etapa 9)

Solo el **frontend estático** se publica en GitHub Pages. El **backend no** (requiere servidor Node.js).

1. Settings → Pages → Source: `main` branch / `root`
2. Sin backend, la app funcionará **sin análisis de fotos, sin Asistente IA y sin cuentas**. Solo quedan la demostración (`?demo=1`) y las clínicas.
3. Antes de publicar, revisa los puntos por resolver de `docs/decision_ia.md` (condiciones de Google y plan de pago). Para tener todas las funciones, usa mejor el despliegue en Railway de arriba. Si separas el backend, define `ORIGENES_PERMITIDOS` y pon su URL en `<meta name="cuidapata-backend">` de **todas** las páginas.
4. **Las cuentas no funcionan con el frontend en `github.io` y el backend en otro dominio** (por ejemplo `onrender.com`): la cookie de sesión es `SameSite=Lax` y el navegador no la envía entre sitios distintos. Publica ambos bajo el mismo dominio, por ejemplo `app.midominio.pe` y `api.midominio.pe`.

---

## Créditos y licencia

- Proyecto académico: UNA Puno — Inteligencia Artificial 2026-II
- Groq, Google Gemini, OpenAI API, Bootstrap 5, Leaflet; TensorFlow.js en el anexo
- Datos de veterinarias: **demostrativos** (reemplazar con datos reales verificados)
- Reglas clínicas: **pendientes de validación veterinaria**

---

**Desarrollado con fines educativos.** No usar en emergencias reales sin supervisión profesional.