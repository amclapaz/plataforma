// Panel de administración: dividir un PDF general en partes por instrumento y subirlas al Drive. Solo admins.
// Todo el trabajo con el PDF se hace en el navegador (js/pdf-partes.js); al servidor solo llega cada parte ya cortada.
import { $, crear, boton, campo, normalizar, botonAtras } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";
import { refrescar } from "../sesion.js";
import { cargarFich } from "./ficheros.js";
import { cargarPdfjs, cargarPdfLib, textoSuperior, detectarInstrumento, agruparPartes, alternarCorte, nombreArchivo, cortarPdf, aBase64 } from "../pdf-partes.js";

const MAX_BYTES = 20 * 1024 * 1024; // límite del servidor por archivo
const MAX_PAGINAS = 400;

export async function pintarDividir(c, mio, ruta) {
  c.append(botonAtras(), crear("h1", "Dividir un PDF general"));
  if (!S.fich && !(await cargarFich(mio))) return;

  const selE = crear("select");
  selE.setAttribute("aria-label", "Estilo");
  S.fich.estilos.forEach(e => { const o = crear("option", e.nombre); o.value = e.nombre; selE.append(o); });
  selE.value = S.fich.estilos.some(e => e.nombre === ruta.estilo) ? ruta.estilo : (S.estiloSel || selE.value);
  const marchaIn = campo("Nombre de la marcha (elige una existente o escribe una nueva)", "Nombre de la marcha");
  marchaIn.value = ruta.marcha || "";
  marchaIn.setAttribute("list", "lista-marchas-div");
  const dl = crear("datalist");
  dl.id = "lista-marchas-div";
  const llenar = () => {
    const est = S.fich.estilos.find(e => e.nombre === selE.value);
    dl.replaceChildren(...(est ? est.marchas : []).map(m => { const o = document.createElement("option"); o.value = m.nombre; return o; }));
  };
  llenar();

  const arch = crear("input");
  arch.type = "file";
  arch.accept = "application/pdf,.pdf";
  arch.setAttribute("aria-label", "PDF general");
  const info = crear("p", "", "nota");
  const rejilla = crear("div", "", "rejilla-pag");
  const lista = crear("div");
  const reemplazar = crear("input");
  reemplazar.type = "checkbox";
  const reemplazarEt = crear("label", "", "casilla");
  reemplazarEt.append(reemplazar, crear("span", "Reemplazar los que ya existen (los antiguos van a la papelera de Drive)"));
  const subir = boton("Subir partes al Drive", "accion", "subir");
  subir.hidden = true;
  const acciones = crear("div", "", "barra");
  acciones.hidden = true;

  // Estado de la herramienta (un solo PDF a la vez)
  let bytes = null, doc = null, partes = [], existentes = new Set(), lector = null;

  // ---- Qué hay ya en el Drive para esta marcha (para marcar «ya existe») ----
  let turnoExist = 0;
  const cargarExistentes = async () => {
    const mi = ++turnoExist;
    const estilo = selE.value, marcha = marchaIn.value.trim();
    const est = S.fich.estilos.find(e => e.nombre === estilo);
    let nuevos = new Set();
    if (marcha && est && est.marchas.some(m => m.nombre === marcha)) {
      try {
        const d = await pedir({ accion: "archivosMarcha", estilo, marcha });
        nuevos = new Set(d.archivos.map(a => normalizar(a.instrumento) + "|" + normalizar(a.nombre)));
      } catch (e) { /* si falla, el servidor avisa igualmente al subir */ }
    }
    if (mi !== turnoExist) return;
    existentes = nuevos;
    if (partes.length) pintarPartes();
  };
  selE.onchange = () => { llenar(); cargarExistentes(); };
  marchaIn.onchange = cargarExistentes;

  const yaExiste = p => existentes.has(normalizar(p.instrumento) + "|" + normalizar(nombreArchivo(p.nombre, p.instrumento)));

  // ---- Miniaturas (se dibujan al hacerse visibles) ----
  const observador = "IntersectionObserver" in window ? new IntersectionObserver(entradas => {
    entradas.forEach(en => { if (en.isIntersecting) { observador.unobserve(en.target); dibujarMiniatura(en.target); } });
  }, { rootMargin: "200px" }) : null;

  async function dibujarMiniatura(fig) {
    const n = Number(fig.dataset.p);
    const mi = lector;
    try {
      const pagina = await doc.getPage(n);
      if (mi !== lector) return;
      const vp = pagina.getViewport({ scale: 140 / pagina.view[2] });
      const lienzo = fig.querySelector("canvas");
      lienzo.width = Math.round(vp.width); lienzo.height = Math.round(vp.height);
      await pagina.render({ canvasContext: lienzo.getContext("2d"), viewport: vp }).promise;
    } catch (e) { /* una miniatura que falla no impide trabajar */ }
  }

  function pintarRejilla() {
    rejilla.replaceChildren();
    const total = doc.numPages;
    for (let n = 1; n <= total; n++) {
      const fig = crear("button", "", "pag");
      fig.type = "button";
      fig.dataset.p = String(n);
      fig.append(document.createElement("canvas"), crear("span", "Pág. " + n, "num"));
      fig.onclick = () => { partes = alternarCorte(partes, n); pintarPartes(); };
      rejilla.append(fig);
      if (observador) observador.observe(fig); else dibujarMiniatura(fig);
    }
    pintarPartes();
  }

  /** Repinta las partes y colorea las miniaturas según la parte a la que pertenecen. */
  function pintarPartes() {
    lista.replaceChildren();
    partes.forEach((p, k) => {
      const f = crear("div", "", "parte g" + (k % 2) + (p.incluir ? "" : " fuera"));
      const cab = crear("div", "", "cab");
      const inc = crear("input");
      inc.type = "checkbox";
      inc.checked = p.incluir;
      inc.setAttribute("aria-label", "Incluir la parte de las páginas " + p.desde + " a " + p.hasta);
      inc.onchange = () => { p.incluir = inc.checked; pintarPartes(); };
      cab.append(inc, crear("strong", p.desde === p.hasta ? "Pág. " + p.desde : "Págs. " + p.desde + "–" + p.hasta));

      const sel = crear("select");
      sel.setAttribute("aria-label", "Instrumento de las páginas " + p.desde + " a " + p.hasta);
      const vacio = crear("option", "— instrumento —");
      vacio.value = "";
      sel.append(vacio);
      S.fich.instrumentos.forEach(i => { const o = crear("option", i); o.value = i; sel.append(o); });
      sel.value = p.instrumento;
      sel.onchange = () => {
        p.instrumento = sel.value;
        if (!p.nombre.trim() && p.instrumento) p.nombre = p.instrumento.toUpperCase() + ".pdf";
        if (p.instrumento) p.incluir = true;
        pintarPartes();
      };
      const nombre = campo("Nombre del archivo", "Nombre del archivo de las páginas " + p.desde + " a " + p.hasta);
      nombre.value = p.nombre;
      nombre.oninput = () => { p.nombre = nombre.value; };
      nombre.onchange = () => pintarPartes();

      const estado = crear("div", "", "nota estado-parte");
      if (p.incluir && p.instrumento && nombreArchivo(p.nombre, p.instrumento) && yaExiste(p)) {
        estado.textContent = reemplazar.checked ? "Ya existe: se reemplazará." : "Ya existe en el Drive: se saltará.";
        f.classList.add("existe");
      } else if (!p.incluir) estado.textContent = "No se subirá.";
      else if (!p.instrumento) estado.textContent = "Elige el instrumento.";
      else estado.textContent = "Nuevo.";
      p.celdaEstado = estado;

      const bajar = boton("Descargar", "peque gris", "descargar");
      bajar.onclick = () => descargar(p, bajar);
      f.append(cab, sel, nombre, estado, bajar);
      lista.append(f);
    });
    // Miniaturas: color alterno por parte, inicio de parte marcado y partes no incluidas atenuadas
    const porPagina = [];
    partes.forEach((p, k) => { for (let n = p.desde; n <= p.hasta; n++) porPagina[n] = { p, k }; });
    rejilla.querySelectorAll(".pag").forEach(fig => {
      const d = porPagina[Number(fig.dataset.p)];
      fig.classList.remove("g0", "g1", "inicio", "fuera");
      if (!d) return;
      fig.classList.add("g" + (d.k % 2));
      if (d.p.desde === Number(fig.dataset.p)) fig.classList.add("inicio");
      if (!d.p.incluir) fig.classList.add("fuera");
      fig.title = d.p.instrumento ? d.p.instrumento + " · pulsa para cortar o unir aquí" : "Pulsa para empezar una parte nueva aquí (o unirla con la anterior)";
    });
    const aSubir = partes.filter(p => p.incluir && p.instrumento);
    info.textContent = doc.numPages + " páginas · " + partes.length + " partes detectadas · " + aSubir.length + " para subir. Pulsa una miniatura para cortar o unir partes.";
    subir.hidden = !aSubir.length;
    acciones.hidden = false;
  }

  // ---- Cargar y analizar el PDF ----
  arch.onchange = async () => {
    const file = arch.files[0];
    if (!file) return;
    cerrarDoc();
    rejilla.replaceChildren(); lista.replaceChildren();
    subir.hidden = true; acciones.hidden = true;
    if (!/\.pdf$/i.test(file.name)) { info.textContent = "Elige un archivo PDF."; return; }
    info.textContent = "Leyendo el PDF…";
    try {
      const [pdfjs] = await Promise.all([cargarPdfjs(), cargarPdfLib()]);
      bytes = new Uint8Array(await file.arrayBuffer());
      const abierto = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      if (abierto.numPages > MAX_PAGINAS) { abierto.destroy(); throw new Error("El PDF tiene " + abierto.numPages + " páginas (máximo " + MAX_PAGINAS + ")."); }
      doc = abierto;
      lector = {};
      const det = [];
      for (let n = 1; n <= doc.numPages; n++) {
        info.textContent = "Analizando página " + n + " de " + doc.numPages + "…";
        det.push(detectarInstrumento(await textoSuperior(await doc.getPage(n)), S.fich.instrumentos));
      }
      if (!marchaIn.value.trim()) marchaIn.value = file.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim();
      partes = agruparPartes(det);
      if (!det.some(Boolean)) $("estado").textContent = "No he podido leer los títulos (¿PDF escaneado?). Pulsa las miniaturas para cortar y elige el instrumento de cada parte.";
      await cargarExistentes();
      pintarRejilla();
    } catch (e) {
      cerrarDoc();
      info.textContent = "";
      $("estado").textContent = "No se pudo abrir el PDF: " + e.message;
    }
  };

  function cerrarDoc() {
    lector = null;
    if (doc) { try { doc.destroy(); } catch (e) { /* ya cerrado */ } }
    doc = null; bytes = null; partes = [];
  }

  // ---- Descargar una parte (para comprobarla o guardarla) ----
  async function descargar(p, btn) {
    const nom = nombreArchivo(p.nombre, p.instrumento);
    if (!nom) { $("estado").textContent = "Escribe el nombre del archivo."; return; }
    btn.disabled = true;
    try {
      const PDFLib = await cargarPdfLib();
      const url = URL.createObjectURL(new Blob([await cortarPdf(bytes, p.desde, p.hasta, PDFLib)], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url; a.download = nom;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { $("estado").textContent = "No se pudo cortar: " + e.message; }
    btn.disabled = false;
  }

  // ---- Subir las partes ----
  subir.onclick = async () => {
    const estilo = selE.value, marcha = marchaIn.value.trim();
    if (!marcha) { $("estado").textContent = "Escribe el nombre de la marcha."; return; }
    const lote = partes.filter(p => p.incluir && p.instrumento);
    if (lote.some(p => !nombreArchivo(p.nombre, p.instrumento))) { $("estado").textContent = "Falta el nombre de algún archivo."; return; }
    const claves = lote.map(p => normalizar(p.instrumento) + "|" + normalizar(nombreArchivo(p.nombre, p.instrumento)));
    if (new Set(claves).size !== claves.length) { $("estado").textContent = "Hay dos partes con el mismo instrumento y nombre. Cambia el nombre de una."; return; }
    subir.disabled = true;
    let ok = 0, saltados = 0, fallos = 0;
    try {
      const PDFLib = await cargarPdfLib();
      for (const p of lote) {
        const nom = nombreArchivo(p.nombre, p.instrumento);
        if (yaExiste(p) && !reemplazar.checked) { p.celdaEstado.textContent = "Ya existía: saltado."; saltados++; continue; }
        try {
          p.celdaEstado.textContent = "Cortando…";
          const pdf = await cortarPdf(bytes, p.desde, p.hasta, PDFLib);
          if (pdf.length > MAX_BYTES) throw new Error("Pesa más de 20 MB. Descárgalo y súbelo a mano.");
          p.celdaEstado.textContent = "Subiendo…";
          await pedir({ accion: "subirArchivo", estilo, marcha, instrumento: p.instrumento, nombre: nom, base64: aBase64(pdf), reemplazar: reemplazar.checked && yaExiste(p) });
          p.celdaEstado.textContent = "✓ Subido";
          ok++;
        } catch (e) {
          if (e.datos && e.datos.existe) { p.celdaEstado.textContent = "Ya existía: saltado."; saltados++; }
          else { p.celdaEstado.textContent = "✗ " + e.message; fallos++; }
        }
      }
    } catch (e) { $("estado").textContent = e.message; fallos++; }
    refrescar(false);
    try { S.fich = await pedir({ accion: "estructura" }); llenar(); await cargarExistentes(); } catch (e) { /* se recarga al volver */ }
    subir.disabled = false;
    $("estado").textContent = ok + " subidas" + (saltados ? ", " + saltados + " saltadas (ya existían)" : "") + (fallos ? ", " + fallos + " con error (revisa la lista)" : ".");
  };

  c.append(
    crear("p", "Sube el PDF que trae todas las partes juntas. Se detecta el instrumento de cada página por su título y se corta en un PDF por instrumento, que va a Estilo › Marcha › Instrumento. Nada sale de tu navegador hasta que pulsas «Subir».", "nota"),
    crear("p", "Estilo", "nota"), selE, marchaIn, dl,
    crear("p", "PDF general", "nota"), arch, info, rejilla, crear("h2", "Partes"), lista);
  acciones.append(reemplazarEt, subir);
  c.append(acciones);
  if (!existentes.size) cargarExistentes();
}
