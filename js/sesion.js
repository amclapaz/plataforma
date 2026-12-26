// Sesión: entrada con Google o con usuario y contraseña, cambio de contraseña, refresco y arranque.
// La sesión la emite nuestro servidor y vive en sessionStorage: sobrevive a recargar la página
// y se borra al cerrar la pestaña o pulsar "Cerrar sesión".
import { $, estado, crear  } from "./util.js";
import { S } from "./estado.js";
import { llamar, pedir, ganchos } from "./api.js";
import { pintar } from "./router.js";
import { pdfs } from "./vistas/catalogo.js";

const GUARDA = "partituras.sesion";
// Asistencia comparte origen y usa esta misma sesión; estas son sus claves en sessionStorage
const ASISTENCIA = ["asistencia.sesion", "asistencia.noCompartir"];
const olvidarAsistencia = () => { try { ASISTENCIA.forEach(k => sessionStorage.removeItem(k)); } catch (e) {} };

// ---------- Almacenamiento ----------
function guardar() {
  const completo = { sesion: S.sesion, correo: S.correo, admin: S.admin, catalogo: S.catalogo, conClave: S.conClave };
  try { sessionStorage.setItem(GUARDA, JSON.stringify(completo)); }
  catch (e) { try { sessionStorage.setItem(GUARDA, JSON.stringify({ sesion: S.sesion, correo: S.correo, admin: S.admin })); } catch (e2) {} }
}

function recuperar() {
  try { const d = JSON.parse(sessionStorage.getItem(GUARDA) || "null"); if (d && d.sesion) return d; } catch (e) {}
  return null;
}

function cerrarLocal() {
  Object.assign(S, { sesion: "", correo: "", admin: false, catalogo: [], panel: null, conClave: false, fich: null });
  try { sessionStorage.removeItem(GUARDA); } catch (e) {}
  pdfs.forEach(u => URL.revokeObjectURL(u));
  pdfs.clear();
  $("salir").hidden = true;
  $("cambiar").hidden = true;
  $("contenido").replaceChildren();
  history.replaceState({}, "");
}

function salir() {
  if (window.google && google.accounts) google.accounts.id.disableAutoSelect(); // que no vuelva a entrar solo
  cerrarLocal();
  olvidarAsistencia(); // «Salir» cierra también asistencia
  mostrarLogin(true);
}

// ---------- Entrada ----------
function iniciarSesion(json) {
  S.sesion = json.sesion || S.sesion;
  S.correo = json.correo;
  S.admin = !!json.admin;
  S.catalogo = json.catalogo;
  S.conClave = !!json.clave;
  guardar();
  olvidarAsistencia(); // que asistencia tome esta sesión, no una anterior
  $("login").hidden = true;
  $("salir").hidden = false;
  $("cambiar").hidden = !S.conClave;
  estado();
  history.replaceState({}, "");
  pintar({});
}

// Respuesta de entrada: o catálogo, o "debes cambiar la contraseña"
function entrada(json) {
  if (json.cambiar) {
    S.sesion = json.sesion; S.correo = json.correo;
    $("login").hidden = true;
    $("salir").hidden = false;
    pantallaCambio(true);
  } else iniciarSesion(json);
}

async function alEntrarConGoogle(respuesta) {
  estado("Entrando…", "cargando");
  try { entrada(await llamar({ token: respuesta.credential })); }
  catch (e) { estado(e.message, "error"); }
}

async function alEntrarConClave(ev) {
  ev.preventDefault();
  const usuario = $("usr").value.trim(), clave = $("pwd").value;
  if (!usuario || !clave) { estado("Escribe usuario y contraseña.", "error"); return; }
  estado("Entrando…", "cargando");
  try {
    const json = await llamar({ usuario, clave });
    $("pwd").value = "";
    entrada(json);
  } catch (e) {
    $("pwd").value = "";
    estado(e.message, "error");
  }
}

