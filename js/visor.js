// Visor de PDF dentro de la propia web. Se usa cuando la web está instalada como aplicación:
// ahí el móvil no tiene visor de PDF ni deja abrir el archivo temporal en otra ventana.
// pdf.js (js/vendor) se carga solo al abrir una partitura, no al arrancar la web.
import { crear, boton } from "./util.js";

let pdfjs = null;
async function cargarPdfjs() {
  if (pdfjs) return pdfjs;
  pdfjs = await import("./vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
  return pdfjs;
}

/** ¿Está la web abierta como aplicación instalada? */
export function esAppInstalada() {
  return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
}

/**
 * Abre el visor a pantalla completa. `url` es la dirección temporal (blob:) del PDF.
 * `descargar` es una función que guarda el archivo (botón de la cabecera).
 */
export async function abrirVisor(url, titulo, descargar) {
  if (document.documentElement.dataset.visor) return;
  document.documentElement.dataset.visor = "1";
  history.pushState({ visor: true }, ""); // el «atrás» del móvil cierra el visor y no la web

  const capa = crear("div", "", "visor");
  capa.setAttribute("role", "dialog");
  capa.setAttribute("aria-label", "Partitura: " + titulo);
  const cab = crear("div", "", "visor-cab");
  const cerrar = boton("Cerrar", "volver", "izquierda");
  const tit = crear("div", titulo, "visor-titulo");
  const bajar = boton("Descargar", "peque", "descargar");
  const menos = crear("button", "−", "peque");
  menos.setAttribute("aria-label", "Alejar");
  const mas = crear("button", "+", "peque");
  mas.setAttribute("aria-label", "Acercar");
  cab.append(cerrar, tit, menos, mas, bajar);
  const cuerpo = crear("div", "", "visor-cuerpo");
  const msg = crear("p", "Cargando la partitura…", "nota");
  cuerpo.append(msg);
  capa.append(cab, cuerpo);
  document.body.append(capa);
  document.body.classList.add("con-visor");

  let cerrado = false, doc = null, zoom = 1;
  const cerrarVisor = () => {
    if (cerrado) return;
    cerrado = true;
    removeEventListener("popstate", alAtras);
    delete document.documentElement.dataset.visor;
    document.body.classList.remove("con-visor");
    capa.remove();
    if (doc) doc.destroy().catch(() => {});
  };
  const alAtras = () => cerrarVisor();
  addEventListener("popstate", alAtras);
  cerrar.onclick = () => history.back();
  bajar.onclick = () => descargar && descargar();

  try {
    const lib = await cargarPdfjs();
    const datos = await (await fetch(url)).arrayBuffer();
    if (cerrado) return;
    doc = await lib.getDocument({ data: new Uint8Array(datos) }).promise;
    if (cerrado) { doc.destroy().catch(() => {}); return; }
    msg.remove();

    const hojas = [];
    const pintada = new WeakSet();
    const ancho = () => Math.max(260, cuerpo.clientWidth - 16) * zoom;

    const dibujar = async hoja => {
      if (pintada.has(hoja.caja) || cerrado) return;
      pintada.add(hoja.caja);
      const pag = await doc.getPage(hoja.n);
      const base = pag.getViewport({ scale: 1 });
      const escala = ancho() / base.width;
      const vp = pag.getViewport({ scale: escala * Math.min(window.devicePixelRatio || 1, 2) });
      const lienzo = hoja.caja.querySelector("canvas");
      lienzo.width = Math.floor(vp.width);
      lienzo.height = Math.floor(vp.height);
      lienzo.style.width = Math.floor(vp.width / Math.min(window.devicePixelRatio || 1, 2)) + "px";
      lienzo.style.height = Math.floor(vp.height / Math.min(window.devicePixelRatio || 1, 2)) + "px";
      await pag.render({ canvasContext: lienzo.getContext("2d"), viewport: vp }).promise;
      hoja.caja.classList.add("lista");
    };
    const obs = "IntersectionObserver" in window
      ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) dibujar(e.target.__hoja).catch(() => {}); }), { root: cuerpo, rootMargin: "600px 0px" })
      : null;

    // Tamaño reservado de cada hoja (para que el scroll no salte) y dibujado perezoso
    const medidas = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const caja = crear("div", "", "visor-hoja");
      caja.append(document.createElement("canvas"));
      const hoja = { n, caja };
      caja.__hoja = hoja;
      hojas.push(hoja);
      cuerpo.append(caja);
      medidas.push(doc.getPage(n).then(p => p.getViewport({ scale: 1 })));
    }
    const reservar = async () => {
      const vps = await Promise.all(medidas);
      hojas.forEach((h, i) => {
        h.caja.style.width = Math.floor(ancho()) + "px";
        h.caja.style.height = Math.floor(ancho() * vps[i].height / vps[i].width) + "px";
      });
    };
    await reservar();
    hojas.forEach(h => { if (obs) obs.observe(h.caja); else dibujar(h); });

    const cambiarZoom = async f => {
      zoom = Math.min(3, Math.max(0.6, zoom * f));
      hojas.forEach(h => { pintada.delete(h.caja); h.caja.classList.remove("lista"); });
      await reservar();
      if (obs) hojas.forEach(h => { obs.unobserve(h.caja); obs.observe(h.caja); });
      else hojas.forEach(dibujar);
    };
    menos.onclick = () => cambiarZoom(1 / 1.25);
    mas.onclick = () => cambiarZoom(1.25);
  } catch (e) {
    if (!cerrado) { msg.textContent = "No se pudo abrir la partitura aquí. Usa «Descargar»."; msg.className = "msg error"; }
  }
}
