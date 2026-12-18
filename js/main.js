// Punto de entrada: conecta las pantallas con el router y arranca la sesión.
// Estructura: util/estado/api (base) · router · sesion · vistas/* (una por pantalla).
import { iniciarRouter, registrarVistas } from "./router.js";
import { iniciarSesionModulo, googleListo } from "./sesion.js";
import { iniciarTema } from "./tema.js";
import { icono } from "./iconos.js";
import { $ } from "./util.js";
import { pintarCatalogo } from "./vistas/catalogo.js";
import { pintarUsuarios } from "./vistas/usuarios.js";
import { pintarFicheros, pintarMarchaAdmin } from "./vistas/ficheros.js";
import { pintarSubir } from "./vistas/subir.js";
import { pintarDividir } from "./vistas/dividir.js";

registrarVistas({
  catalogo: pintarCatalogo,
  usuarios: pintarUsuarios,
  ficheros: pintarFicheros,
  marcha: pintarMarchaAdmin,
  subir: pintarSubir,
  dividir: pintarDividir
});
iniciarRouter();
$("cambiar").prepend(icono("llave"));
$("salir").prepend(icono("salir"));
iniciarTema();
if (document.startViewTransition) document.documentElement.classList.add("con-vt"); // las animaciones las hace el navegador
// App instalable y carcasa sin conexión (sw.js)
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
iniciarSesionModulo();

// La librería de Google se carga al final, cuando ya está todo listo para su callback
const gsi = document.createElement("script");
gsi.src = "https://accounts.google.com/gsi/client";
gsi.async = true;
gsi.onload = googleListo;
document.head.append(gsi);
