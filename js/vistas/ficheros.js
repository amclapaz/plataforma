// Panel de administración: ficheros (lista por estilo y ficha de cada marcha). Solo admins.
import { $, crear, boton, campo, filaLista, esqueleto, normalizar, botonAtras } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";
import { ir, pintar } from "../router.js";
import { refrescar } from "../sesion.js";

/** Carga la estructura (estilos, marchas, instrumentos) del servidor. Devuelve false si falla o si ya no se ve la pantalla. */
export async function cargarFich(mio) {
  $("estado").textContent = "Cargando…";
  try { S.fich = await pedir({ accion: "estructura" }); }
  catch (e) { if (mio === S.turno) $("estado").textContent = e.message; return false; }
  if (mio !== S.turno) return false;
  $("estado").textContent = "";
  return true;
}

export async function pintarFicheros(c, mio) {
  c.append(botonAtras(), crear("h1", "Administración de ficheros"));
  const esq = esqueleto(5);
  c.append(esq);
  const cargado = await cargarFich(mio);
  esq.remove();
  if (!cargado) return;
  const estilos = S.fich.estilos;
  if (!estilos.some(e => e.nombre === S.estiloSel)) S.estiloSel = estilos.length ? estilos[0].nombre : "";
  const sel = crear("select");
  estilos.forEach(e => {
    const o = crear("option", e.nombre + " (" + e.marchas.length + ")");
    o.value = e.nombre;
    sel.append(o);
  });
  sel.value = S.estiloSel;
  sel.setAttribute("aria-label", "Estilo");
  const subir = boton("Subir partituras", "accion", "subir");
  subir.onclick = () => ir({ panel: "subir", estilo: sel.value });
  const dividir = boton("Dividir un PDF general", "accion gris", "tijeras");
  dividir.onclick = () => ir({ panel: "dividir", estilo: sel.value });
  const buscar = campo("Buscar marcha");
  const lista = crear("div");
  const pintarLista = () => {
    S.estiloSel = sel.value;
    const est = estilos.find(e => e.nombre === sel.value);
    if (!est) return;
    const q = normalizar(buscar.value);
    lista.replaceChildren(...est.marchas.filter(m => normalizar(m.nombre).includes(q)).map(m => {
      const b = filaLista(m.nombre, { icono: m.visible ? "carpeta" : "ojoOculto", cuenta: m.n ? m.n + " archivos" : "vacía", oculta: !m.visible });
      b.onclick = () => ir({ panel: "marcha", estilo: est.nombre, marcha: m.nombre });
      return b;
    }));
  };
  sel.onchange = pintarLista;
  buscar.oninput = pintarLista;
  c.append(subir, dividir, sel, buscar, lista);
  pintarLista();
}

export async function pintarMarchaAdmin(c, mio, ruta) {
  const { estilo, marcha } = ruta;
  c.append(botonAtras(), crear("h1", marcha), crear("p", estilo, "nota"));
  const esq = esqueleto(4);
  c.append(esq);
  let datos;
  try {
    datos = await pedir({ accion: "archivosMarcha", estilo, marcha });
    if (!S.fich) S.fich = await pedir({ accion: "estructura" });
  } catch (e) {
    esq.remove();
    if (mio === S.turno) $("estado").textContent = e.message;
    return;
  }
  esq.remove();
  if (mio !== S.turno) return;
  $("estado").textContent = "";

  // Hace la acción, actualiza el catálogo en segundo plano y vuelve a pintar (con la ruta nueva si cambia el nombre o el estilo)
  const hacer = async (peticion, rutaNueva, mensaje) => {
    $("estado").textContent = "Guardando…";
    try {
      await pedir(peticion);
      S.fich = null;
      refrescar(false);
      if (rutaNueva === "atras") { history.back(); return; }
      history.replaceState(rutaNueva, "");
      await pintar(rutaNueva);
      if (!$("estado").textContent) $("estado").textContent = mensaje;
    } catch (e) { $("estado").textContent = e.message; }
  };

  if (!datos.visible) c.append(crear("p", "Oculta: los músicos no la ven.", "nota"));
  c.append(barraAcciones(estilo, marcha, datos, ruta, hacer));
  seccionMover(c, estilo, marcha, hacer);

  c.append(crear("h2", datos.archivos.length + " archivos"));
  if (!datos.archivos.length) c.append(crear("p", "Esta marcha no tiene archivos.", "nota"));
  datos.archivos.forEach(a => c.append(filaArchivo(a, ruta, hacer)));
}

function barraAcciones(estilo, marcha, datos, ruta, hacer) {
  const barra = crear("div", "", "barra");
  const nuevos = boton("Añadir partituras", "accion", "subir");
  nuevos.onclick = () => ir({ panel: "subir", estilo, marcha });
  const dividir = boton("Dividir PDF", "accion gris", "tijeras");
  dividir.onclick = () => ir({ panel: "dividir", estilo, marcha });
  const ocultar = boton(datos.visible ? "Ocultar" : "Mostrar", "accion gris", datos.visible ? "ojoOculto" : "carpeta");
  ocultar.onclick = () => hacer({ accion: "ocultarMarcha", estilo, marcha, visible: !datos.visible }, ruta, datos.visible ? "Marcha oculta." : "Marcha visible.");
  const renombrar = crear("button", "Renombrar", "accion gris");
  renombrar.onclick = () => {
    const nuevo = prompt("Nuevo nombre de la marcha:", marcha);
    if (nuevo === null || !nuevo.trim() || nuevo.trim() === marcha) return;
    hacer({ accion: "renombrarMarcha", estilo, marcha, nuevo: nuevo.trim() }, { panel: "marcha", estilo, marcha: nuevo.trim() }, "Renombrada.");
  };
  const borrar = crear("button", "Eliminar marcha", "accion peligro");
  borrar.onclick = () => {
    if (!confirm("¿Eliminar la marcha «" + marcha + "» con sus " + datos.archivos.length + " archivos?\nSe manda a la papelera de Drive (se puede recuperar desde allí).")) return;
    hacer({ accion: "eliminarMarcha", estilo, marcha }, "atras");
  };
  barra.append(nuevos, dividir, ocultar, renombrar, borrar);
  return barra;
}

function seccionMover(c, estilo, marcha, hacer) {
  const otros = S.fich.estilos.filter(e => e.nombre !== estilo);
  if (!otros.length) return;
  const sel = crear("select");
  sel.setAttribute("aria-label", "Estilo de destino");
  otros.forEach(e => { const o = crear("option", e.nombre); o.value = e.nombre; sel.append(o); });
  const mover = crear("button", "Mover a este estilo", "accion gris");
  mover.onclick = () => {
    if (!confirm("¿Mover «" + marcha + "» de " + estilo + " a " + sel.value + "?")) return;
    hacer({ accion: "moverMarcha", estilo, marcha, destino: sel.value }, { panel: "marcha", estilo: sel.value, marcha }, "Movida a " + sel.value + ".");
  };
  c.append(crear("p", "Mover de estilo", "nota"), sel, mover);
}

function filaArchivo(a, ruta, hacer) {
  const d = crear("div", "", "usuario");
  const info = crear("div");
  info.append(crear("strong", a.instrumento), crear("div", a.nombre, "nota"));
  const bo = crear("button", "Eliminar", "peque rojo");
  bo.onclick = () => {
    if (!confirm("¿Eliminar " + a.instrumento + " · " + a.nombre + "?\nSe manda a la papelera de Drive.")) return;
    hacer({ accion: "eliminarArchivo", id: a.id }, ruta, "Archivo eliminado.");
  };
  d.append(info, bo);
  return d;
}
