// Arranca backend/server.js de verdad, con base de datos y fotos temporales y sin red externa.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { abrirBD } from "../backend/db.js";

const backend = fileURLToPath(new URL("../backend/", import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cuidapata-"));
const procesos = [];
const CLAVE = "Segura#2026";

async function arrancar(extra = {}) {
  const puerto = await new Promise((r) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => r(port)); });
  });
  const p = spawn(process.execPath, [path.join(backend, "server.js")], {
    cwd: tmp, // sin .env: la configuración sale solo de aquí
    stdio: ["ignore", "pipe", "inherit"],
    env: {
      ...process.env, PORT: puerto, HOST: "127.0.0.1", OPENAI_API_KEY: "", GROQ_API_KEY: "", GEMINI_API_KEY: "", TRUST_PROXY: "0", NODE_ENV: "",
      ORIGENES_PERMITIDOS: "http://localhost:8000", MAX_PETICIONES_POR_MINUTO: "1000",
      RUTA_BD: path.join(tmp, "prueba.db"), RUTA_FOTOS: path.join(tmp, "fotos"), ...extra
    }
  });
  procesos.push(p);
  await new Promise((r, x) => { p.stdout.on("data", (d) => String(d).includes("escuchando") && r()); p.on("exit", x); });
  return `http://127.0.0.1:${puerto}`;
}

function cliente(base) {
  let cookie = "";
  const pedir = async (metodo, ruta, cuerpo, cabeceras = {}) => {
    const crudo = Buffer.isBuffer(cuerpo);
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { "Content-Type": crudo ? "image/png" : "application/json", ...(cookie && { cookie }), ...cabeceras },
      body: cuerpo === undefined ? undefined : crudo ? cuerpo : JSON.stringify(cuerpo)
    });
    const nueva = r.headers.get("set-cookie");
    if (nueva) cookie = nueva.split(";")[0];
    const esJson = r.headers.get("content-type")?.includes("json");
    return { codigo: r.status, datos: esJson ? await r.json() : Buffer.from(await r.arrayBuffer()), cookie: nueva, r };
  };
  return Object.assign(pedir, { cookieActual: () => cookie, usarCookie: (c) => (cookie = c) });
}

async function cuenta(nombre) {
  const c = cliente(url);
  const r = await c("POST", "/api/auth/registro", { nombre, email: `${nombre}@prueba.test`, password: CLAVE });
  assert.equal(r.codigo, 201);
  return c;
}
const administrar = (...args) =>
  execFileSync(process.execPath, [path.join(backend, "administrar.mjs"), ...args.map(String)], {
    cwd: tmp, env: { ...process.env, RUTA_BD: path.join(tmp, "prueba.db") }, encoding: "utf8"
  });
const consulta = (mascota_id, condicion = "Corte") => ({
  mascota_id, tipo: "imagen", condicion, porcentaje: 81, urgencia: "IR PRONTO", recomendacion: "Acude pronto."
});

