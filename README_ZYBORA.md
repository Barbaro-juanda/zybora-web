# ZYBORA: puesta en marcha

Esta es una copia del proyecto original. La web todavía no está publicada ni conectada a Google Sheets.

## Hoja de respuestas

1. Crea una hoja de cálculo **nueva** de Google llamada `ZYBORA - Encuesta prototipo`. Abre **Extensiones → Apps Script**.
2. Reemplaza el código por el contenido de `apps-script.gs`, guarda, selecciona `prepararHoja` y ejecútala. Google pedirá autorizar el acceso a la hoja. Se crean las pestañas **Respuestas** y **Resumen**, con fórmulas y gráficos. Si ya hay una pestaña vacía adicional, puedes conservarla.
3. Selecciona **Implementar → Nueva implementación → Aplicación web**, ejecutar como **Yo**, acceso **Cualquier persona**. Copia la URL terminada en `/exec`. El acceso público permite que cualquier persona con la URL envíe datos; no la uses para almacenar información privada. Cada cambio del script requiere publicar una nueva versión.
4. En Vercel configura la variable de entorno `VITE_URL_APPS_SCRIPT` con esa URL y vuelve a desplegar. Para ejecutar en tu computador, crea un archivo `.env.local` en esta carpeta con `VITE_URL_APPS_SCRIPT=https://.../exec` y reinicia el servidor. Nunca pongas una clave privada ahí: esta URL será visible en la web.
5. Prueba un envío completo y otro con las preguntas abiertas vacías. La versión actual tiene 7 preguntas; sus columnas son distintas a las de la versión anterior. No reutilices una pestaña Respuestas que ya tenga datos del formato anterior. Comprueba que las filas aparezcan en **Respuestas** y que los datos se reflejen en **Resumen**. El bloqueo de 24 horas funciona por navegador y dispositivo; no impide respuestas duplicadas desde otro navegador.

## Publicar en Vercel

Sube esta carpeta a tu repositorio de GitHub y conéctalo a tu proyecto de Vercel, o importa un repositorio nuevo desde Vercel. Vite utiliza `npm run build` como comando de construcción y `dist` como carpeta de salida. Define la variable indicada antes del despliegue. Esta copia no modifica automáticamente la web ya publicada.

## Probar en el computador

Instala Node.js compatible con Vite 8, abre una terminal en esta carpeta y ejecuta `npm install` seguido de `npm run dev`. Abre la dirección local que muestra la terminal. Para verificar la versión de producción usa `npm run build`.

Para probar etiquetas de QR agrega `?lugar=universidad` (u otra ubicación) al enlace. La ubicación se guarda en la columna `lugar_qr`. No incluyas datos personales en la URL.

## Pendiente de verificar

- No hay URL de Apps Script ni hoja de Google vinculada: todavía no existe prueba de recepción de una respuesta.
- Hay que medir fps en el equipo objetivo y anotar el modelo y la frecuencia real de pantalla. Con la consola del navegador puedes ejecutar `await window.__zy.bench(60)` y registrar `fpsProm` y `fpsMin`; `hz` es una estimación del navegador, no sustituye comprobar la configuración de la pantalla.
- Falta grabar un video del recorrido y comprobar el diseño en un celular físico.
- Las categorías y los lugares reflejan la lista proporcionada. Las respuestas abiertas son opcionales; en categorías se pueden elegir varias y «Ninguna» es excluyente.
