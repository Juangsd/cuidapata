// Tareas de administración que a propósito no se exponen por HTTP. Uso:
//   node administrar.mjs rol <correo> <dueno|veterinario|admin>
//   node administrar.mjs vincular <mascota_id> <correo_del_veterinario>
//   node administrar.mjs desvincular <mascota_id> <correo_del_veterinario>
import { config } from "dotenv";
import { abrirBD, rutaBD } from "./db.js";

config();
const bd = abrirBD(rutaBD());
const [accion, a, b] = process.argv.slice(2);

function terminar(mensaje, codigo = 0) {
  console.log(mensaje);
  process.exit(codigo);
}

const usuario = (email) =>
  bd.prepare("SELECT id, rol FROM usuarios WHERE email = ?").get(String(email).trim().toLowerCase())
  || terminar("No existe un usuario con ese correo.", 1);

if (accion === "rol" && ["dueno", "veterinario", "admin"].includes(b)) {
  bd.prepare("UPDATE usuarios SET rol = ? WHERE id = ?").run(b, usuario(a).id);
  terminar(`Rol actualizado a ${b}.`);
}
if ((accion === "vincular" || accion === "desvincular") && a && b) {
  const vet = usuario(b);
  if (vet.rol !== "veterinario") terminar("Ese usuario no tiene el rol veterinario.", 1);
  if (!bd.prepare("SELECT 1 FROM mascotas WHERE id = ?").get(Number(a) || 0)) terminar("No existe esa mascota.", 1);
  bd.prepare(accion === "vincular"
    ? "INSERT OR IGNORE INTO mascota_veterinario VALUES (?, ?)"
    : "DELETE FROM mascota_veterinario WHERE mascota_id = ? AND veterinario_id = ?").run(Number(a), vet.id);
  terminar("Listo.");
}
terminar("Uso: node administrar.mjs rol <correo> <dueno|veterinario|admin> | vincular|desvincular <mascota_id> <correo>", 1);
