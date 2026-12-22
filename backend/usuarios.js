// Cuentas, mascotas e historial de consultas.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import express from "express";
import bcrypt from "bcryptjs";

const COOKIE = "cuidapata_sesion";
const DURACION_SESION_MS = 7 * 24 * 60 * 60 * 1000;
const ESPECIES = ["perro", "gato", "otro"];
export const TIPOS_FOTO = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
// Iguala el tiempo de respuesta del login cuando el correo no existe.
const HASH_FICTICIO = bcrypt.hashSync(crypto.randomUUID(), 10);

const sha256 = (t) => crypto.createHash("sha256").update(t).digest("hex");
const fallo = (status, mensaje) => Object.assign(new Error(mensaje), { status, publico: true });

function texto(valor, max) {
  if (typeof valor !== "string") return null;
  return valor.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max) || null;
}

function numero(valor, min, max, campo, entero = false) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "number" || !(valor >= min && valor <= max) || (entero && !Number.isInteger(valor))) {
    throw fallo(400, `El campo ${campo} no es válido.`);
  }
  return valor;
}

function validarEmail(valor) {
  const email = typeof valor === "string" ? valor.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@<>"]+@[^\s@<>".]+(\.[^\s@<>".]+)+$/.test(email)) {
    throw fallo(400, "El correo no tiene un formato válido.");
  }
  return email;
}

function validarPassword(p) {
  if (typeof p !== "string" || p.length < 8 || !/\p{Lu}/u.test(p) || !/\d/.test(p) || !/[^\p{L}\d\s]/u.test(p)) {
    throw fallo(400, "La contraseña necesita al menos 8 caracteres, una mayúscula, un número y un símbolo.");
  }
  // bcrypt ignora todo lo que pase de 72 bytes.
  if (Buffer.byteLength(p) > 72) throw fallo(400, "La contraseña es demasiado larga.");
  return p;
}

function validarMascota(cuerpo) {
  const nombre = texto(cuerpo?.nombre, 60);
  if (!nombre) throw fallo(400, "El nombre de la mascota es obligatorio.");
  if (!ESPECIES.includes(cuerpo.especie)) throw fallo(400, "Elige la especie: perro, gato u otro.");
  return {
    nombre,
    especie: cuerpo.especie,
    raza: texto(cuerpo.raza, 60),
    edad_meses: numero(cuerpo.edad_meses, 0, 600, "edad", true),
    peso_kg: numero(cuerpo.peso_kg, 0.01, 200, "peso")
  };
}

