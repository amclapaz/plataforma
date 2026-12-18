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
export function detectarInstrumento(texto, instrumentos, { alias = true } = {}) {
  const palabras = normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean);
  const nombres = instrumentos.map(i => ({ i, n: normalizar(i).split(" ") }));
  for (let p = 0; p < palabras.length; p++) {
    let hallado = null, largo = 1;
    for (const { i, n } of nombres) {
      const igual = n.every((w, k) => palabras[p + k] === w || palabras[p + k] === w + "s");
      if (igual && n.length >= largo) { hallado = i; largo = n.length; }
    }
    if (!hallado && alias && ALIAS[palabras[p]]) {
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
    if (d && d.vacia) { // página en blanco: parte aparte (no se sube) para que no ensucie la anterior
      if (ultima && ultima.vacia) ultima.hasta = i + 1;
      else partes.push({ desde: i + 1, hasta: i + 1, instrumento: "", etiqueta: "", vacia: true });
    } else if (d && (!ultima || ultima.etiqueta !== d.etiqueta || ultima.vacia)) {
      partes.push({ desde: i + 1, hasta: i + 1, instrumento: d.instrumento, etiqueta: d.etiqueta });
    } else if (ultima && !ultima.vacia) ultima.hasta = i + 1;
    else partes.push({ desde: i + 1, hasta: i + 1, instrumento: "", etiqueta: "" }); // páginas sin título
  });
  return evitarRepetidos(partes.map(p => ({ desde: p.desde, hasta: p.hasta, instrumento: p.instrumento, nombre: p.etiqueta ? p.etiqueta + ".pdf" : "", incluir: !!p.instrumento, vacia: !!p.vacia })));
}

/** Si dos partes salen con el mismo nombre (p. ej. dos «Euphonium 1, 2», uno en clave de Sol y otro de Fa), la segunda lleva (2). */
export function evitarRepetidos(partes) {
  const vistos = {};
  partes.forEach(p => {
    if (!p.nombre) return;
    const k = normalizar(p.instrumento + "|" + p.nombre);
    vistos[k] = (vistos[k] || 0) + 1;
    if (vistos[k] > 1) { p.nombre = p.nombre.replace(/\.pdf$/i, "") + " (" + vistos[k] + ").pdf"; p.repetido = true; }
  });
  return partes;
}

