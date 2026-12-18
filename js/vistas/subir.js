// Panel de administración: subir partituras (varios PDF a la vez). Solo admins.
import { $, crear, boton, campo, normalizar, botonAtras } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";
import { refrescar } from "../sesion.js";
import { cargarFich } from "./ficheros.js";

const MAX_BYTES = 20 * 1024 * 1024;

// Adivina el instrumento por el nombre del archivo (el usuario puede corregirlo)
const ALIAS = { trp: "trompeta", tpt: "trompeta", trb: "trombon", cl: "clarinete", clar: "clarinete", fl: "flauta", flt: "flauta",
  bomb: "bombardino", bmb: "bombardino", perc: "percusion", caja: "percusion", bombo: "percusion", platos: "percusion", timbales: "percusion",
  tba: "tuba", cor: "corneta", sax: "saxofon", saxo: "saxofon", fag: "fagot", fgl: "fliscorno", vl: "violin", vc: "violonchello", violonchelo: "violonchello",
  flautin: "flauta", requinto: "clarinete" };

export function adivinar(nombre, instrumentos) {
  const t = normalizar(nombre.replace(/\.pdf$/i, "")).replace(/[^a-z0-9]+/g, " ").trim();
  const palabras = t.split(" ");
  let mejor = "", puntos = 0;
  instrumentos.forEach(i => {
    const n = normalizar(i);
    let p = 0;
    if (palabras.includes(n) || palabras.includes(n + "s") || (n.includes(" ") && t.includes(n))) p = n.length + 10;
    else if (palabras.some(w => ALIAS[w] && n.startsWith(ALIAS[w]))) p = 1;
    if (p > puntos) { puntos = p; mejor = i; }
  });
  return mejor;
}

const leerBase64 = f => new Promise((ok, mal) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1]);
  r.onerror = () => mal(new Error("No se pudo leer " + f.name));
  r.readAsDataURL(f);
});

export async function pintarSubir(c, mio, ruta) {
  c.append(botonAtras(), crear("h1", "Subir partituras"));
  if (!S.fich && !(await cargarFich(mio))) return;

  const selE = crear("select");
  selE.setAttribute("aria-label", "Estilo");
  S.fich.estilos.forEach(e => { const o = crear("option", e.nombre); o.value = e.nombre; selE.append(o); });
  selE.value = S.fich.estilos.some(e => e.nombre === ruta.estilo) ? ruta.estilo : (S.estiloSel || selE.value);

  const marchaIn = campo("Nombre de la marcha (elige una existente o escribe una nueva)", "Nombre de la marcha");
  marchaIn.value = ruta.marcha || "";
  marchaIn.setAttribute("list", "lista-marchas");
  const dl = crear("datalist");
  dl.id = "lista-marchas";
  const llenar = () => {
    const est = S.fich.estilos.find(e => e.nombre === selE.value);
    dl.replaceChildren(...(est ? est.marchas : []).map(m => { const o = document.createElement("option"); o.value = m.nombre; return o; }));
  };
  selE.onchange = llenar;
  llenar();

  const arch = crear("input");
  arch.type = "file";
  arch.accept = "application/pdf,.pdf";
  arch.multiple = true;
  arch.setAttribute("aria-label", "Archivos PDF");
  const tabla = crear("div");
  const filas = [];
  arch.onchange = () => {
    tabla.replaceChildren();
    filas.length = 0;
    [...arch.files].forEach(file => filas.push(filaSubida(tabla, file)));
  };

  const subir = boton("Subir", "accion", "subir");
  subir.onclick = async () => {
    const estilo = selE.value, marcha = marchaIn.value.trim();
    if (!marcha) { $("estado").textContent = "Escribe el nombre de la marcha."; return; }
    if (!filas.length) { $("estado").textContent = "Elige los PDF."; return; }
    if (filas.some(r => !r.hecho && !r.sel.value)) { $("estado").textContent = "Elige el instrumento de cada archivo."; return; }
    subir.disabled = true;
    let ok = 0, fallos = 0;
    for (const r of filas) {
      if (r.hecho) continue;
      if (await subirFila(r, estilo, marcha)) ok++; else fallos++;
    }
    refrescar(false); // el catálogo del propio admin se actualiza en segundo plano
    try { S.fich = await pedir({ accion: "estructura" }); llenar(); } catch (e) { /* se recarga al volver */ }
    subir.disabled = false;
    $("estado").textContent = ok + " subidos" + (fallos ? " y " + fallos + " con error (revisa la lista)" : ".");
  };

  c.append(crear("p", "Estilo", "nota"), selE, marchaIn, dl,
    crear("p", "PDF (puedes elegir varios). Se adivina el instrumento por el nombre; corrígelo si hace falta.", "nota"), arch, tabla, subir);
}

/** Pinta la fila de un archivo elegido, con su selector de instrumento. */
function filaSubida(tabla, file) {
  const d = crear("div", "", "subida");
  const sel = crear("select");
  const vacio = crear("option", "— instrumento —");
  vacio.value = "";
  sel.append(vacio);
  sel.setAttribute("aria-label", "Instrumento de " + file.name);
  S.fich.instrumentos.forEach(i => { const o = crear("option", i); o.value = i; sel.append(o); });
  sel.value = adivinar(file.name, S.fich.instrumentos);
  const estado = crear("div", "", "nota");
  d.append(crear("span", file.name), sel, estado);
  tabla.append(d);
  return { file, sel, estado, hecho: false };
}

/** Sube un archivo. Devuelve true si se subió. Si ya existe, pregunta si se reemplaza. */
async function subirFila(r, estilo, marcha) {
  r.estado.textContent = "Subiendo…";
  try {
    if (r.file.size > MAX_BYTES) throw new Error("Pesa más de 20 MB.");
    const peticion = { accion: "subirArchivo", estilo, marcha, instrumento: r.sel.value, nombre: r.file.name, base64: await leerBase64(r.file) };
    try { await pedir(peticion); }
    catch (e) {
      if (e.datos && e.datos.existe && confirm(e.message + "\n¿Reemplazarlo? El antiguo irá a la papelera.")) await pedir({ ...peticion, reemplazar: true });
      else throw e;
    }
    r.hecho = true;
    r.sel.disabled = true;
    r.estado.textContent = "✓ Subido";
    return true;
  } catch (e) {
    r.estado.textContent = "✗ " + e.message;
    return false;
  }
}
