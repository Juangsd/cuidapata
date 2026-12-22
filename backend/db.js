import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

/** Ruta de la base: RUTA_BD, el volumen /data en producción, o backend/datos en local. */
export const rutaBD = () => process.env.RUTA_BD
  || (process.env.NODE_ENV === "production" ? "/data/cuidapata.db" : path.join(import.meta.dirname, "datos", "cuidapata.db"));

/** Abre la base de datos y crea lo que falte. Se puede ejecutar en cada arranque. */
export function abrirBD(ruta) {
  if (ruta !== ":memory:") fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const bd = new Database(ruta);
  bd.pragma("journal_mode = WAL");
  bd.pragma("foreign_keys = ON");
  bd.exec(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY,
      nombre TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      rol TEXT NOT NULL DEFAULT 'dueno' CHECK (rol IN ('dueno','veterinario','admin')),
      fecha_registro TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE IF NOT EXISTS sesiones (
      token_hash TEXT PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      expira INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mascotas (
      id INTEGER PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      nombre TEXT NOT NULL,
      especie TEXT NOT NULL,
      raza TEXT,
      edad_meses INTEGER,
      peso_kg REAL,
      foto TEXT,
      creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE IF NOT EXISTS mascota_veterinario (
      mascota_id INTEGER NOT NULL REFERENCES mascotas(id) ON DELETE CASCADE,
      veterinario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      PRIMARY KEY (mascota_id, veterinario_id)
    );
    CREATE TABLE IF NOT EXISTS consultas (
      id INTEGER PRIMARY KEY,
      mascota_id INTEGER NOT NULL REFERENCES mascotas(id) ON DELETE CASCADE,
      usuario_id INTEGER REFERENCES usuarios(id), -- NULL: quien la creó eliminó su cuenta
      fecha TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      tipo TEXT NOT NULL CHECK (tipo IN ('imagen','chat')),
      condicion TEXT,
      porcentaje INTEGER,
      urgencia TEXT,
      recomendacion TEXT,
      origen TEXT NOT NULL DEFAULT 'ia' CHECK (origen IN ('ia','veterinario')),
      validado_por INTEGER REFERENCES usuarios(id),
      fecha_validacion TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_mascotas_usuario ON mascotas(usuario_id);
    CREATE INDEX IF NOT EXISTS idx_consultas_mascota ON consultas(mascota_id);
  `);
  // Bases creadas en la fase 1.
  if (!bd.pragma("table_info(consultas)").some((c) => c.name === "fecha_validacion")) {
    bd.exec("ALTER TABLE consultas ADD COLUMN fecha_validacion TEXT");
  }
  // Bases anteriores a la anonimización de autores.
  if (bd.pragma("table_info(consultas)").find((c) => c.name === "usuario_id").notnull) {
    bd.exec("ALTER TABLE consultas ALTER COLUMN usuario_id DROP NOT NULL");
  }
  return bd;
}