let url, ana, beto, vet, admin, luna, toby;
before(async () => {
  url = await arrancar();
  [ana, beto, vet, admin] = await Promise.all(["ana", "beto", "vet", "admin"].map(cuenta));
  luna = (await ana("POST", "/api/mascotas", { nombre: "Luna", especie: "perro", edad_meses: 30, peso_kg: 8.5 })).datos.mascota.id;
  toby = (await beto("POST", "/api/mascotas", { nombre: "Toby", especie: "gato" })).datos.mascota.id;
  administrar("rol", "vet@prueba.test", "veterinario");
  administrar("rol", "admin@prueba.test", "admin");
  administrar("vincular", luna, "vet@prueba.test");
});
after(async () => {
  await Promise.all(procesos.map((p) => new Promise((r) => { p.removeAllListeners("exit"); p.on("exit", r); p.kill(); })));
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test("BD: migrar dos veces conserva los datos y crea tablas e índices", () => {
  const ruta = path.join(tmp, "migracion.db");
  const primera = abrirBD(ruta);
  primera.prepare("INSERT INTO usuarios (nombre, email, password_hash) VALUES ('a','a@a.aa','h')").run();
  primera.close();
  const bd = abrirBD(ruta);
  assert.equal(bd.prepare("SELECT rol FROM usuarios").get().rol, "dueno");
  const nombres = bd.prepare("SELECT name FROM sqlite_master").all().map((f) => f.name);
  for (const n of ["mascotas", "consultas", "mascota_veterinario", "idx_mascotas_usuario", "idx_consultas_mascota"]) assert.ok(nombres.includes(n), n);
  assert.throws(() => bd.prepare("UPDATE usuarios SET rol = 'root'").run(), /CHECK/);
  bd.close();
});

test("Registro: valida correo y contraseña, no duplica y no acepta el rol del cliente", async () => {
  const c = cliente(url);
  const intentar = (d) => c("POST", "/api/auth/registro", { nombre: "Eva", email: "eva@prueba.test", password: CLAVE, ...d });
  for (const email of ["eva", "eva@", "eva@x", "e va@x.com", "<b>@x.com", "", null, {}]) assert.equal((await intentar({ email })).codigo, 400, String(email));
  for (const password of ["Ab1#", "minuscula#1", "SinNumero#", "SinSimbolo1", null]) assert.equal((await intentar({ password })).codigo, 400, String(password));
  const r = await intentar({ rol: "admin" });
  assert.equal(r.codigo, 201);
  assert.equal(r.datos.usuario.rol, "dueno");
  assert.ok(!JSON.stringify(r.datos).includes("hash"));
  assert.equal((await intentar({ email: "EVA@prueba.test" })).codigo, 409);
});

test("Login y logout: cookie httpOnly, sesión anulada en el servidor", async () => {
  const c = cliente(url);
  assert.equal((await c("GET", "/api/auth/yo")).datos.usuario, null);
  assert.equal((await c("POST", "/api/auth/login", { email: "ana@prueba.test", password: "Otra#2026" })).codigo, 401);
  assert.equal((await c("POST", "/api/auth/login", { email: "nadie@prueba.test", password: CLAVE })).codigo, 401);
  const r = await c("POST", "/api/auth/login", { email: " Ana@prueba.test", password: CLAVE });
  assert.equal(r.codigo, 200);
  assert.match(r.cookie, /HttpOnly/i);
  assert.match(r.cookie, /SameSite=Lax/i);
  assert.doesNotMatch(r.cookie, /Secure/i);
  assert.equal((await c("GET", "/api/auth/yo")).datos.usuario.nombre, "ana");
  const robada = c.cookieActual();
  await c("POST", "/api/auth/logout");
  c.usarCookie(robada);
  assert.equal((await c("GET", "/api/auth/yo")).datos.usuario, null);
  assert.equal((await c("GET", "/api/mascotas")).codigo, 401);
});

test("Acceso: el dueño no ve ni modifica mascotas ajenas", async () => {
  assert.deepEqual((await ana("GET", "/api/mascotas")).datos.mascotas.map((m) => m.nombre), ["Luna"]);
  for (const [metodo, ruta, cuerpo] of [
    ["GET", `/api/mascotas/${toby}`], ["PUT", `/api/mascotas/${toby}`, { nombre: "X", especie: "perro" }],
    ["DELETE", `/api/mascotas/${toby}`], ["GET", `/api/mascotas/${toby}/consultas`],
    ["GET", `/api/mascotas/${toby}/foto`], ["POST", "/api/consultas", consulta(toby)]
  ]) assert.equal((await ana(metodo, ruta, cuerpo)).codigo, 404, `${metodo} ${ruta}`);
});

test("Mascotas: el dueño crea, edita y los datos inválidos se rechazan", async () => {
  const { id } = (await beto("POST", "/api/mascotas", { nombre: "Milo", especie: "gato" })).datos.mascota;
  const r = await beto("PUT", `/api/mascotas/${id}`, { nombre: "Milo II", especie: "gato", peso_kg: 4 });
  assert.equal(r.datos.mascota.nombre, "Milo II");
  for (const mal of [{ nombre: "" }, { especie: "dragón" }, { peso_kg: -1 }, { edad_meses: 1.5 }, { peso_kg: "4" }]) {
    assert.equal((await beto("PUT", `/api/mascotas/${id}`, { nombre: "M", especie: "gato", ...mal })).codigo, 400, JSON.stringify(mal));
  }
  assert.equal((await beto("DELETE", `/api/mascotas/${id}`)).codigo, 200);
});

test("Veterinario: solo ve las vinculadas, no las edita y conserva sus propias consultas", async () => {
  assert.deepEqual((await vet("GET", "/api/mascotas")).datos.mascotas.map((m) => m.nombre), ["Luna"]);
  assert.equal((await vet("GET", `/api/mascotas/${toby}`)).codigo, 404);
  assert.equal((await vet("PUT", `/api/mascotas/${luna}`, { nombre: "X", especie: "perro" })).codigo, 403);
  assert.equal((await vet("POST", "/api/mascotas", { nombre: "X", especie: "perro" })).codigo, 403);

  administrar("vincular", toby, "vet@prueba.test");
  await vet("POST", "/api/consultas", consulta(toby, "Del veterinario"));
  await beto("POST", "/api/consultas", consulta(toby, "Del dueño"));
  assert.equal((await vet("GET", `/api/mascotas/${toby}/consultas`)).datos.total, 2);
  administrar("desvincular", toby, "vet@prueba.test");
  const { consultas } = (await vet("GET", `/api/mascotas/${toby}/consultas`)).datos;
  assert.deepEqual(consultas.map((c) => [c.condicion, c.origen]), [["Del veterinario", "veterinario"]]);
  assert.equal((await vet("POST", "/api/consultas", consulta(toby))).codigo, 403);
});

test("Admin: ve todo, y ninguna respuesta expone correos ajenos ni hashes", async () => {
  const { mascotas } = (await admin("GET", "/api/mascotas")).datos;
  assert.ok(["Luna", "Toby"].every((n) => mascotas.some((m) => m.nombre === n)));
  assert.equal((await admin("GET", `/api/mascotas/${toby}/consultas`)).codigo, 200);
  assert.doesNotMatch(JSON.stringify(mascotas), /@prueba|hash|usuario_id/);
});

test("Consultas: guarda, pagina de la más nueva a la más antigua y rechaza datos incompletos", async () => {
  for (let i = 1; i <= 5; i++) assert.equal((await ana("POST", "/api/consultas", consulta(luna, `C${i}`))).codigo, 201);
  const pagina = async (n) => (await ana("GET", `/api/mascotas/${luna}/consultas?pagina=${n}&limite=2`)).datos;
  const p1 = await pagina(1);
  assert.deepEqual([p1.total, p1.limite, p1.consultas.map((c) => c.condicion)], [5, 2, ["C5", "C4"]]);
  assert.equal(p1.consultas[0].origen, "ia");
  assert.deepEqual((await pagina(3)).consultas.map((c) => c.condicion), ["C1"]);
  assert.equal((await ana("GET", `/api/mascotas/${luna}/consultas?pagina=-1&limite=9999`)).datos.limite, 50);
  assert.equal((await cliente(url)("POST", "/api/consultas", consulta(luna))).codigo, 401, "sin sesión no se guarda");
  for (const mal of [{ tipo: "otro" }, { porcentaje: 101 }, { urgencia: "NINGUNA" }, { condicion: "" }]) {
    assert.equal((await ana("POST", "/api/consultas", { ...consulta(luna), ...mal })).codigo, 400, JSON.stringify(mal));
  }
  assert.equal((await ana("POST", "/api/consultas", { mascota_id: luna, tipo: "chat", condicion: "¿Es grave?", recomendacion: "Vigila." })).codigo, 201);
});

test("Fotos: nombre aleatorio, carpeta no publicada y borrado en cascada con la mascota", async () => {
  const { id } = (await beto("POST", "/api/mascotas", { nombre: "Kira", especie: "perro" })).datos.mascota;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from("datos")]);
  assert.equal((await beto("PUT", `/api/mascotas/${id}/foto`, Buffer.from("<svg onload=x>"))).codigo, 415);
  assert.equal((await beto("PUT", `/api/mascotas/${id}/foto`, png)).codigo, 200);
  const [archivo, ...otros] = fs.readdirSync(path.join(tmp, "fotos"));
  assert.match(archivo, /^[0-9a-f-]{36}\.png$/);
  assert.equal(otros.length, 0);
  const foto = await beto("GET", `/api/mascotas/${id}/foto`);
  assert.deepEqual(foto.datos, png);
  assert.equal(foto.r.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await ana("GET", `/api/mascotas/${id}/foto`)).codigo, 404);
  for (const ruta of [`/uploads/${archivo}`, `/fotos/${archivo}`]) assert.equal((await beto("GET", ruta)).codigo, 404);

  await beto("POST", "/api/consultas", consulta(id));
  assert.equal((await beto("DELETE", `/api/mascotas/${id}`)).codigo, 200);
  const bd = abrirBD(path.join(tmp, "prueba.db"));
  assert.equal(bd.prepare("SELECT COUNT(*) AS n FROM consultas WHERE mascota_id = ?").get(id).n, 0);
  bd.close();
  assert.equal(fs.readdirSync(path.join(tmp, "fotos")).length, 0);
});

