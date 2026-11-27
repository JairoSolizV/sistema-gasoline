# Descargar en PDF cualquier hoja imprimible (ampliación 2026-11-27)

> Pedido del dueño: "en todas partes para imprimir, que se pueda también pasar a PDF y descargar".

## 1. Cómo se usa

Todo botón **🖨 Imprimir · PDF** (el de arriba de cada sección y los de hojas propias: lista de
operarios, operaciones del modelo, surtido, requerimiento, cuentas…) abre el mismo menú:

- Arriba se elige **Imprimir** o **Descargar PDF** (se recuerda la última elección en ese equipo).
- Abajo, el tamaño de hoja de siempre: oficio o medio oficio, vertical u horizontal.

Con PDF aparece "Generando el PDF…" y se baja un archivo con el nombre de la hoja y la fecha, ej.
`Ficha de costo 25 WIDE LEIG… 2026-11-27.pdf`, `Requerimiento corte 28-1 2026-11-27.pdf`.

## 2. Cómo funciona

El PDF **es la impresión**: el panel copia la página tal como está (con lo escrito en los campos,
la hoja propia montada y el `@page` del tamaño elegido) y la manda a `POST /api/v1/pdf`. El
servidor la imprime con **Chromium sin ventana** (`puppeteer-core`, `server/src/modules/pdf`) y
devuelve el archivo. Sale idéntico al papel y el texto queda como texto (se busca y se copia).

- Las letras IBM Plex vienen **dentro del panel** (`@fontsource`), ya no de Google Fonts: el panel
  anda sin internet y el PDF usa las mismas letras.
- Las hojas propias (surtido, requerimiento) no cambiaron: siguen llamando a `imprimir()`, que
  según lo elegido abre la ventana de impresión o genera el PDF.

## 3. Seguridad

- Lo puede usar **cualquier usuario con sesión** (es la hoja que ya está viendo); no queda en el
  registro de actividad porque no cambia nada.
- El HTML se trata como ajeno: se le sacan los `<script>`, Chromium corre **sin JavaScript** y solo
  deja cargar archivos del propio panel (`PDF_BASE_URL`, por defecto `http://client/`) y `data:`
  (fotos del catálogo). Nada sale a internet ni a otra máquina de la red.
- Tamaño máximo de la página enviada: 20 MB (nginx y Express).

## 4. De paso

- La ficha de costo no entraba en oficio vertical (tabla de 980 px): al imprimir se achica al 75 %.
- El gris de fondo de la pantalla ya no sale en el papel.
- Si la sesión vence o el usuario es dado de baja, el panel vuelve al login (antes mostraba "Sin
  permiso").

## Bitácora

- 2026-11-27: implementado. Tests en `server/tests/pdf.test.ts`. La imagen del servidor ahora
  incluye Chromium (más pesada, ~400 MB más).
