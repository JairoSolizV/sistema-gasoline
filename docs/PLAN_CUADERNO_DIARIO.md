# Cuaderno diario de mano de obra, turno noche, rendimiento y hoja semanal de gastos

> **Estado:** aprobado el 2026-12-07 (respuestas del dueño, §2). Amplía el alcance (CLAUDE.md §2).
> Cambia **cómo se cargan** las asignaciones de costura (desde el cuaderno, por día) y agrega una
> cuenta de pago nueva, **Turno noche**. La hoja de gastos es solo de consulta (no toca pagos).

## 1. Qué resuelve

El taller lleva un **cuaderno diario de mano de obra por operaciones**: cada día se anota qué operación
hizo cada operario y cuántas piezas. Además hay **turno noche**: costureros que vienen de noche a hacer
extras y adelantan operaciones. Los anticipos se dan los **sábados** (y entre semana si hay una
emergencia), y todos los días se compran insumos y se gasta en el taller y en la casa.

El dueño quiere:
1. Pasar el cuaderno al sistema **una sola vez** y que con eso se arme la asignación del corte.
2. Un **reporte de mano de obra por operario** (qué hizo cada día, cuántas piezas, cuánto ganó) para ver
   el **rendimiento**; más adelante con los **tiempos (segundos) por operación** para saber cuántos
   operarios necesita para una producción, y tener el próximo corte listo para que no haya tiempo muerto.
3. Una **hoja semanal en vertical** de compras y gastos: compras, gastos y costos del taller, servicios
   básicos, mantenimiento de máquinas, adelantos, y **aparte** lo de la familia (alimentación de la casa
   y otros), que **no es costo** del taller.

## 2. Decisiones del dueño (2026-12-07)

1. **El cuaderno arma el corte.** Se anota en el cuaderno (día, turno, operario, corte, operación,
   cantidad) y el sistema lo suma en la asignación del corte. La **costura de día** se sigue pagando
   **al cerrar el corte** (cuenta Operaciones), como siempre.
2. **Turno noche se paga distinto:** CT de la operación **+ un extra fijo por pieza** (editable en
   Configuración; arranca en Bs 0.10, como el maestro externo).
3. **Lo de la noche se gana en la fecha de esa noche**, aunque el corte siga abierto, en una **cuenta
   aparte, «Turno noche»**, con su propio saldo y arrastre (no se mezcla con Operaciones).
4. **Familia: cuenta aparte, no es costo.** La comida del personal del taller sigue siendo costo.
5. **La comida se anota por separado** (taller o familia): lo del taller cuenta entero como costo y lo
   de la familia va a su cuenta. Se deja de usar el 67 % (el dueño cambia el % de «Comida» a 100 % en
   Costos fijos cuando empiece a separar: el % no tiene historial y cambiarlo antes alteraría los
   meses pasados).
6. **Hoja de gastos por semana (lunes a sábado)**, con los adelantos del sábado.

## 3. Reglas

### Cuaderno diario (asignaciones con día y turno)

- Cada anotación del cuaderno **es una asignación** con `fecha` (el día) y `turno` (día | noche). Las
  asignaciones cargadas desde el corte (como hasta ahora) tienen `turno = null` y siguen funcionando.
- Las invariantes del corte valen sobre **todas** las filas de la operación (del cuaderno y del corte):
  suma exacta para cerrar (CA-3.2–3.4), **máximo 4 operarios distintos** por operación (un mismo
  operario puede tener varias anotaciones de distintos días), tallas sin repetirse.
- El cuaderno **no deja pasarse** de la cantidad del corte: si la operación tiene 576 prendas y ya
  hay 500 anotadas, se pueden anotar hasta 76 (así se atajan los errores de tipeo).
- No se anota en el futuro. Costura (día o noche) solo en cortes **abiertos**; empaque también en
  cortes cerrados (no históricos), como en el corte.
- En la pantalla del corte las filas del cuaderno se ven **de solo lectura** («del cuaderno»): se
  corrigen en el cuaderno. Guardar una operación en el corte reemplaza solo sus filas sin turno.

### Qué cuenta gana cada fila

| Fila | Cuenta | Cuándo se gana |
|---|---|---|
| Costura, turno día o sin turno | Operaciones | al cerrar el corte (`fechaCierre`) |
| Empaque, turno día o sin turno | Empaque | su `fecha` (sin fecha: al cerrar el corte) |
| **Turno noche** (costura o empaque) | **Turno noche** | la `fecha` de esa noche |

- Noche: `tarifa = CT + extra noche` (+ diferencial si es maestro externo). El extra se **guarda en la
  fila** (`diferencial`), así cambiar el extra en Configuración no altera lo ya anotado.
- Nada que se gane por fecha (noche, empaque) se puede anotar, cambiar ni borrar en un **mes ya
  liquidado**.
- El costo del corte sigue siendo `cantidad × CT`; el extra de noche se informa aparte en el corte.

### Rendimiento por operario

- Por **semana (lunes a sábado)**: por operario y por día, piezas y Bs ganados (al CT de cada fila),
  día y noche por separado; y el detalle de qué operación de qué corte hizo cada día (frecuencia y
  secuencia de las operaciones).