/** Corta el PDF cada n páginas (para escaneos cuyos títulos no se pueden leer). */
export function partesCadaN(total, n) {
  const partes = [];
  for (let d = 1; d <= total; d += n) partes.push({ desde: d, hasta: Math.min(total, d + n - 1), instrumento: "", nombre: "", incluir: false });
  return partes;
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

// ---------- Partes en inglés (ediciones extranjeras): se traducen al nombre que usa el Drive ----------

const DETALLE_PERCUSION = [[/snare|caja/, "CAJA"], [/cymbals?|platos?/, "PLATOS"], [/bass drum|bombo/, "BOMBO"], [/triangle|triangulo/, "TRIÁNGULO"],
  [/tambourine|pandereta/, "PANDERETA"], [/wood ?block/, "WOODBLOCK"], [/maracas/, "MARACAS"], [/claves/, "CLAVES"], [/tom/, "TOM-TOMS"]];

// Cada regla: expresión sobre el texto normalizado, instrumento del Drive y cómo se llama el archivo. Van de lo más concreto a lo más general.
const REGLAS = [
  { re: /\b(?:full )?score\b|\bpartitura general\b|\bguion\b/, i: "Guión", n: () => "GUIÓN" },
  { re: /\btimpani\b|\btimbales\b/, i: "Percusión", n: () => "TIMBALES" },
  { re: /\bglockenspiel\b|\bmallets?\b|\bcampanas\b/, i: "Percusión", n: () => "GLOCKENSPIEL" },
  { re: /\bxylophone\b|\bxilofono\b/, i: "Percusión", n: () => "XILÓFONO" },
  { re: /\bvibraphone\b|\bvibrafono\b/, i: "Percusión", n: () => "VIBRÁFONO" },
  { re: /\bpercussion\b|\bpercusion\b/, i: "Percusión", n: (num, t, fin) => {
    const det = DETALLE_PERCUSION.filter(([r]) => r.test(fin)).map(x => x[1]);
    return "PERCUSIÓN" + num + (det.length ? " (" + det.join(", ") + ")" : "");
  } },
  { re: /\bpiccolo\b|\bflautin\b/, i: "Flauta", n: () => "FLAUTÍN" },
  { re: /\bflug\w*l? ?horns?\b|\bfliscorno\b/, i: "Fliscorno", n: num => "FLISCORNO" + num },
  { re: /\benglish horn\b|\bcor anglais\b|\bcorno ingles\b/, i: "Corno Inglés", n: () => "CORNO INGLÉS" },
  { re: /\bf? ?ho[rn][nm]s?\b|\btrompas?\b/, i: "Trompa", n: num => "TROMPA" + num },
  { re: /\bflutes?\b|\bflauta\b/, i: "Flauta", n: num => "FLAUTA" + num },
  { re: /\boboes?\b/, i: "Oboe", n: num => "OBOE" + num },
  { re: /\bcontra ?bassoons?\b|\bcontrafagot\b/, i: "Fagot", n: () => "CONTRAFAGOT" },
  { re: /\bbassoons?\b|\bfagot\b/, i: "Fagot", n: () => "FAGOT" },
  { re: /\bbass clarinets?\b|\bclarinete bajo\b/, i: "Clarinete", n: () => "CLARINETE BAJO" },
  { re: /\b(?:eb|e flat|mib) clarinets?\b|\brequinto\b/, i: "Clarinete", n: () => "REQUINTO" },
  { re: /\balto clarinets?\b/, i: "Clarinete", n: () => "CLARINETE ALTO" },
  { re: /\bclarinets?\b|\bclarinete\b/, i: "Clarinete", n: num => "CLARINETE" + num },
  { re: /\bsoprano sax\w*\b/, i: "Saxofón", n: () => "SAXO SOPRANO" },
  { re: /\bbari(?:tone)? sax\w*\b/, i: "Saxofón", n: () => "SAXO BARÍTONO" },
  { re: /\balto sax\w*\b/, i: "Saxofón", n: num => "SAXO ALTO" + num },
  { re: /\btenor sax\w*\b/, i: "Saxofón", n: num => "SAXO TENOR" + num },
  { re: /\bsax\w*\b/, i: "Saxofón", n: num => "SAXOFÓN" + num },
  { re: /\bcornets?\b|\bcornetas?\b/, i: "Corneta", n: num => "CORNETA" + num },
  { re: /\btrumpets?\b|\btrompetas?\b/, i: "Trompeta", n: num => "TROMPETA" + num },
  { re: /\bbass trombones?\b/, i: "Trombón", n: num => "TROMBÓN BAJO" + num },
  { re: /\btrombones?\b|\btrombon(?:es)?\b/, i: "Trombón", n: num => "TROMBÓN" + num },
  { re: /\beuphoniums?\b|\bbombardino\b|\bbaritone horns?\b/, i: "Bombardino", n: (num, t, fin, antes) => {
    const clave = /\b(c|do)\s*$/.test(antes) ? " DO" : /\b(bb|b flat|sib)\s*$/.test(antes) ? " SIB" : /\b(eb|mib)\s*$/.test(antes) ? " MIB" : "";
    return "BOMBARDINO" + clave + num;
  } },
  { re: /\bdouble bass(?:es)?\b|\bcontrabass(?!o)\w*\b|\bcontrabajo\b/, i: "Contrabajo", n: () => "CONTRABAJO" },
  { re: /\bvioloncell?os?\b|\bviolonchell?os?\b|\bcellos?\b/, i: "Violonchello", n: () => "VIOLONCHELO" },
  { re: /\belectric bass\b|\bbass guitar\b|\bbajo electrico\b/, i: "Bajo", n: () => "BAJO ELÉCTRICO" },
  { re: /\btubas?\b|\bsousaphones?\b|\bbasses\b/, i: "Tuba", n: () => "TUBA" }
];

/** Busca un instrumento escrito en inglés (o en español) y devuelve {instrumento, etiqueta} con el nombre que usa el Drive. */
export function detectarTraducido(texto, instrumentos) {
  const t = " " + normalizar(texto).replace(/[^a-z0-9]+/g, " ").trim() + " ";
  const valido = new Set(instrumentos.map(normalizar));
  for (const r of REGLAS) {
    const m = r.re.exec(t);
    if (!m || !valido.has(normalizar(r.i))) continue;
    const fin = t.slice(m.index + m[0].length);
    const num = /^\s*(\d)(?:\s+(\d)(?!\d))?/.exec(fin);
    const numero = num ? " " + num[1] + (num[2] ? " Y " + num[2] : "") : "";
    return { instrumento: instrumentos.find(x => normalizar(x) === normalizar(r.i)), etiqueta: r.n(numero, t, fin, t.slice(0, m.index)) };
  }
  return null;
}

// ---------- Escaneos: lectura de la cabecera con OCR (tesseract.js, en js/vendor/tesseract/) ----------

/** Tamaño de la cabecera donde va el nombre del instrumento: esquina superior izquierda, debajo del encargo. */
const ZONA_ETIQUETA = { x0: 0.02, y0: 0.075, x1: 0.40, y1: 0.185 };

let _tess = null;
function cargarTesseract() {
  if (_tess) return _tess;
  _tess = globalThis.Tesseract ? Promise.resolve(globalThis.Tesseract) : new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/tesseract/tesseract.min.js", import.meta.url).href;
    s.onload = () => ok(globalThis.Tesseract);
    s.onerror = () => { _tess = null; mal(new Error("No se pudo cargar el lector de texto (OCR).")); };
    document.head.append(s);
  });
  return _tess;
}

