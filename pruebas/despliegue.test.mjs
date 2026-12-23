// Arranca el servidor como en Railway: un solo servicio, en producción y detrás de un proxy.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const leer = (f) => fs.readFileSync(path.join(raiz, f), "utf8");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cuidapata-rail-"));
const datos = path.join(tmp, "volumen", "data"); // no existe todavía: lo crea el arranque
const DOMINIO = "cuidapata.up.railway.app";
let puerto, proceso, salida = "";

async function arrancar() {
  const { HOST, ORIGENES_PERMITIDOS, ...resto } = process.env;
  proceso = spawn(process.execPath, ["backend/server.js"], {
    cwd: raiz,
    stdio: ["ignore", "pipe", "ignore"],
    env: {
      ...resto, NODE_ENV: "production", PORT: puerto, TRUST_PROXY: "1", PROXY_CONFIRMADO: "1", OPENAI_API_KEY: "", GROQ_API_KEY: "", GEMINI_API_KEY: "",
      RUTA_BD: path.join(datos, "cuidapata.db"), RUTA_FOTOS: path.join(datos, "uploads")
    }
  });
  salida = "";
  await new Promise((r, x) => { proceso.stdout.on("data", (d) => (salida += d).includes("escuchando") && r()); proceso.on("exit", x); });
}
const parar = () => new Promise((r) => { proceso.removeAllListeners("exit"); proceso.on("exit", r); proceso.kill(); });

/** Petición tal como llega del proxy de Railway (fetch no deja escribir Host ni Origin). */
const pedir = (metodo, ruta, { cuerpo, tipo = "application/json", origen, cookie } = {}) => new Promise((r, x) => {
  const req = http.request({
    host: "127.0.0.1", port: puerto, method: metodo, path: ruta,
    headers: {
      host: DOMINIO, "x-forwarded-host": DOMINIO, "x-forwarded-for": "203.0.113.7", "x-forwarded-proto": "https",
      ...(cuerpo && { "content-type": tipo, "content-length": Buffer.byteLength(cuerpo) }), ...(origen && { origin: origen }), ...(cookie && { cookie })
    }
  }, (res) => {
    const partes = [];
    res.on("data", (d) => partes.push(d)).on("end", () => r({ codigo: res.statusCode, texto: Buffer.concat(partes).toString(), cabeceras: res.headers }));
  });
  req.on("error", x).end(cuerpo);
});

before(async () => {
  puerto = await new Promise((r) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => r(port)); });
  });
  await arrancar();
});
after(async () => { await parar(); fs.rmSync(tmp, { recursive: true, force: true }); });

test("Despliegue: escucha en 0.0.0.0 con el PORT dado y responde al healthcheck", async () => {
  assert.match(salida, new RegExp(`escuchando en http://0\\.0\\.0\\.0:${puerto}`));
  assert.equal((await pedir("GET", "/api/health")).codigo, 200);
});

test("Despliegue: sirve el frontend completo y nada más de la raíz del proyecto", async () => {
  const precache = [...leer("sw.js").match(/PROPIOS = \[([\s\S]*?)\]/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const paginas = fs.readdirSync(path.join(raiz, "pages")).filter((f) => f.endsWith(".html")).map((f) => `pages/${f}`);
  for (const f of ["", ...precache, ...paginas, "data/reglas.json", "data/veterinarias.json", "data/casos_prueba.json"]) {
    assert.equal((await pedir("GET", `/${f}`)).codigo, 200, f || "/");
  }
  // data/test.db es la ruta de la guía de verificación local: nunca debe poder descargarse.
  for (const f of ["backend/server.js", "backend/.env.example", ".env", ".gitignore", "data/test.db", "data/", "uploads/", "README.md",
    "dataset/README.md", "Dockerfile", "js/..%2fbackend/.env.example", "pages/%2e%2e/README.md"]) {
    assert.equal((await pedir("GET", `/${f}`)).codigo, 404, f);
  }
});

test("Despliegue: acepta su propio dominio y rechaza los ajenos; cuenta y foto sobreviven a un reinicio", async () => {
  const cuerpo = JSON.stringify({ nombre: "Ana", email: "ana@prueba.test", password: "Segura#2026" });
  assert.equal((await pedir("POST", "/api/auth/registro", { cuerpo, origen: "https://malo.example" })).codigo, 403);
  const alta = await pedir("POST", "/api/auth/registro", { cuerpo, origen: `https://${DOMINIO}` });
  assert.equal(alta.codigo, 201);
  assert.match(alta.cabeceras["set-cookie"][0], /Secure/);
  const cookie = alta.cabeceras["set-cookie"][0].split(";")[0];
  const { id } = JSON.parse((await pedir("POST", "/api/mascotas", { cuerpo: '{"nombre":"Luna","especie":"perro"}', cookie })).texto).mascota;
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]);
  assert.equal((await pedir("PUT", `/api/mascotas/${id}/foto`, { cuerpo: png, tipo: "image/png", cookie })).codigo, 200);
  assert.ok(fs.existsSync(path.join(datos, "cuidapata.db")));
  assert.equal(fs.readdirSync(path.join(datos, "uploads")).length, 1);

  await parar();
  await arrancar();
  assert.equal(JSON.parse((await pedir("GET", "/api/auth/yo", { cookie })).texto).usuario.email, "ana@prueba.test");
  assert.equal((await pedir("GET", `/api/mascotas/${id}/foto`, { cookie })).codigo, 200);
});

test("Despliegue: sin RUTA_BD, producción usa /data y local usa backend/datos", () => {
  const ruta = (NODE_ENV) => spawnSync(process.execPath, ["--input-type=module", "-e", 'import { rutaBD } from "./backend/db.js"; console.log(rutaBD())'],
    { cwd: raiz, encoding: "utf8", env: { ...process.env, NODE_ENV, RUTA_BD: "" } }).stdout.trim();
  assert.equal(ruta("production"), "/data/cuidapata.db");
  assert.equal(ruta(""), path.join(raiz, "backend", "datos", "cuidapata.db"));
});

test("Despliegue: railway.json y Dockerfile arrancan el mismo comando y la imagen excluye secretos y datos", () => {
  const { deploy } = JSON.parse(leer("railway.json"));
  assert.deepEqual([deploy.startCommand, deploy.healthcheckPath], ["node backend/server.js", "/api/health"]);
  assert.match(leer("Dockerfile"), /CMD \["node", "backend\/server\.js"\]/);
  // Sin esto npm intenta compilar better-sqlite3, y la imagen no tiene compilador.
  assert.match(leer("backend/.npmrc"), /^ignore-scripts=true$/m);
  assert.match(leer("Dockerfile"), /COPY .*backend\/\.npmrc[\s\S]*npm ci/);
  const ignorados = leer(".dockerignore").split(/\r?\n/);
  for (const regla of ["*", "**/.env", "**/*.db", "backend/datos", "backend/uploads"]) assert.ok(ignorados.includes(regla), regla);
});
