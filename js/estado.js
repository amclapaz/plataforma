// Estado compartido de la aplicación. Un solo objeto mutable que importan todos los módulos.
export const S = {
  sesion: "",       // token de sesión que emite nuestro servidor
  correo: "",
  admin: false,
  conClave: false,  // la persona tiene acceso con usuario y contraseña
  catalogo: [],     // [{n: estilo, m: [{n: marcha, a: [{n, id, i}]}]}] ya filtrado por instrumento
  panel: null,      // datos del panel de usuarios
  fich: null,       // estructura de ficheros del panel de ficheros ({estilos, instrumentos})
  estiloSel: "",    // estilo elegido en el panel de ficheros
  turno: 0          // contador para descartar respuestas de pantallas que ya no se ven
};
