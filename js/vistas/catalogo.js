// Vista de los músicos: estilos, marchas y partituras. Todo sale del catálogo ya cargado (sin esperas).
import { $, estado, crear, boton, campo, filaLista, normalizar, slug, botonAtras  } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";
import { ir } from "../router.js";
import { icono } from "../iconos.js";
import { abrirVisor, esAppInstalada } from "../visor.js";

export function pintarCatalogo(c, mio, ruta) {
  const estilo = ruta.categoria && S.catalogo.find(e => e.n === ruta.categoria);
  if (!estilo) return pintarCategorias(c);

  c.append(botonAtras(ruta.marcha ? ruta.categoria : "Categorías"), crear("h1", ruta.marcha || ruta.categoria));

  if (!ruta.marcha) {
    if (estilo.m.length) pintarMarchas(c, ruta, estilo.m.map(m => m.n));
    else estado("Aún no hay partituras aquí.");
    return;
  }
  const marcha = estilo.m.find(m => m.n === ruta.marcha);
  if (!marcha || !marcha.a.length) { estado("Aún no hay partituras aquí."); return; }
  marcha.a.forEach(a => c.append(tarjetaPartitura(a, ruta.marcha)));
}

// ---------- Inicio: búsqueda global y estilos ----------
function pintarCategorias(c) {
  c.append(crear("h1", "Inicio"));
  const rejilla = tarjetasEstilos();
  const resultados = crear("div");
  resultados.hidden = true;
  if (S.catalogo.length) c.append(buscadorGlobal(rejilla, resultados));
  c.append(enlaceAsistencia());
  if (S.admin) {
    const usuarios = boton("Administrar usuarios", "accion gris", "usuarios");
    usuarios.onclick = () => ir({ panel: "usuarios" });
    const ficheros = boton("Administrar ficheros", "accion gris", "carpeta");
    ficheros.onclick = () => ir({ panel: "ficheros" });
    c.append(usuarios, ficheros);
  }
  if (!S.catalogo.length) estado("Aún no hay partituras para tu instrumento.");
  c.append(resultados, rejilla);
}

// Enlace al módulo de asistencia a actos (otra web; comparte la sesión). Ruta relativa para que también sirva en local.
const URL_ASISTENCIA = "../asistencia/";
function enlaceAsistencia() {
  const a = crear("a", "", "accion gris");
  a.href = URL_ASISTENCIA;
  a.append(icono("calendario"), crear("span", "Asistencia a actos", "txt"));
  return a;
}

function tarjetasEstilos() {
  const rejilla = crear("div", "", "rejilla");
  S.catalogo.forEach(e => {
    const nombre = e.n;
    const b = crear("button", "", "tarjeta");
    const foto = crear("span", "", "foto");
    const img = crear("img");
    img.alt = "";
    img.loading = "lazy";
    // Foto ligera en WebP; si no existe, la .jpg original; si tampoco, queda el fondo azul
    img.onerror = () => { img.onerror = () => img.remove(); img.src = "img/" + slug(nombre) + ".jpg"; };
    img.src = "img/" + slug(nombre) + ".webp";
    foto.append(img);
    b.append(foto, crear("span", nombre, "titulo"));
    b.onclick = () => ir({ categoria: nombre });
    rejilla.append(b);
  });
  return rejilla;
}

// Índice de todas las marchas (se rehace solo si cambia el catálogo)
let indice = { ref: null, datos: [] };
function indiceMarchas() {
  if (indice.ref !== S.catalogo) {
    indice = { ref: S.catalogo, datos: S.catalogo.flatMap(e => e.m.map(m => ({ estilo: e.n, marcha: m.n, clave: normalizar(m.n) }))) };
  }
  return indice.datos;
}

const MAX_RESULTADOS = 60;

