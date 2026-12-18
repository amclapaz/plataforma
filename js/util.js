// Utilidades de DOM y de texto, sin estado.

export const $ = id => document.getElementById(id);

export function crear(tag, texto, clase) {
  const e = document.createElement(tag);
  if (texto) e.textContent = texto;
  if (clase) e.className = clase;
  return e;
}

export const normalizar = t => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// "Semana Santa" -> "semana-santa" (nombre de la foto en img/)
export const slug = t => normalizar(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function botonAtras(texto) {
  const b = crear("button", texto || "‹ Atrás", "volver");
  b.onclick = () => history.back();
  return b;
}