/** Crea el lector OCR con n procesos en paralelo. Devuelve {leer(lienzo), cerrar()}. */
export async function crearOcr(n = 3) {
  const T = await cargarTesseract();
  const base = new URL("./vendor/tesseract/", import.meta.url).href;
  const trabajadores = [];
  for (let k = 0; k < n; k++) {
    const w = await T.createWorker("eng", 1, { workerPath: base + "worker.min.js", corePath: base, langPath: base, gzip: true, workerBlobURL: false });
    await w.setParameters({ tessedit_pageseg_mode: "6" });
    trabajadores.push({ w, libre: true });
  }
  const espera = [];
  const soltar = t => { t.libre = true; const f = espera.shift(); if (f) f(); };
  const tomar = async () => {
    for (;;) { const t = trabajadores.find(x => x.libre); if (t) { t.libre = false; return t; } await new Promise(r => espera.push(r)); }
  };
  return {
    async leer(lienzo) {
      const t = await tomar();
      try { return (await t.w.recognize(lienzo)).data.text; } finally { soltar(t); }
    },
    cerrar() { return Promise.all(trabajadores.map(t => t.w.terminate().catch(() => {}))); }
  };
}

/**
 * Lee la cabecera de una página escaneada. Devuelve {texto, vacia}.
 * vacia = casi sin tinta (página en blanco de relleno).
 */
export async function leerCabecera(pagina, ocr) {
  const vp = pagina.getViewport({ scale: 2000 / pagina.view[2] });
  const grande = document.createElement("canvas");
  grande.width = Math.round(vp.width); grande.height = Math.round(vp.height);
  await pagina.render({ canvasContext: grande.getContext("2d"), viewport: vp }).promise;

  const chico = document.createElement("canvas");
  chico.width = 150; chico.height = Math.max(1, Math.round(150 * grande.height / grande.width));
  const g = chico.getContext("2d", { willReadFrequently: true });
  g.drawImage(grande, 0, 0, chico.width, chico.height);
  const px = g.getImageData(0, 0, chico.width, chico.height).data;
  let oscuros = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i] < 140) oscuros++;
  const vacia = oscuros / (px.length / 4) < 0.003;

  let texto = "";
  if (!vacia) {
    const z = ZONA_ETIQUETA, W = grande.width, H = grande.height;
    const rec = document.createElement("canvas");
    rec.width = Math.round((z.x1 - z.x0) * W); rec.height = Math.round((z.y1 - z.y0) * H);
    const r = rec.getContext("2d");
    r.fillStyle = "#fff"; r.fillRect(0, 0, rec.width, rec.height);
    r.drawImage(grande, z.x0 * W, z.y0 * H, rec.width, rec.height, 0, 0, rec.width, rec.height);
    texto = await ocr.leer(rec);
    rec.width = 0;
  }
  grande.width = 0; chico.width = 0;
  return { texto, vacia };
}
