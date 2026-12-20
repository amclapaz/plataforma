// Panel de administración: usuarios (solo admins).
import { $, estado, crear, boton, campo, esqueleto, normalizar, botonAtras  } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";

export function pintarUsuarios(c, mio) {
  const zona = crear("div");
  c.append(botonAtras("Inicio"), crear("h1", "Administración de usuarios"), zona);
  zona.append(esqueleto(3)); // se sustituye al llegar la lista
  cargarUsuarios(zona, mio, { accion: "usuarios" });
}

async function cargarUsuarios(zona, mio, datos, aviso) {
  estado("Cargando…", "cargando");
  try {
    S.panel = await pedir(datos);
    if (mio !== S.turno) return;
    estado(aviso || "", "ok");
    listaUsuarios(zona, mio);
  } catch (e) {
    if (mio === S.turno) estado(e.message, "error"); // la pantalla actual se queda como estaba
  }
}

function listaUsuarios(zona, mio) {
  const panel = S.panel;
  zona.replaceChildren();
  const nuevo = boton("Añadir músico", "accion", "usuarios");
  nuevo.onclick = () => formUsuario(zona, mio, null);
  const buscar = campo("Buscar por nombre, correo o instrumento");
  const lista = crear("div");
  const pintarLista = () => {
    const q = normalizar(buscar.value);
    lista.replaceChildren(...panel.usuarios
      .filter(u => normalizar([u.nombre, u.correo, u.instrumentos.join(" ")].join(" ")).includes(q))
      .map(u => tarjetaUsuario(u, zona, mio)));
  };
  buscar.oninput = pintarLista;
  if (panel.claveTemporal) zona.append(avisoClave(panel));
  zona.append(nuevo, buscar, crear("p", panel.usuarios.length + " usuarios", "nota"), lista);
  pintarLista();
}

// La contraseña temporal se muestra una sola vez
function avisoClave(panel) {
  const av = crear("div", "", "msg aviso");
  av.append(crear("strong", "Acceso preparado. Dáselo a la persona (no se vuelve a mostrar):"), document.createElement("br"),
    document.createTextNode("Usuario: "), crear("code", panel.usuarioCreado), document.createElement("br"),
    document.createTextNode("Contraseña temporal: "), crear("code", panel.claveTemporal), document.createElement("br"),
    document.createTextNode("Tendrá que cambiarla al entrar."));
  const cp = crear("button", "Copiar", "peque");
  const texto = "Usuario: " + panel.usuarioCreado + "\nContraseña temporal: " + panel.claveTemporal;
  cp.onclick = () => { if (navigator.clipboard) navigator.clipboard.writeText(texto).then(() => { cp.textContent = "Copiado"; }); };
  av.append(document.createElement("br"), cp);
  delete panel.claveTemporal;
  delete panel.usuarioCreado;
  return av;
}

function tarjetaUsuario(u, zona, mio) {
  const d = crear("div", "", "usuario");
  const info = crear("div");
  const titulo = crear("div");
  titulo.append(crear("strong", u.nombre || u.correo));
  if (u.admin) titulo.append(crear("span", "Admin", "insignia"));
  info.append(titulo, crear("div", u.correo + (u.usuario ? " · usuario: " + u.usuario : ""), "nota"), crear("div", u.instrumentos.join(", ") || "Sin instrumentos", "nota"));
  const botones = crear("div", "", "botones");
  const ed = crear("button", "Editar", "peque");
  ed.onclick = () => formUsuario(zona, mio, u);
  const bo = crear("button", "Eliminar", "peque rojo");
  bo.onclick = () => {
    if (!confirm("¿Eliminar a " + (u.nombre || u.correo) + "? Dejará de ver las partituras.")) return;
    cargarUsuarios(zona, mio, { accion: "borrarUsuario", correo: u.correo }, "Usuario eliminado.");
  };
  botones.append(ed, bo);
  d.append(info, botones);
  return d;
}

function formUsuario(zona, mio, u) {
  zona.replaceChildren();
  zona.append(crear("h2", u ? "Editar usuario" : "Añadir músico"));
  const correoIn = campo("Correo (el que usa para entrar con Google)", "Correo");
  correoIn.type = "email";
  correoIn.value = u ? u.correo : "";
  const nombreIn = campo("Nombre");
  nombreIn.value = u ? u.nombre : "";

  const marcados = new Set(u ? u.instrumentos.map(normalizar) : []);
  const rejilla = crear("div", "", "checks");
  const casillas = S.panel.instrumentos.map(i => {
    const l = crear("label", "", "check");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = i;
    cb.checked = marcados.has(normalizar(i));
    l.append(cb, document.createTextNode(i));
    rejilla.append(l);
    return cb;
  });

  const lAdm = crear("label", "", "check");
  const adm = document.createElement("input");
  adm.type = "checkbox";
  adm.checked = !!(u && u.admin);
  lAdm.append(adm, document.createTextNode("Administrador (ve todas las partituras y gestiona usuarios)"));

  const guardarBtn = crear("button", "Guardar", "accion");
  const cancelar = crear("button", "Cancelar", "accion gris");
  cancelar.onclick = () => listaUsuarios(zona, mio);

  // Acceso con usuario y contraseña (alternativa a Google)
  const acceso = crear("div");
  acceso.append(crear("p", "Acceso con usuario y contraseña (para quien no usa Google)", "nota"));
  const usrIn = campo("Usuario, p. ej. nombre.apellido (vacío = solo Google)", "Nombre de usuario");
  usrIn.autocapitalize = "none";
  if (u && u.usuario) {
    usrIn.value = u.usuario; usrIn.readOnly = true;
    const rest = crear("button", "Restablecer contraseña", "peque");
    rest.type = "button";
    rest.onclick = () => { if (confirm("¿Generar una contraseña temporal nueva para " + u.usuario + "?")) cargarUsuarios(zona, mio, { accion: "restablecerClave", correo: u.correo }); };
    const quitar = crear("button", "Quitar acceso", "peque rojo");
    quitar.type = "button";
    quitar.style.marginLeft = "6px";
    quitar.onclick = () => { if (confirm("¿Quitar el acceso con contraseña? Solo podrá entrar con Google.")) cargarUsuarios(zona, mio, { accion: "quitarAcceso", correo: u.correo }, "Acceso quitado."); };
    acceso.append(usrIn, rest, quitar);
  } else acceso.append(usrIn);

  guardarBtn.onclick = () => cargarUsuarios(zona, mio, {
    accion: "guardarUsuario",
    correo: correoIn.value.trim(),
    correoAnterior: u ? u.correo : "",
    nombre: nombreIn.value.trim(),
    instrumentos: casillas.filter(cb => cb.checked).map(cb => cb.value),
    admin: adm.checked,
    usuario: usrIn.readOnly ? "" : usrIn.value.trim()
  }, "Guardado.");

  if (u) zona.append(crear("p", "Si cambias el correo, la persona deberá entrar con el nuevo. Se conservan sus instrumentos, si es admin y su acceso con contraseña.", "nota"));
  zona.append(correoIn, nombreIn, crear("p", "Instrumentos", "nota"), rejilla, lAdm, acceso, guardarBtn, cancelar);
}