test("Validación: solo veterinario vinculado o admin, una sola vez, y sobrevive a la baja de quien validó", async () => {
  const vet2 = await cuenta("vet2");
  administrar("rol", "vet2@prueba.test", "veterinario");
  const { id: mascota } = (await ana("POST", "/api/mascotas", { nombre: "Nala", especie: "gato" })).datos.mascota;
  const { id } = (await ana("POST", "/api/consultas", consulta(mascota))).datos;
  const estado = async () => (await ana("GET", `/api/mascotas/${mascota}/consultas`)).datos.consultas[0];
  const validar = (c) => c("PATCH", `/api/consultas/${id}/validar`);

  assert.equal((await estado()).validada, false);
  assert.equal((await validar(ana)).codigo, 403, "dueño");
  assert.equal((await validar(cliente(url))).codigo, 401, "invitado");
  assert.equal((await validar(vet2)).codigo, 404, "veterinario no vinculado");
  administrar("vincular", mascota, "vet2@prueba.test");
  const r = await validar(vet2);
  assert.equal(r.codigo, 200);
  assert.ok(r.datos.fecha_validacion);
  assert.equal((await validar(admin)).datos.fecha_validacion, r.datos.fecha_validacion, "no se sobrescribe");
  assert.equal((await vet2("DELETE", "/api/auth/cuenta")).codigo, 200);
  const final = await estado();
  assert.deepEqual([final.validada, final.fecha_validacion], [true, r.datos.fecha_validacion]);
  assert.ok(!("validado_por" in final));
});

