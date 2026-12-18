// Utilidades de DOM y de texto, sin estado.
import { icono } from "./iconos.js";

export const $ = id => document.getElementById(id);

export function crear(tag, texto, clase) {
  const e = document.createElement(tag);
  if (texto) e.textContent = texto;
  if (clase) e.className = clase;
  return e;
}

/** Botón con icono delante: boton("Subir", "accion", "subir"). */
export function boton(texto, clase, nombreIcono) {
  const b = crear("button", "", clase);
  if (nombreIcono) b.append(icono(nombreIcono));
  b.append(document.createTextNode(texto));
  return b;
}

/** Campo con placeholder y etiqueta accesible (el placeholder solo no lo lee un lector de pantalla). */
export function campo(placeholder, etiqueta) {
  const i = crear("input");
  i.placeholder = placeholder;
  i.setAttribute("aria-label", etiqueta || placeholder);
  return i;
}

export const normalizar = t => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// "Semana Santa" -> "semana-santa" (nombre de la foto en img/)
export const slug = t => normalizar(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Fila de lista (marcha) con icono, nombre y flecha. */
export function filaLista(nombre, { icono: ic = "carpeta", cuenta = "", oculta = false } = {}) {
  const b = crear("button", "", "marcha" + (oculta ? " oculta" : ""));
  b.append(icono(ic), crear("span", nombre, "nombre"));
  if (cuenta) b.append(crear("span", cuenta, "cuenta"));
  b.append(icono("derecha", "chevron"));
  return b;
}

export function botonAtras(texto) {
  const b = boton((texto || "Atrás").replace(/^‹\s*/, ""), "volver", "izquierda");
  b.onclick = () => history.back();
  return b;
}
