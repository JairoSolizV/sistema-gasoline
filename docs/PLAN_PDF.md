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

## 3. Hojas que van en una sola página (ficha de costo)

Una página con `data-una-hoja` (hoy, la ficha de costo) sale **siempre en una hoja**:

- En papel la ficha se compacta: los campos salen como texto (sin borde ni flecha), sin las
  líneas de detalle debajo del insumo ("20/3 · 2930 · rinde 100 prendas/cono…") ni el "ref. del
  envase", filas más juntas, columnas al ancho de su contenido, metros de hilo en una línea; no
  salen las secciones vacías, el cierre por talla sin filas ni las notas vacías
  (`client/src/index.css`, `.ficha-impresa`).
- Si igual no entra (fichas largas), el servidor la **achica de a 5 %** (como la "Escala" de la
  ventana de impresión) hasta que entre, como mucho a la mitad (`unaHoja` en `POST /pdf`).
- **Imprimir** en esas páginas usa ese mismo PDF ajustado (se imprime desde un marco invisible);
  si el navegador no puede (algunos celulares), imprime la página como siempre.
- **El resumen de costo** (el cuadro de arriba a la derecha) no sale en la hoja de la ficha: tiene
  su propio botón *Imprimir resumen · PDF*, solo en **medio oficio vertical** y a tamaño real, con
  cada cuenta, sus ítems, su monto por prenda y su parte del costo; abajo la docena, la venta y lo
  que deja por prenda (`client/src/features/costos/HojaResumenCosto.tsx`).
- **Directos e indirectos** van separados por un recuadro en negrita con su total, en la ficha y en
  el resumen. Directos = costo por prenda − indirectos (cada parte ya está redondeada; así las dos
  suman exacto el costo). En el resumen, cada subcuenta de los indirectos (Alimentación,
  Operativos, Servicios básicos, Máquinas, Impuestos, Financieros) lleva su parte por prenda
  repartida por el **mayor resto** según su monto del mes, para que sumen exacto el total de
  indirectos.

## 3b. Detalle del corte: la 1ª hoja

Al imprimir (o bajar en PDF) un corte en oficio vertical, la **primera hoja** lleva todo lo de
arriba: encabezado y costos, tallas, tendido, duración, rollos y hojas, **requerimiento de
insumos**, **¿dónde está este corte?** y **servicio de corte interno**. Las operaciones (total por
operario, grupos) arrancan en la segunda hoja. En papel esa parte va al 75 %, en grillas a lo
ancho, sin los selectores de hilo (el elegido ya sale en la tabla) ni los textos de ayuda
(`.corte-primera-hoja` en `client/src/index.css`). Probado con los cortes 23, 28, 30, 31 y 32.

- **2ª hoja: las operaciones.** Todos los grupos (traseros, delanteros, ensamble, cerrado, acabado,
  presilla…) en una tabla hecha para el papel, una línea por operación: N, máquina, operación, CT,
  operarios con sus piezas (y "maestro +0.10" si corresponde), **saldo** (prendas que faltan
  costurar de esa operación: "✓" si está completa, "sobran 28" si se pasó) y total; cada grupo con
  su color, su estado, Σ CT y su total (`client/src/features/cortes/OperacionesImpresas.tsx`).
  Arriba van el **precio por prenda** (Σ CT) y el total del corte, y el **acumulado por operario**
  (Bs y piezas de cada uno, "se cobra al cerrar el corte" mientras está abierto) con lo que falta
  asignar. En pantalla no se ve: ahí siguen los grupos con sus selectores, que no van al papel.
- **3ª hoja: lo demás.** Historial de cambios, surtido para lavandería y servicios externos. Un corte sale en 3 hojas (antes 6 a 8). Probado también con 36 operaciones
  asignadas, 12 de ellas repartidas entre 3 costureros.

## 4. Seguridad

- Lo puede usar **cualquier usuario con sesión** (es la hoja que ya está viendo); no queda en el
  registro de actividad porque no cambia nada.
- El HTML se trata como ajeno: se le sacan los `<script>`, Chromium corre **sin JavaScript** y solo
  deja cargar archivos del propio panel (`PDF_BASE_URL`, por defecto `http://client/`) y `data:`
  (fotos del catálogo). Nada sale a internet ni a otra máquina de la red.
- Tamaño máximo de la página enviada: 20 MB (nginx y Express).

## 5. De paso

- La ficha de costo no entraba en oficio vertical (tabla de 980 px): ver §3.
- El gris de fondo de la pantalla ya no sale en el papel.
- Si la sesión vence o el usuario es dado de baja, el panel vuelve al login (antes mostraba "Sin
  permiso").

## Bitácora

- 2026-11-27: implementado. Tests en `server/tests/pdf.test.ts`. La imagen del servidor ahora
  incluye Chromium (más pesada, ~400 MB más).
- 2026-11-30: ficha de costo en una sola hoja oficio (§3); probado con las 9 fichas cargadas.
- 2026-11-30: detalle del corte, todo hasta el servicio de corte interno en la 1ª hoja; las
  operaciones en la 2ª y lo demás en la 3ª (§3b).
- 2026-11-30: pedido del dueño (comparando con sus dos Excel): en la hoja de operaciones el
  estado pasa a ser **saldo** de prendas por operación (también en pantalla: "Saldo 76",
  "✓ Completa"), arriba el precio por prenda y el acumulado por operario (antes en la 3ª hoja).
  Además, una operación se puede repartir entre **hasta 4 operarios** (eran 3; CA-3.5).
- 2026-12-02: para que la hoja de operaciones no se alargue con 4 operarios, cada operario va
  en **su columna** (Operario 1…4, nombre y piezas), siempre una línea por operación; los nombres
  largos salen cortos ("CARLOS T.", el completo está en el acumulado de arriba) y "m" marca al
  maestro externo. Columnas N, máquina y saldo más angostas (anchos fijos; "+28" = sobran 28).
  Probado con 16 operaciones de 4 operarios: el corte sigue en 3 hojas. En pantalla, al cargar,
  los operarios van de a dos por renglón cuando entran.
- 2026-12-02: las columnas de los 4 operarios más anchas (la de máquina y la de operación ceden lo
  que les sobraba) y separadas por una línea, para que las piezas no se confundan con el operario
  de al lado. El acumulado por operario (en papel y en pantalla) muestra solo los montos, sin las
  piezas.
- 2026-12-03: línea divisoria también entre el operario 4 y el saldo. La hoja de operaciones va a
  **tamaño real** (sin achicar al 85 %): la letra de la tabla pasa de ~7 a ~8.5 pt (como en Word).
  Para que entre a lo ancho, la máquina se corta antes ("plana c/…"), la operación larga puede
  partirse en dos renglones y los nombres salen de hasta 10 letras ("FERNANDO VELASCO" →
  "FERNANDO"). Probado con el corte 32 (37 operaciones, 16 de ellas con 4 operarios): una hoja.
- 2026-12-03: en la hoja de operaciones, la **curva de tallas** (talla y prendas, corte + plus) va
  arriba a la derecha, debajo de "576 prendas · …".
