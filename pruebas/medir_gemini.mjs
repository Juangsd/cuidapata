// Mide /api/analizar-imagen con la IA REAL (Groq, o Gemini si solo está su clave). Consume cuota; no forma parte de las pruebas automáticas.
// Uso: node pruebas/medir_gemini.mjs   (la clave se lee de backend/.env y nunca se muestra)
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const requerir = createRequire(path.join(raiz, "backend", "server.js"));
requerir("dotenv").config({ path: path.join(raiz, "backend", ".env"), quiet: true });
const { GROQ_API_KEY, GROQ_MODEL, GEMINI_API_KEY, GEMINI_MODEL } = process.env;
if (!GROQ_API_KEY && !GEMINI_API_KEY) {
  console.error("Falta GROQ_API_KEY en backend/.env. No se midió nada.");
  process.exit(1);
}
const express = requerir("express");
const { registrarRutaVision } = await import("../backend/vision.js");

const CLASES = ["Rasguño", "Corte", "Herida profunda", "Mordedura", "Quemadura", "Posible infección"];
// Las mismas 16 fotos del modelo local: "fracture" tampoco se usó con él.
const ETIQUETAS = { open_wound: "Herida profunda", bite_wound: "Mordedura", burn: "Quemadura", skin_infection: "Posible infección" };
// Aciertos del modelo local reentrenado (docs/decision_ia.md).
const LOCAL = { "Herida profunda": 1, Mordedura: 0, Quemadura: 2, "Posible infección": 3 };
const CONTROLES = { perro_sano: "Sin herida visible", no_mascota: "Imagen No Válida" };
const PAUSA_MS = Number(process.env.PAUSA_MS ?? 25000); // unos 3000 tokens por foto y 8000 por minuto en el plan gratuito de Groq

const fotosDe = (carpeta) => {
  const ruta = path.join(raiz, "dataset", carpeta);
  return fs.existsSync(ruta) ? fs.readdirSync(ruta).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).map((f) => path.join(ruta, f)) : [];
};
const casos = [
  ...["valid", "test"].flatMap((parte) => Object.entries(ETIQUETAS).flatMap(([c, real]) =>
    fotosDe(`${parte}/${c}`).map((foto) => ({ grupo: "herida", real, foto })))),
  ...Object.entries(CONTROLES).flatMap(([c, real]) => fotosDe(`control/${c}`).map((foto) => ({ grupo: c, real, foto })))
];

const app = express();
registrarRutaVision(app, { limitar: (_q, _s, sigue) => sigue(), clases: CLASES });
const servidor = http.createServer(app);
await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${servidor.address().port}/api/analizar-imagen`;

for (const [i, caso] of casos.entries()) {
  if (i) await new Promise((r) => setTimeout(r, PAUSA_MS));
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: fs.readFileSync(caso.foto) });
  const datos = await r.json();
  if (!r.ok) {
    console.error(`\nDETENIDO en la foto ${i + 1} de ${casos.length}: ${r.status} ${datos.error}\nMedición incompleta: no se calculan aciertos.`);
    process.exit(2);
  }
  Object.assign(caso, datos, { acierto: datos.condicion === caso.real });
  console.error(`${i + 1}/${casos.length}`);
}
servidor.close();

const cuenta = (lista, f) => lista.filter(f).length;
const heridas = casos.filter((c) => c.grupo === "herida");
console.log(`Modelo: ${GROQ_API_KEY ? GROQ_MODEL || "qwen/qwen3.8-27b" : GEMINI_MODEL || "gemini-3.8-flash"} · ${new Date().toISOString()}\n`);
console.log("| Foto | Real | IA | % | Urgencia | Acierto |\n|---|---|---|---|---|---|");
for (const c of casos) {
  console.log(`| ${path.relative(path.join(raiz, "dataset"), c.foto).replaceAll("\\", "/").slice(0, 40)} | ${c.real} | ${c.condicion} | ${c.porcentaje} | ${c.urgencia_determinada ? c.urgencia : "no determinada"} | ${c.acierto ? "sí" : "no"} |`);
}
console.log("\n| Clase | IA | IA con 60 % o más | Modelo local |\n|---|---|---|---|");
for (const clase of [...Object.values(ETIQUETAS), null]) {
  const g = heridas.filter((c) => !clase || c.real === clase);
  const local = clase ? LOCAL[clase] : Object.values(LOCAL).reduce((a, b) => a + b, 0);
  console.log(`| ${clase || "**Total**"} | ${cuenta(g, (c) => c.acierto)}/${g.length} | ${cuenta(g, (c) => c.acierto && c.porcentaje >= 60)}/${g.length} | ${local}/${g.length} |`);
}
console.log("\n| Control | Fotos | Respuesta esperada | Lesión inventada |\n|---|---|---|---|");
for (const [grupo, real] of Object.entries(CONTROLES)) {
  const g = casos.filter((c) => c.grupo === grupo);
  console.log(`| ${grupo} (${real}) | ${g.length || "0: SIN MEDIR"} | ${cuenta(g, (c) => c.acierto)} | ${cuenta(g, (c) => CLASES.includes(c.condicion))} |`);
}
