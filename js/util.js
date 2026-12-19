// Utilidades de DOM y de texto, sin estado.
import { icono } from "./iconos.js";

export const $ = id => document.getElementById(id);

/** Pone un mensaje con el diseño único (.msg). tipo: "cargando" | "ok" | "error" | "info" (por defecto) | "aviso"; sin texto lo vacía. */
export function mensaje(el, texto = "", tipo = "info") {
  el.textContent = texto;
  el.className = texto ? "msg " + tipo : "";
}
/** Mensaje de la barra de estado de la pantalla. */
export const estado = (texto = "", tipo = "info") => mensaje($("estado"), texto, tipo);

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
  b.append(crear("span", texto, "txt"));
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
export function filaLista(nombre, { icono: ic = "carpeta", cuenta = "", oculta = false, detalle = "" } = {}) {
  const b = crear("button", "", "marcha" + (oculta ? " oculta" : ""));
  const texto = crear("span", "", "nombre");
  texto.append(crear("span", nombre));
  if (detalle) texto.append(crear("small", detalle, "sub"));
  b.append(icono(ic), texto);
  if (cuenta) b.append(crear("span", cuenta, "cuenta"));
  b.append(icono("derecha", "chevron"));
  return b;
}

/** Marcador de carga: barras grises con brillo mientras llegan los datos (más agradable que un "Cargando…"). */
export function esqueleto(n = 4) {
  const d = crear("div", "", "esqueleto");
  d.setAttribute("aria-hidden", "true");
  for (let i = 0; i < n; i++) d.append(crear("div", "", "esq"));
  return d;
}

export function botonAtras(texto) {
  const b = boton((texto || "Atrás").replace(/^‹\s*/, ""), "volver", "izquierda");
  b.onclick = () => history.back();
  return b;
}
