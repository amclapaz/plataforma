// Lógica para dividir un PDF general en partes por instrumento. Sin DOM: se puede probar con Node.
//  - detección: lee el texto de la parte alta de cada página y busca el instrumento (con su número: "Trompeta 2").
//  - agrupación: páginas seguidas con el mismo instrumento forman una parte.
//  - corte: pdf-lib copia las páginas de cada parte a un PDF nuevo.
// Las librerías (pdf.js y pdf-lib) están en js/vendor/ y solo se cargan al abrir la herramienta.

const normalizar = t => String(t || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// Abreviaturas habituales -> comienzo del nombre normalizado del instrumento
const ALIAS = { trp: "trompeta", tpt: "trompeta", trpt: "trompeta", trpta: "trompeta", trb: "trombon", tbn: "trombon", cl: "clarinete", clar: "clarinete", fl: "flauta", flt: "flauta",
  bomb: "bombardino", bmb: "bombardino", perc: "percusion", caja: "percusion", bombo: "percusion", platos: "percusion", timbales: "percusion",
  tba: "tuba", cor: "corneta", sax: "saxofon", saxo: "saxofon", fag: "fagot", fgl: "fliscorno", vl: "violin", vc: "violonchello" };

// Palabras que acompañan al instrumento y forman parte del nombre del archivo: "Saxofón alto", "Trompeta 2", "Trompa en Fa"
const CALIFICADORES = new Set(["alto", "tenor", "baritono", "soprano", "1", "2", "3", "4", "i", "ii", "iii", "iv",
  "1o", "2o", "3o", "4o", "1a", "2a", "3a", "4a", "1er", "2do", "3er", "sib", "mib", "fa", "en", "do", "re"]);

/**
 * Busca el primer instrumento que aparece en un texto.
 * Devuelve {instrumento, etiqueta} (etiqueta = "TROMPETA 2", para el nombre del archivo) o null.
 */
export function detectarInstrumento(texto, instrumentos) {
  const palabras = normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean);
  const nombres = instrumentos.map(i => ({ i, n: normalizar(i).split(" ") }));
  for (let p = 0; p < palabras.length; p++) {
    let hallado = null, largo = 1;
    for (const { i, n } of nombres) {
      const igual = n.every((w, k) => palabras[p + k] === w || palabras[p + k] === w + "s");
      if (igual && n.length >= largo) { hallado = i; largo = n.length; }
    }
    if (!hallado && ALIAS[palabras[p]]) {
      const x = nombres.find(y => y.n[0].startsWith(ALIAS[palabras[p]]));
      if (x) hallado = x.i;
    }
    if (!hallado) continue;
    const extra = [];
    // Hasta tres palabras que acompañan: "alto", "2", "en fa"...
    let q = p + largo;
    while (q < palabras.length && extra.length < 3 && CALIFICADORES.has(palabras[q]) && !(palabras[q] === "en" && !CALIFICADORES.has(palabras[q + 1]))) {
      extra.push(palabras[q]);
      q++;
    }
    return { instrumento: hallado, etiqueta: etiquetaBonita(hallado, extra) };
  }
  return null;
}

function etiquetaBonita(instrumento, extra) {
  return (instrumento + (extra.length ? " " + extra.join(" ") : "")).toUpperCase();
}

/** Texto de la parte alta de una página de pdf.js (donde suele ir el título del instrumento). */
export async function textoSuperior(pagina) {
  const alto = pagina.view[3] - pagina.view[1];
  const c = await pagina.getTextContent();
  const items = c.items.filter(x => typeof x.str === "string" && x.str.trim());
  const arriba = items.filter(x => x.transform[5] - pagina.view[1] > alto * 0.62);
  const usar = (arriba.length ? arriba : items.slice(0, 15));
  usar.sort((a, b) => (b.transform[5] - a.transform[5]) || (a.transform[4] - b.transform[4]));
  return usar.map(x => x.str).join(" ").slice(0, 400);
}

/**
 * Convierte la detección página a página en partes consecutivas.
 * detecciones[i] = {instrumento, etiqueta} | null. Las páginas sin detección siguen la parte anterior.
 * Devuelve [{desde, hasta, instrumento, nombre, incluir}] con páginas contadas desde 1.
 */
export function agruparPartes(detecciones) {
  const partes = [];
  detecciones.forEach((d, i) => {
    const ultima = partes[partes.length - 1];
    if (d && (!ultima || ultima.etiqueta !== d.etiqueta)) {
      partes.push({ desde: i + 1, hasta: i + 1, instrumento: d.instrumento, etiqueta: d.etiqueta });
    } else if (ultima) ultima.hasta = i + 1;
    else partes.push({ desde: i + 1, hasta: i + 1, instrumento: "", etiqueta: "" }); // páginas iniciales sin título
  });
  return partes.map(p => ({ desde: p.desde, hasta: p.hasta, instrumento: p.instrumento, nombre: p.etiqueta ? p.etiqueta + ".pdf" : "", incluir: !!p.instrumento }));
}

/** Parte en dos la parte que contiene la página p (si p ya es el inicio de una parte, la une con la anterior). Devuelve la lista nueva. */
export function alternarCorte(partes, p) {
  const k = partes.findIndex(x => p >= x.desde && p <= x.hasta);
  if (k < 0) return partes;
  const copia = partes.map(x => ({ ...x }));
  if (copia[k].desde === p) {
    if (k === 0) return copia; // la primera página no se puede unir con nada
    copia[k - 1].hasta = copia[k].hasta;
    copia.splice(k, 1);
  } else {
    const nueva = { desde: p, hasta: copia[k].hasta, instrumento: "", nombre: "", incluir: false };
    copia[k].hasta = p - 1;
    copia.splice(k + 1, 0, nueva);
  }
  return copia;
}

/** Nombre de archivo seguro: sin barras y siempre con .pdf */
export function nombreArchivo(nombre, instrumento) {
  let n = String(nombre || instrumento || "").replace(/[\\\/\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return "";
  if (!/\.pdf$/i.test(n)) n += ".pdf";
  return n.slice(0, 150);
}

// ---------- Carga de librerías (solo al abrir la herramienta) ----------

let _pdfjs = null, _pdflib = null;

export async function cargarPdfjs() {
  if (!_pdfjs) {
    _pdfjs = await import("./vendor/pdf.min.mjs");
    _pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
  }
  return _pdfjs;
}

export function cargarPdfLib() {
  if (_pdflib) return _pdflib;
  _pdflib = globalThis.PDFLib ? Promise.resolve(globalThis.PDFLib) : new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/pdf-lib.min.js", import.meta.url).href;
    s.onload = () => ok(globalThis.PDFLib);
    s.onerror = () => { _pdflib = null; mal(new Error("No se pudo cargar la librería de PDF.")); };
    document.head.append(s);
  });
  return _pdflib;
}

/** Crea un PDF nuevo con las páginas desde..hasta (desde 1) del original. Devuelve Uint8Array. */
export async function cortarPdf(bytesOriginal, desde, hasta, PDFLib) {
  const origen = await PDFLib.PDFDocument.load(bytesOriginal, { ignoreEncryption: true });
  const nuevo = await PDFLib.PDFDocument.create();
  const indices = [];
  for (let i = desde - 1; i < hasta; i++) indices.push(i);
  (await nuevo.copyPages(origen, indices)).forEach(p => nuevo.addPage(p));
  return nuevo.save();
}

/** Uint8Array -> base64 sin reventar la pila con archivos grandes. */
export function aBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