export function tipoDeFoto(b) {
  if (!Buffer.isBuffer(b)) return null;
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "jpg";
  if (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  return null;
}

/** Envuelve un manejador para que sus errores nunca dejen la petición colgada. */
const ruta = (manejador) => async (req, res) => {
  try {
    await manejador(req, res);
  } catch (error) {
    if (!error.publico) console.error(`Error en ${req.method} ${req.path}:`, error);
    res.status(error.publico ? error.status : 500)
      .json({ error: error.publico ? error.message : "Error interno del servidor." });
  }
};

/**
 * @param {import("express").Express} app
 * @param {{ bd: object, limitarAuth: Function, carpetaFotos: string, produccion: boolean, niveles: string[] }} opciones
 */
export function registrarRutasUsuarios(app, { bd, limitarAuth, carpetaFotos, produccion, niveles }) {
  const opcionesCookie = { httpOnly: true, sameSite: "lax", secure: produccion, path: "/" };
  const publico = ({ id, nombre, email, rol }) => ({ id, nombre, email, rol });

  function leerToken(req) {
    const par = (req.headers.cookie || "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${COOKIE}=`));
    return par ? par.slice(COOKIE.length + 1) : null;
  }

  function usuarioDe(req) {
    const token = leerToken(req);
    return token
      ? bd.prepare(`SELECT u.* FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
                    WHERE s.token_hash = ? AND s.expira > ?`).get(sha256(token), Date.now())
      : undefined;
  }

  function abrirSesion(res, usuarioId) {
    const token = crypto.randomBytes(32).toString("hex");
    bd.prepare("DELETE FROM sesiones WHERE expira <= ?").run(Date.now());
    bd.prepare("INSERT INTO sesiones VALUES (?, ?, ?)").run(sha256(token), usuarioId, Date.now() + DURACION_SESION_MS);
    res.cookie(COOKIE, token, { ...opcionesCookie, maxAge: DURACION_SESION_MS });
  }

  function requiereAuth(req, res, next) {
    req.usuario = usuarioDe(req);
    if (!req.usuario) return res.status(401).json({ error: "Inicia sesión para continuar." });
    next();
  }

  const requiereRol = (...roles) => (req, res, next) =>
    roles.includes(req.usuario.rol) ? next() : res.status(403).json({ error: "Tu rol no permite esta acción." });

  /**
   * Alcance del usuario sobre una mascota: "total", "lectura" (veterinario vinculado) o
   * "propias" (veterinario que solo conserva las consultas que creó).
   * Responde 404 si no hay acceso, para no revelar qué identificadores existen.
   */
  function acceder(usuario, id) {
    const mascota = bd.prepare("SELECT * FROM mascotas WHERE id = ?").get(Number(id) || 0);
    if (mascota) {
      if (usuario.rol === "admin") return { mascota, alcance: "total" };
      if (usuario.rol === "dueno" && mascota.usuario_id === usuario.id) return { mascota, alcance: "total" };
      if (usuario.rol === "veterinario") {
        if (bd.prepare("SELECT 1 FROM mascota_veterinario WHERE mascota_id = ? AND veterinario_id = ?").get(mascota.id, usuario.id)) {
          return { mascota, alcance: "lectura" };
        }
        if (bd.prepare("SELECT 1 FROM consultas WHERE mascota_id = ? AND usuario_id = ?").get(mascota.id, usuario.id)) {
          return { mascota, alcance: "propias" };
        }
      }
    }
    throw fallo(404, "Mascota no encontrada.");
  }

  function exigir(usuario, id, ...alcances) {
    const acceso = acceder(usuario, id);
    if (!alcances.includes(acceso.alcance)) throw fallo(403, "No tienes permiso sobre esta mascota.");
    return acceso.mascota;
  }

  const mascotaPublica = ({ foto, usuario_id, ...m }) => ({ ...m, tiene_foto: Boolean(foto) });
  const borrarFoto = (nombre) => (nombre ? fs.rm(path.join(carpetaFotos, nombre), { force: true }) : null);

  // --- Autenticación ---------------------------------------------------------

  app.post("/api/auth/registro", limitarAuth, ruta(async (req, res) => {
    const nombre = texto(req.body?.nombre, 80);
    if (!nombre) throw fallo(400, "El nombre es obligatorio.");
    const email = validarEmail(req.body.email);
    const hash = await bcrypt.hash(validarPassword(req.body.password), 10);
    let id;
    try {
      // El rol nunca se toma del cliente: toda cuenta nueva es de dueño (ver administrar.mjs).
      id = bd.prepare("INSERT INTO usuarios (nombre, email, password_hash) VALUES (?, ?, ?)").run(nombre, email, hash).lastInsertRowid;
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") throw fallo(409, "No se pudo crear la cuenta con ese correo.");
      throw error;
    }
    abrirSesion(res, id);
    res.status(201).json({ usuario: { id, nombre, email, rol: "dueno" } });
  }));

  app.post("/api/auth/login", limitarAuth, ruta(async (req, res) => {
    const { email, password } = req.body || {};
    const usuario = typeof email === "string"
      ? bd.prepare("SELECT * FROM usuarios WHERE email = ?").get(email.trim().toLowerCase())
      : undefined;
    const coincide = await bcrypt.compare(typeof password === "string" ? password : "", usuario?.password_hash || HASH_FICTICIO);
    if (!usuario || !coincide) throw fallo(401, "Correo o contraseña incorrectos.");
    abrirSesion(res, usuario.id);
    res.json({ usuario: publico(usuario) });
  }));

  app.post("/api/auth/logout", ruta((req, res) => {
    const token = leerToken(req);
    if (token) bd.prepare("DELETE FROM sesiones WHERE token_hash = ?").run(sha256(token));
    res.clearCookie(COOKIE, opcionesCookie);
    res.json({ ok: true });
  }));

  app.delete("/api/auth/cuenta", requiereAuth, ruta(async (req, res) => {
    const { id } = req.usuario;
    const fotos = bd.prepare("SELECT foto FROM mascotas WHERE usuario_id = ? AND foto IS NOT NULL").all(id);
    bd.transaction(() => {
      // Las consultas de sus mascotas caen por CASCADE; las de mascotas ajenas se conservan sin su autor ni validador.
      bd.prepare("UPDATE consultas SET usuario_id = NULL WHERE usuario_id = ?").run(id);
      bd.prepare("UPDATE consultas SET validado_por = NULL WHERE validado_por = ?").run(id);
      bd.prepare("DELETE FROM usuarios WHERE id = ?").run(id);
    })();
    res.clearCookie(COOKIE, opcionesCookie);
    await Promise.all(fotos.map((f) => borrarFoto(f.foto)));
    res.json({ ok: true });
  }));

  // Sin sesión responde 200 con null: es el caso normal de un invitado, no un error.
  app.get("/api/auth/yo", ruta((req, res) => {
    const usuario = usuarioDe(req);
    res.set("Cache-Control", "no-store").json({ usuario: usuario ? publico(usuario) : null });
  }));

  // --- Mascotas --------------------------------------------------------------

  app.get("/api/mascotas", requiereAuth, ruta((req, res) => {
    const { id, rol } = req.usuario;
    const base = "SELECT m.*, u.nombre AS dueno FROM mascotas m JOIN usuarios u ON u.id = m.usuario_id";
    const filas = rol === "admin"
      ? bd.prepare(`${base} ORDER BY m.nombre`).all()
      : rol === "veterinario"
        ? bd.prepare(`${base} WHERE m.id IN (SELECT mascota_id FROM mascota_veterinario WHERE veterinario_id = @id
                      UNION SELECT mascota_id FROM consultas WHERE usuario_id = @id) ORDER BY m.nombre`).all({ id })
        : bd.prepare(`${base} WHERE m.usuario_id = ? ORDER BY m.nombre`).all(id);
    res.json({ mascotas: filas.map(mascotaPublica) });
  }));

  app.post("/api/mascotas", requiereAuth, requiereRol("dueno", "admin"), ruta((req, res) => {
    const id = bd.prepare(`INSERT INTO mascotas (usuario_id, nombre, especie, raza, edad_meses, peso_kg)
                           VALUES (@usuario_id, @nombre, @especie, @raza, @edad_meses, @peso_kg)`)
      .run({ ...validarMascota(req.body), usuario_id: req.usuario.id }).lastInsertRowid;
    res.status(201).json({ mascota: mascotaPublica(acceder(req.usuario, id).mascota) });
  }));

  app.get("/api/mascotas/:id", requiereAuth, ruta((req, res) => {
    res.json({ mascota: mascotaPublica(acceder(req.usuario, req.params.id).mascota) });
  }));

  app.put("/api/mascotas/:id", requiereAuth, ruta((req, res) => {
    const { id } = exigir(req.usuario, req.params.id, "total");
    bd.prepare(`UPDATE mascotas SET nombre = @nombre, especie = @especie, raza = @raza,
                edad_meses = @edad_meses, peso_kg = @peso_kg WHERE id = @id`).run({ ...validarMascota(req.body), id });
    res.json({ mascota: mascotaPublica(acceder(req.usuario, id).mascota) });
  }));

  app.delete("/api/mascotas/:id", requiereAuth, ruta(async (req, res) => {
    const mascota = exigir(req.usuario, req.params.id, "total");
    bd.prepare("DELETE FROM mascotas WHERE id = ?").run(mascota.id);
    await borrarFoto(mascota.foto);
    res.json({ ok: true });
  }));

  // La carpeta de fotos no se publica: cada imagen pasa por el control de acceso.
  app.put("/api/mascotas/:id/foto", requiereAuth, express.raw({ type: "image/*", limit: "5mb" }), ruta(async (req, res) => {
    const mascota = exigir(req.usuario, req.params.id, "total");
    const extension = tipoDeFoto(req.body);
    if (!extension) throw fallo(415, "La foto debe ser JPG, PNG o WebP.");
    const nombre = `${crypto.randomUUID()}.${extension}`;
    await fs.mkdir(carpetaFotos, { recursive: true });
    await fs.writeFile(path.join(carpetaFotos, nombre), req.body);
    bd.prepare("UPDATE mascotas SET foto = ? WHERE id = ?").run(nombre, mascota.id);
    await borrarFoto(mascota.foto);
    res.json({ ok: true });
  }));

  app.get("/api/mascotas/:id/foto", requiereAuth, ruta(async (req, res) => {
    const { foto } = acceder(req.usuario, req.params.id).mascota;
    const datos = foto && await fs.readFile(path.join(carpetaFotos, foto)).catch(() => null);
    if (!datos) throw fallo(404, "Esta mascota no tiene foto.");
    res.set({
      "Content-Type": TIPOS_FOTO[path.extname(foto).slice(1)],
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store"
    }).send(datos);
  }));

  // --- Consultas -------------------------------------------------------------

  app.post("/api/consultas", requiereAuth, ruta((req, res) => {
    const c = req.body || {};
    const { id: mascota_id } = exigir(req.usuario, c.mascota_id, "total", "lectura");
    if (!["imagen", "chat"].includes(c.tipo)) throw fallo(400, "Tipo de consulta no válido.");
    const deImagen = c.tipo === "imagen";
    const consulta = {
      mascota_id,
      usuario_id: req.usuario.id,
      tipo: c.tipo,
      condicion: texto(c.condicion, 200),
      porcentaje: deImagen ? numero(c.porcentaje, 0, 100, "porcentaje", true) : null,
      urgencia: niveles.includes(c.urgencia) ? c.urgencia : null,
      recomendacion: texto(c.recomendacion, 4000),
      origen: req.usuario.rol === "veterinario" ? "veterinario" : "ia"
    };
    if (!consulta.condicion || !consulta.recomendacion || (deImagen && (consulta.porcentaje === null || !consulta.urgencia))) {
      throw fallo(400, "Faltan datos de la consulta.");
    }
    const id = bd.prepare(`INSERT INTO consultas (mascota_id, usuario_id, tipo, condicion, porcentaje, urgencia, recomendacion, origen)
                           VALUES (@mascota_id, @usuario_id, @tipo, @condicion, @porcentaje, @urgencia, @recomendacion, @origen)`)
      .run(consulta).lastInsertRowid;
    res.status(201).json({ id });
  }));

  app.patch("/api/consultas/:id/validar", requiereAuth, requiereRol("veterinario", "admin"), ruta((req, res) => {
    const consulta = bd.prepare("SELECT id, mascota_id FROM consultas WHERE id = ?").get(Number(req.params.id) || 0);
    if (!consulta) throw fallo(404, "Consulta no encontrada.");
    exigir(req.usuario, consulta.mascota_id, "total", "lectura");
    // Repetir la validación no cambia quién ni cuándo la hizo.
    bd.prepare("UPDATE consultas SET validado_por = ?, fecha_validacion = ? WHERE id = ? AND fecha_validacion IS NULL")
      .run(req.usuario.id, new Date().toISOString(), consulta.id);
    const { fecha_validacion } = bd.prepare("SELECT fecha_validacion FROM consultas WHERE id = ?").get(consulta.id);
    res.json({ id: consulta.id, validada: true, fecha_validacion });
  }));

  app.get("/api/mascotas/:id/consultas", requiereAuth, ruta((req, res) => {
    const { mascota, alcance } = acceder(req.usuario, req.params.id);
    const pagina = Math.max(1, Math.trunc(Number(req.query.pagina)) || 1);
    const limite = Math.min(50, Math.max(1, Math.trunc(Number(req.query.limite)) || 10));
    const filtro = `FROM consultas WHERE mascota_id = @mascota${alcance === "propias" ? " AND usuario_id = @usuario" : ""}`;
    const datos = { mascota: mascota.id, usuario: req.usuario.id };
    const { total } = bd.prepare(`SELECT COUNT(*) AS total ${filtro}`).get(datos);
    const consultas = bd.prepare(`SELECT id, fecha, tipo, condicion, porcentaje, urgencia, recomendacion, origen,
                                  fecha_validacion ${filtro}
                                  ORDER BY fecha DESC, id DESC LIMIT @limite OFFSET @desde`)
      .all({ ...datos, limite, desde: (pagina - 1) * limite })
      .map((c) => ({ ...c, validada: Boolean(c.fecha_validacion) }));
    res.json({ consultas, pagina, limite, total });
  }));

  return { requiereAuth };
}