test("Baja de cuenta: borra usuario, mascotas, consultas y fotos, y cierra la sesión", async () => {
  assert.equal((await cliente(url)("DELETE", "/api/auth/cuenta")).codigo, 401);
  const eva = await cuenta("baja");
  const { id } = (await eva("POST", "/api/mascotas", { nombre: "Rex", especie: "perro" })).datos.mascota;
  await eva("PUT", `/api/mascotas/${id}/foto`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]));
  await eva("POST", "/api/consultas", consulta(id));
  administrar("vincular", id, "vet@prueba.test");
  await vet("POST", "/api/consultas", consulta(id));
  assert.equal(fs.readdirSync(path.join(tmp, "fotos")).length, 1);

  const sesion = eva.cookieActual();
  assert.equal((await eva("DELETE", "/api/auth/cuenta")).codigo, 200);
  eva.usarCookie(sesion);
  assert.equal((await eva("GET", "/api/auth/yo")).datos.usuario, null);
  assert.equal((await eva("POST", "/api/auth/login", { email: "baja@prueba.test", password: CLAVE })).codigo, 401);
  const bd = abrirBD(path.join(tmp, "prueba.db"));
  const contar = (sql) => bd.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(id).n;
  assert.deepEqual([contar("mascotas WHERE id = ?"), contar("consultas WHERE mascota_id = ?"), contar("mascota_veterinario WHERE mascota_id = ?")], [0, 0, 0]);
  bd.close();
  assert.equal(fs.readdirSync(path.join(tmp, "fotos")).length, 0);
  assert.equal((await ana("GET", `/api/mascotas/${luna}`)).codigo, 200, "las demás cuentas siguen");
});