- **Minutos estándar** = Σ piezas × segundos por prenda de la operación (los del catálogo, congelados
  en el corte) ÷ 60. Si una operación no tiene tiempo, se avisa («sin tiempo») y no suma minutos.
  **Rendimiento** = minutos estándar ÷ minutos de la jornada (540 min de lunes a sábado, la misma
  jornada que usa la asistencia: 3240 min por semana). Solo informativo: no toca pagos.
- Hoja imprimible y en PDF (vertical).

### Hoja semanal de gastos (vertical)

- Semana de **lunes a sábado** (el domingo cae en la semana que termina el sábado anterior). Sale
  de lo que ya está en Caja (compras al contado, compras de costos fijos, anticipos, movimientos a mano)
  más las **compras a crédito** de insumos (marcadas «a crédito: no salió plata»).
- Secciones: **Compras de tela e insumos** · **Gastos y costos del taller** (transporte, impuestos,
  banco, servicios externos, otros) · **Servicios básicos** · **Mantenimiento de máquinas** ·
  **Alimentación del taller** · **Adelantos a operarios** · **Familia** (alimentación de la casa,
  retiros para la casa y otros). Cada sección con su total; al pie, total del taller y total de la
  familia por separado (no se suman).
- Las categorías de Caja tienen una marca **«de la familia»**: «Retiros para la casa» y la nueva
  «Alimentación de la familia» la traen puesta; cualquier categoría nueva puede marcarse.

## 4. Datos nuevos

```
enum Turno { dia noche }
Asignacion  + turno Turno?          // null = cargada desde el corte; día/noche = del cuaderno
                                    // fecha: el día anotado (cuaderno y empaque)
enum Cuenta + turno_noche
Configuracion + extraNoche Int @default(10)   // centavos por pieza
CategoriaCaja + familia Boolean @default(false)
```

## 5. Rebanadas

1. **Cuaderno diario + turno noche + cuenta Turno noche** (API, pantalla «Cuaderno diario», corte de
   solo lectura para esas filas, liquidación, rendición, inicio, anticipos, configuración; tests).
2. **Rendimiento por operario** (semana, por día, minutos estándar; hoja vertical).
3. **Hoja semanal de gastos** con la cuenta de la familia (categorías con marca, hoja vertical).

## 6. Bitácora

- **2026-12-07 — Propuesta y respuestas** (§2).
- **2026-12-07 — Implementado y desplegado** (migración `20261207100000_cuaderno_diario`; respaldo previo
  `backups/taller_pagos_antes_cuaderno_2026-12-07.sql`).
  - Rebanada 1: cada anotación del cuaderno es una `Asignacion` con `fecha` y `turno` (`dia`/`noche`);
    las del editor del corte quedan con `turno = null` y el editor solo reemplaza esas. Las invariantes
    (suma ≤ cantidad del corte, máximo 4 operarios, tallas sin repetir) valen sobre todas las filas de la
    operación. Noche = CT + `extraNoche` (Configuración, Bs 0.10 por defecto) guardado como diferencial,
    ganado en su fecha en la cuenta **Turno noche**; costura de día sigue ganándose al cerrar el corte;
    lo que se gana por fecha no se toca en un mes liquidado. Pantalla «Cuaderno diario» (sección de
    permisos `cuaderno`), filas de solo lectura en el corte, Rendición con «🌙 Turno noche».
  - Rebanada 2: «Rendimiento de la semana» (`GET /cuaderno/rendimiento`): piezas y Bs por día y turno,
    minutos estándar (piezas × segundos de la operación), rendimiento = minutos de día ÷ (días × 540),
    detalle por operario y avance de cada corte por día. Hoja vertical (oficio / medio oficio).
  - Rebanada 3: «Hoja semanal de gastos» (`GET /caja/semana`, Caja → 🧾): egresos de lunes a sábado (y
    domingo si hubo) por sección; compras a crédito anotadas entre paréntesis sin sumar; categorías con
    marca `familia` («Retiros para la casa» y la nueva «Alimentación de la familia») en su propio total.
    La marca se cambia en Caja → Categorías (propias, Comida y Retiros).
  - Tests: `tests/cuaderno.test.ts`, `tests/caja-semana.test.ts`; 486 en verde. Verificado en el
    navegador con una copia aislada de la base.
- **2026-12-07 — Cuaderno de gastos (§3b)**: el dueño pidió anotar compras y gastos como en el cuaderno de
  papel, "de fácil acceso, rápido y simple". Pantalla «Cuaderno de gastos» (`/caja/diario`, permiso
  `caja`; `GET /caja/dia`): se elige el día, se toca qué fue (tela o insumos · gasto del taller ·
  servicios básicos · máquinas · comida del taller · familia), detalle, monto y efectivo/banco. Los
  gastos quedan como movimientos de caja con su categoría; tela e insumos abre el formulario de Compras
  (entra al inventario y, a crédito, a lo que se debe). Lista del día por sección con borrar (a mano y
  compras) y totales del taller y de la familia. Los dos cuadernos van arriba del menú, en «Cuadernos
  del día»; el de producción pasa a llamarse «Cuaderno de operaciones». 487 tests en verde.