/** Buscador sobre TODAS las marchas de todos los estilos: sale del catálogo en memoria, así que es instantáneo. */
function buscadorGlobal(rejilla, resultados) {
  const buscar = campo("Buscar una marcha en todos los estilos", "Buscar una marcha en todos los estilos");
  buscar.type = "search";
  buscar.oninput = () => {
    const q = normalizar(buscar.value.trim());
    const activo = q.length >= 2;
    rejilla.hidden = activo;
    resultados.hidden = !activo;
    if (!activo) return;
    const hallados = indiceMarchas().filter(x => x.clave.includes(q));
    const filas = hallados.slice(0, MAX_RESULTADOS).map(x => {
      const b = filaLista(x.marcha, { detalle: x.estilo });
      b.onclick = () => ir({ categoria: x.estilo, marcha: x.marcha });
      return b;
    });
    const resumen = hallados.length
      ? hallados.length + (hallados.length === 1 ? " marcha" : " marchas") + (hallados.length > MAX_RESULTADOS ? " (se muestran " + MAX_RESULTADOS + ")" : "")
      : "No hay marchas que coincidan.";
    resultados.replaceChildren(crear("p", resumen, "nota"), ...filas);
  };
  return buscar;
}

// ---------- Marchas de un estilo ----------
function pintarMarchas(c, ruta, marchas) {
  const buscar = campo("Buscar marcha");
  const lista = crear("div");
  const filtrar = () => {
    const q = normalizar(buscar.value);
    lista.replaceChildren(...marchas
      .filter(m => normalizar(m).includes(q))
      .map(m => {
        const b = filaLista(m);
        b.onclick = () => ir({ categoria: ruta.categoria, marcha: m });
        return b;
      }));
  };
  buscar.oninput = filtrar;
  c.append(buscar, lista);
  filtrar();
}

// ---------- Ver y descargar PDF (el servidor comprueba que sea de tu instrumento) ----------
export const pdfs = new Map();

async function pdfUrl(id) {
  if (pdfs.has(id)) return pdfs.get(id);
  const json = await pedir({ archivo: id });
  const bytes = Uint8Array.from(atob(json.base64), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  pdfs.set(id, url);
  return url;
}

function guardar(url, archivo, marcha) {
  const a = document.createElement("a");
  a.href = url;
  a.download = (marcha ? marcha + " - " : "") + (archivo.i ? archivo.i + " - " : "") + archivo.n;
  document.body.append(a);
  a.click();
  a.remove();
}

async function abrir(archivo, descargar, btn, marcha) {
  // Con la web instalada como aplicación no hay visor de PDF del navegador: se usa el visor propio
  const enApp = !descargar && esAppInstalada();
  // La pestaña se abre al instante (antes de esperar al servidor) para que el móvil no la bloquee
  const ventana = descargar || enApp ? null : window.open("", "_blank");
  const txt = btn.querySelector(".txt");
  const antes = txt.textContent;
  txt.textContent = "Cargando…";
  btn.disabled = true;
  try {
    const url = await pdfUrl(archivo.id);
    if (descargar) guardar(url, archivo, marcha);
    else if (enApp) abrirVisor(url, (archivo.i ? archivo.i + " · " : "") + archivo.n, () => guardar(url, archivo, marcha));
    else if (ventana) ventana.location.href = url;
    else window.open(url, "_blank");
  } catch (e) {
    if (ventana) ventana.close();
    estado(e.message, "error");
  } finally {
    txt.textContent = antes;
    btn.disabled = false;
  }
}

/** Tarjeta de una partitura: instrumento, nombre del archivo y dos botones grandes (Abrir / Descargar). */
function tarjetaPartitura(archivo, marcha) {
  const d = crear("div", "", "partitura");
  const info = crear("div", "", "info");
  info.append(crear("strong", archivo.i || "Partitura"), crear("div", archivo.n, "nota"));
  const botones = crear("div", "", "botones-p");
  const ver = boton("Abrir", "accion gris", "archivo");
  ver.onclick = () => abrir(archivo, false, ver, marcha);
  const bajar = boton("Descargar", "accion", "descargar");
  bajar.onclick = () => abrir(archivo, true, bajar, marcha);
  botones.append(ver, bajar);
  d.append(info, botones);
  return d;
}
