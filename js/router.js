// Navegación: el estado de cada pantalla vive en history.state, así que "atrás" del móvil funciona.
// Las pantallas se registran desde main.js (así este módulo no depende de ninguna vista).
import { $ } from "./util.js";
import { S } from "./estado.js";

const vistas = {};
export function registrarVistas(mapa) { Object.assign(vistas, mapa); }

export function ir(ruta) { history.pushState(ruta, ""); pintar(ruta); }

export function pintar(ruta) {
  const mio = ++S.turno;
  const c = $("contenido");
  c.replaceChildren();
  $("estado").textContent = "";
  if (ruta.panel && S.admin) return (vistas[ruta.panel] || vistas.usuarios)(c, mio, ruta);
  return vistas.catalogo(c, mio, ruta);
}

export function iniciarRouter() {
  window.onpopstate = e => { if (S.sesion) pintar(e.state || {}); };
}