// ---------- Cambio de contraseña (obligatorio en el primer acceso o voluntario desde la cabecera) ----------
function pantallaCambio(obligatorio) {
  S.turno++;
  const c = $("contenido");
  c.replaceChildren();
  estado();
  c.append(crear("h1", obligatorio ? "Elige tu contraseña" : "Cambiar contraseña"));
  if (obligatorio) c.append(crear("p", "Es tu primer acceso (o te han restablecido la contraseña). Escribe la temporal y elige una nueva de al menos 8 caracteres."));
  const f = crear("form", "", "formclave");
  const campo = (ph, auto) => { const i = crear("input"); i.type = "password"; i.placeholder = ph; i.setAttribute("aria-label", ph); i.autocomplete = auto; f.append(i); return i; };
  const actual = campo(obligatorio ? "Contraseña temporal" : "Contraseña actual", "current-password");
  const nueva = campo("Nueva contraseña", "new-password");
  const repite = campo("Repite la nueva contraseña", "new-password");
  const ok = crear("button", "Guardar", "accion"); ok.type = "submit";
  f.append(ok);
  if (!obligatorio) { const no = crear("button", "Cancelar", "accion gris"); no.type = "button"; no.onclick = () => pintar(history.state || {}); f.append(no); }
  f.onsubmit = async ev => {
    ev.preventDefault();
    if (nueva.value !== repite.value) { estado("Las contraseñas nuevas no coinciden.", "error"); return; }
    estado("Guardando…", "cargando");
    try {
      const r = await pedir({ accion: "cambiarClave", actual: actual.value, nueva: nueva.value });
      S.sesion = r.sesion;
      iniciarSesion(await pedir({}));
      estado("Contraseña cambiada.", "ok");
    } catch (e) { estado(e.message, "error"); }
  };
  c.append(f);
}

// ---------- Refresco del catálogo en segundo plano (la pantalla que ya se ve no se toca) ----------
export async function refrescar(pintarAlTerminar) {
  try {
    const json = await pedir({});
    if (json.cambiar) { pantallaCambio(true); return; }
    S.admin = !!json.admin;
    S.correo = json.correo;
    S.catalogo = json.catalogo;
    S.conClave = !!json.clave;
    $("cambiar").hidden = !S.conClave;
    guardar();
    if (pintarAlTerminar) { estado(); pintar(history.state || {}); }
  } catch (e) {
    if (e.servidor) { cerrarLocal(); mostrarLogin(); }
    if (pintarAlTerminar || e.servidor) estado(e.message, "error");
  }
}

// ---------- Inicio de sesión con Google ----------
let gsiListo = false, loginPreparado = false;

function prepararLogin(sinAuto) {
  if (!gsiListo) return;
  if (!loginPreparado) {
    loginPreparado = true;
    google.accounts.id.initialize({ client_id: CLIENT_ID, callback: alEntrarConGoogle, auto_select: true });
    google.accounts.id.renderButton($("gbtn"), { size: "large", text: "signin_with", width: Math.min(320, Math.max(200, $("gbtn").clientWidth || 280)) });
  }
  if (!sinAuto) google.accounts.id.prompt();
}

function mostrarLogin(sinAuto) {
  $("login").hidden = false;
  estado("Entra con Google o con tu usuario y contraseña.");
  prepararLogin(sinAuto);
}

/** Se llama cuando termina de cargar la librería de Google. */
export function googleListo() {
  gsiListo = true;
  if (!S.sesion) prepararLogin(false);
}

// ---------- Arranque ----------
export function iniciarSesionModulo() {
  ganchos.alCaducar = () => { cerrarLocal(); mostrarLogin(); };
  $("salir").onclick = salir;
  $("cambiar").onclick = () => pantallaCambio(false);
  $("formclave").onsubmit = alEntrarConClave;
  // Al volver con «atrás» el navegador puede restaurar la página tal cual estaba: si la sesión ha cambiado, se recarga
  window.addEventListener("pageshow", e => {
    if (e.persisted && ((recuperar() || {}).sesion || "") !== S.sesion) location.reload();
  });

  const previo = recuperar();
  if (!previo) return; // sin sesión: googleListo() mostrará el botón de Google cuando cargue su librería
  S.sesion = previo.sesion;
  S.correo = previo.correo;
  S.admin = !!previo.admin;
  S.catalogo = previo.catalogo || [];
  S.conClave = !!previo.conClave;
  $("login").hidden = true;
  $("salir").hidden = false;
  $("cambiar").hidden = !S.conClave;
  if (S.catalogo.length) {
    pintar(history.state || {}); // se ve al instante
    refrescar(false);            // y se actualiza en segundo plano
  } else {
    estado("Cargando…", "cargando");
    refrescar(true);
  }
}