test("Baja de veterinario: sus consultas en mascotas ajenas se conservan sin autor ni validador", async () => {
  const vet3 = await cuenta("vet3");
  administrar("rol", "vet3@prueba.test", "veterinario");
  const { id: mascota } = (await beto("POST", "/api/mascotas", { nombre: "Kira", especie: "perro" })).datos.mascota;
  administrar("vincular", mascota, "vet3@prueba.test");
  const { id } = (await vet3("POST", "/api/consultas", consulta(mascota))).datos;
  await vet3("PATCH", `/api/consultas/${id}/validar`);
  const leer = async () => (await beto("GET", `/api/mascotas/${mascota}/consultas`)).datos.consultas;
  const antes = await leer();
  assert.equal((await vet3("DELETE", "/api/auth/cuenta")).codigo, 200);
  assert.deepEqual(await leer(), antes, "el dueño ve la misma consulta, todavía validada");
  const bd = abrirBD(path.join(tmp, "prueba.db"));
  assert.deepEqual(bd.prepare("SELECT usuario_id, validado_por FROM consultas WHERE id = ?").get(id), { usuario_id: null, validado_por: null });
  assert.equal(bd.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE email = 'vet3@prueba.test'").get().n, 0);
  bd.close();
});

test("BD: una base de la fase 1 recibe fecha_validacion sin perder consultas", () => {
  const ruta = path.join(tmp, "fase1.db");
  const vieja = abrirBD(ruta);
  vieja.exec(`ALTER TABLE consultas DROP COLUMN fecha_validacion;
    ALTER TABLE consultas ALTER COLUMN usuario_id SET NOT NULL;
    INSERT INTO usuarios (nombre, email, password_hash) VALUES ('a','a@a.aa','h');
    INSERT INTO mascotas (usuario_id, nombre, especie) VALUES (1,'m','perro');
    INSERT INTO consultas (mascota_id, usuario_id, tipo) VALUES (1,1,'chat');`);
  vieja.close();
  const bd = abrirBD(ruta);
  assert.deepEqual(bd.prepare("SELECT tipo, fecha_validacion FROM consultas").all(), [{ tipo: "chat", fecha_validacion: null }]);
  bd.exec("UPDATE consultas SET usuario_id = NULL");
  assert.deepEqual(bd.pragma("foreign_key_check"), []);
  bd.close();
});

test("Análisis de imagen: sin clave responde 503 y comparte el límite por IP", async () => {
  const base = await arrancar({ MAX_PETICIONES_POR_MINUTO: "2", RUTA_BD: path.join(tmp, "vision.db") });
  const c = cliente(base);
  const enviar = () => c("POST", "/api/analizar-imagen", Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const r = await enviar();
  assert.equal(r.codigo, 503);
  assert.match(r.datos.error, /no configurado/);
  assert.deepEqual([(await enviar()).codigo, (await enviar()).codigo], [503, 429]);
  assert.equal((await c("GET", "/api/health")).datos.imagen, false);
});

test("Análisis de imagen: en producción exige cuenta; en local admite invitados", async () => {
  const pedir = async (NODE_ENV) => {
    const c = cliente(await arrancar({ NODE_ENV, GROQ_API_KEY: "ficticia", GROQ_BASE_URL: "http://127.0.0.1:9", RUTA_BD: path.join(tmp, "cuentas.db") }));
    // Un cuerpo que no es foto se rechaza con 415 antes de contactar con la IA.
    const enviar = async () => (await c("POST", "/api/analizar-imagen", Buffer.from("no es una foto"))).codigo;
    const invitado = await enviar();
    await c("POST", "/api/auth/registro", { nombre: "n", email: `n${NODE_ENV}@prueba.test`, password: CLAVE });
    return [(await c("GET", "/api/health")).datos.imagen_requiere_cuenta, invitado, await enviar()];
  };
  assert.deepEqual(await pedir("production"), [true, 401, 415]);
  assert.deepEqual(await pedir(""), [false, 415, 415]);
});

test("Seguridad: límite en /api/auth, origen ajeno, cookie Secure en producción y health sin clave", async () => {
  const base = await arrancar({ MAX_PETICIONES_POR_MINUTO: "3", NODE_ENV: "production", RUTA_BD: path.join(tmp, "limite.db") });
  const c = cliente(base);
  const r = await c("POST", "/api/auth/registro", { nombre: "p", email: "p@prueba.test", password: CLAVE });
  assert.match(r.cookie, /Secure/i);
  assert.equal((await c("POST", "/api/mascotas", { nombre: "X", especie: "gato" }, { origin: "https://malo.example" })).codigo, 403);
  const intento = () => c("POST", "/api/auth/login", { email: "p@prueba.test", password: "x" });
  assert.deepEqual([(await intento()).codigo, (await intento()).codigo, (await intento()).codigo], [401, 401, 429]);
  assert.equal((await c("GET", "/api/auth/yo")).codigo, 200, "consultar la sesión no gasta intentos");
  const salud = await c("GET", "/api/health", undefined, { origin: "http://localhost:8000" });
  assert.equal(salud.datos.ok, false);
  assert.equal(salud.r.headers.get("access-control-allow-credentials"), "true");
});
