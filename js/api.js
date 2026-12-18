// Comunicación con el servidor (Apps Script). API_URL viene de config.js.
import { S } from "./estado.js";

// sesion.js rellena este gancho (evita una dependencia circular entre módulos)
export const ganchos = { alCaducar() {} };

export async function llamar(cuerpo) {
  // Sin cabeceras: así el navegador no hace preflight CORS, que Apps Script no admite
  const r = await fetch(API_URL, { method: "POST", body: JSON.stringify(cuerpo) });
  const json = await r.json();
  if (json.caducada) ganchos.alCaducar();
  if (json.error) { const e = new Error(json.error); e.servidor = true; e.datos = json; throw e; }
  return json;
}

export const pedir = datos => llamar({ sesion: S.sesion, ...datos });
