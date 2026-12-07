# Ayudantes con sueldo semanal, asistencia y operaciones de empaque

> **Estado:** aprobado el 2026-10-01. **Completo:** las 4 rebanadas (rol + sueldo, asistencia, empaque,
> liquidación) implementadas y verificadas el 2026-10-22.
> **Amplía el alcance** (CLAUDE.md §2): hasta ahora solo se pagaba por operación. Ya actualizados
> `CLAUDE.md` (alcance e invariantes 5 y 10) y `CONTEXTO_NEGOCIO_TALLER.md`.
> Corrige `PLAN_SERVICIO_CORTE.md` §2.14: el **empaque** no es un proveedor externo; lo hacen
> ayudantes del taller.

---

## 1. Qué resuelve

Los ayudantes cobran un **sueldo fijo semanal** (ej. Bs 400, 500, 600) que se ajusta mes a mes, se
**descuenta por hora** lo no trabajado (faltas, atrasos, salidas) y además ganan **por operaciones**
(empaque o costura) cuando las hacen de noche, en horas extra o en vez de su trabajo de horario. Piden
anticipo cada sábado y se liquidan a fin de mes con todos.

## 2. Decisiones del dueño

1. **Semana laboral: lunes a sábado (6 días).** El sábado es medio día (8–12) pero **se paga completo**.
   Domingo no se trabaja ni se paga.
2. **Valor del día = sueldo semanal ÷ 6.** Ej. 400 ÷ 6 = Bs 66.67.
3. **Valor de la hora = valor del día ÷ 9, siempre** (la jornada de lunes a viernes es 8–12 y 14–19 = 9 h).
   Ej. 66.67 ÷ 9 = Bs 7.41. Faltar el sábado entero descuenta el día completo; llegar tarde el sábado se
   descuenta a ese mismo valor hora.
4. **Atrasos y salidas antes de hora se descuentan por minutos exactos.** Llegó 8:20 → 20 min =
   20/60 de hora (Bs 2.47 con la hora a 7.41).
5. **Feriados se pagan** aunque no se trabaje.
6. **"Se ajusta cada mes"** = las dos cosas: el sueldo semanal puede cambiar (ej. 400 → 450 desde el
   1.º del mes) y el cuadre final (descuentos, anticipos, saldo) se hace al **cierre de mes**.
7. **Anticipo cada sábado** (módulo Anticipos, sin cambios) y **cierre a fin de mes** (Liquidación).
8. **Día mixto por horas:** si en horario normal hace operaciones, se anotan esas horas: **no cobra
   sueldo por ellas** y cobra las operaciones. Un día entero en operaciones = 0 de sueldo ese día.
9. **Horas extra no se pagan por hora**: solo las operaciones que haga en ese tiempo.
10. **Operaciones de empaque por prenda del corte**, como la costura: van en el modelo (deshilachado,
    pegado de botón / remache / cuero, etiquetado, embolsado, surtido, embalado en sacos…), se copian al
    corte y se asignan con suma exacta. **Se muestran separadas de la costura** (costo y pago).
11. **Ayudantes hacen las dos cosas:** pueden recibir operaciones de **costura y de empaque**; los
    costureros también pueden recibir empaque.
12. **Asistencia diaria**: se marca cada día de cada ayudante.

## 3. Cómo se calcula el sueldo (sin descuadres de centavos)

Cada día marcado vale **minutos pagados** de un total de **540** (9 h):

| Día | Minutos pagados |
|---|---|
| Trabajó normal (incluye el sábado de medio día) | 540 |
| Feriado | 540 |
| Faltó | 0 |
| Atraso / salida antes / horas en operaciones | 540 − esos minutos |

`sueldo del mes = Σ (sueldo semanal vigente ese día × minutos pagados) ÷ (6 × 540)`, **redondeado una
sola vez** por operario y mes (half-up, CLAUDE.md §7). Para mostrar cada semana/día ese total se reparte
con el método del mayor resto, así **las semanas suman exactamente el mes** y una semana completa paga
exactamente su sueldo (6 × 66.67 nunca da 400.02).

Ejemplos (sueldo Bs 400):
- Semana completa → **Bs 400.00**.
- Faltó el miércoles → 5 días → **Bs 333.33**.
- Llegó 8:20 el lunes (20 min) → 400 − 400 × 20 / 3240 = **Bs 397.53**.
- El jueves a la tarde (5 h) hizo operaciones → descuenta 5 h de sueldo (**Bs 37.04**) y cobra las
  operaciones aparte.

Un ayudante solo cobra sueldo entre su fecha de ingreso y su fecha de baja. Si el sueldo cambia a mitad de
mes, cada día usa el sueldo vigente ese día.

## 4. Modelo de datos

```
enum RolOperario   + ayudante
enum EstadoAsistencia { trabajo  falta  feriado }

SueldoAyudante   id, operarioId, montoSemanal Int (centavos), vigenteDesde Date
                 // historial: el vigente para un día es el último con vigenteDesde ≤ ese día

Asistencia       id, operarioId, fecha Date (@@unique operarioId+fecha),
                 estado EstadoAsistencia,
                 minutosDescontados Int  // atrasos y salidas antes de hora
                 minutosOperaciones Int  // horas de horario dedicadas a operaciones
                 nota String?

Operacion / CorteOperacion / PlantillaOperacion   + esEmpaque Boolean @default(false)

Liquidacion      + ganadoEmpaque Int, + ganadoSueldo Int   // desglose persistido al cerrar
```

## 5. Reglas que valida la API (y sus tests)

| Regla | Ejemplo / test |
|---|---|
| Sueldo exacto por semana completa | 6 días × 400 → 400.00, no 400.02 |
| Falta / atraso / horas en operaciones | 333.33 · 397.53 · −37.04 (§3) |
| Feriado pagado | feriado + 5 días = 400.00 |
| Cambio de sueldo a mitad de mes | días antes a 400, días después a 450 |
| Minutos válidos | descontados + operaciones ≤ 540; falta/feriado con 0 minutos |
| Solo días de lunes a sábado, dentro de ingreso/baja, rol ayudante | domingo → 400 |
| Asistencia en mes liquidado bloqueada | MES_LIQUIDADO, igual que anticipos |
| **Cierre de mes exige la asistencia completa** de cada ayudante (todos sus lunes–sábado del mes) | falta marcar el 14 → no cierra y dice qué días |
| Empaque separado de costura | el corte muestra costo de costura y de empaque; la liquidación, columnas separadas |
| Costura y empaque se asignan a costureros o ayudantes | ayudante en costura → OK |
| Privacidad (CA-7) | la rendición del ayudante solo trae su sueldo, días y operaciones |

## 6. Pantallas

- **Operarios:** rol **Ayudante**; en su ficha, el **sueldo semanal** con su historial ("desde
  01/10/2026: Bs 400").
- **Asistencia** (menú nuevo): grilla semanal **ayudantes × lunes–sábado**. Cada celda: ✓ trabajó / F
  faltó / Fer feriado, y minutos de atraso y de operaciones. Botón **"Marcar todos presentes"** para el
  día, y el sueldo de la semana calculado en vivo para cada ayudante.
- **Modelos / Plantillas:** casilla **"Empaque"** por operación (o para todo un grupo, ej. EMPAQUE).
- **Corte:** las operaciones de empaque se asignan igual; costos **Costura · Empaque · Servicio de
  corte · Total**.
- **Liquidación:** columnas **Sueldo · Costura · Empaque · Servicio de corte · Moldes · Ganado**.
- **Rendición:** sección **Sueldo** (días trabajados, faltas, minutos descontados, monto) y sección
  **Empaque**, separadas.

## 7. Cuándo se gana cada cosa

- **Sueldo:** en el **día trabajado** (por fecha de asistencia).
- **Costura:** como hoy, al **cerrar el corte** (`fechaCierre`).
- **Empaque** (cambio del 2026-12-03): es un **servicio** que se hace cuando las prendas **vuelven de
  lavandería**, así que **no frena el cierre del corte** (el corte se cierra solo con la costura) y se
  asigna aunque el corte ya esté cerrado. Cada asignación de empaque guarda su **fecha** (el día en que
  se hizo) y se gana **en esa fecha**. Si hay prendas en lavandería sin devolver, la pantalla avisa pero
  deja cargar. Una asignación de empaque de un mes ya liquidado no se puede cambiar ni agregar en ese
  mes. Las asignaciones viejas sin fecha (antes del cambio) se siguen ganando por `fechaCierre`.
  Ojo: el ayudante que hizo empaque en horario deja de cobrar esas horas de sueldo **ese día**.
- **Servicio de corte y moldes:** sin cambios (fecha del trabajo).

## 8. Orden de construcción (rebanadas, cada una con sus tests)

1. **Rol ayudante + sueldo semanal** (ficha e historial).
2. **Asistencia diaria** + cálculo del sueldo (dominio puro con los ejemplos de §3).
3. **Empaque:** marca en operaciones (modelo, plantilla, snapshot del corte) y costos separados.
4. **Liquidación, rendición e inicio** con Sueldo y Empaque; cierre exige asistencia completa.

## 9. Bitácora

- **2026-10-01 — Rebanada 1 (rol ayudante + sueldo).** Rol `ayudante` y `SueldoAyudante` (historial
  por `vigenteDesde`, fechas `@db.Date` sin hora; se borra en cascada con el operario porque no es
  historial de pagos). Alta de ayudante exige sueldo semanal (rige desde su ingreso).
  `POST /operarios/:id/sueldos` (misma fecha = reemplaza) y `DELETE /operarios/:id/sueldos/:id`
  (nunca el único; nada desde un mes liquidado). DTO con `sueldos` y `sueldoVigente` (hoy en hora de
  Bolivia, `lib/hoy.ts`). `ROLES_COSTURA` = costurero o ayudante: los ayudantes ya reciben costura.
  UI: campo de sueldo en el alta, historial con sueldos "programados" en la ficha, chip
  "Ayudante · 400.00/sem". Migración `20261001170000_ayudante_sueldo`. 241 tests en verde.
- **2026-10-21 — Rebanada 2 (asistencia).** Cálculo en `shared/sueldo.ts` (puro, compartido con la
  pantalla): `minutosPagados`, `sueldoDelPeriodo` (Σ semanal × minutos ÷ 3240, half-up una vez, en
  enteros) y `repartirSueldo` (mayor resto; las partes suman exacto el total). `Asistencia` (un
  registro por ayudante y día `@db.Date`; es historial: impide eliminar). API `/asistencia`:
  `GET /semana?lunes=`, `PUT` (marcar/corregir), `DELETE ?operarioId&fecha` (desmarcar),
  `POST /presentes` (no pisa lo ya marcado). Reglas: solo ayudantes, lunes a sábado, dentro de
  ingreso/baja (día de Bolivia, `lib/hoy.ts`), con sueldo vigente ese día (`SIN_SUELDO`), minutos ≤ 540
  y en 0 con falta/feriado, nada en mes liquidado. Pantalla **Asistencia** (menú): grilla semanal, "✓
  todos presentes" por día, modal con atajos de operaciones (mañana 4 h / tarde 5 h / día entero) y
  vista previa del sueldo del día. Verificado en navegador: 66.67 + 66.66 + 29.63 = 162.96. El sueldo
  **todavía no entra a la liquidación** (rebanada 4). Migración
  `20261021130000_asistencia_ayudantes`. 314 tests en verde.
- **2026-10-21 — Rebanada 3 (empaque).** Marca `esEmpaque` (default `false`) en `Operacion`,
  `PlantillaOperacion`, `GrupoOperacion` (bloque del catálogo) y `CorteOperacion`. En el corte se
  **congela al abrirlo**, como el CT (CA-1.4): cambiar el modelo después no lo toca; cambiarla dentro
  del corte queda en el historial (campo "Empaque"). En los schemas es opcional **sin default**, así un
  PATCH que solo cambia el CT no la borra. Pasa al copiar versión, duplicar plantilla, cargar plantilla
  o bloque en un modelo nuevo y "Agregar grupo del catálogo". Costos: `costoEmpaquePrenda` (versión) y
  `costoEmpaqueCorte` (corte) son **la parte de empaque** de la mano de obra; `costoTotalCorte` sigue
  siendo costura + empaque (no cambia CA-2.3 ni el cuadre de asignaciones). UI: casilla "Operación de
  empaque" en el modal y columna "Emp." en modelo nuevo, plantilla y bloque; "Marcar grupo como
  empaque" en la versión; etiqueta violeta "empaque"; tarjetas Costura · Empaque · Servicio · Total en
  el corte; la hoja impresa la indica. Los ayudantes ya podían recibir cualquier operación (R1). El
  ganado de empaque **todavía no se separa en la liquidación** (rebanada 4). Migración
  `20261021140000_operacion_empaque`. 322 tests en verde.
- **2026-10-22 — Rebanada 4 (liquidación, rendición e inicio).** El desglose del ganado suma
  `sueldo` (por fecha de asistencia) y `empaque` (asignaciones de operaciones con `esEmpaque`, por
  `fechaCierre`) a costura, servicio de corte y moldes; se persisten en `Liquidacion.ganadoSueldo` y
  `ganadoEmpaque` (la costura sigue siendo el resto). `asistencia/sueldoMes.ts`: el sueldo de cada
  ayudante se redondea **una vez por mes** y se reparte con `repartirSueldoPorSemana` (mayor resto
  primero entre semanas y luego entre días): una semana completa paga exacto Bs 400 (con el reparto
  directo por día salía 400.02) y los centavos del redondeo caen en semanas incompletas, por lo que una
  semana incompleta puede diferir 1 centavo de la vista semanal de Asistencia. **Cierre de mes**:
  `ASISTENCIA_INCOMPLETA` (409) si a un ayudante le falta marcar un lunes–sábado hábil del mes, con
  nombre y días; la asistencia cuenta como movimiento para el orden de cierres. **Rendición**:
  secciones Sueldo (días, faltas, feriados, atrasos, horas en operaciones y monto por día) y Empaque,
  aparte de la costura; consultas filtradas por operario (CA-7). **Inicio**: aviso por ayudante con
  días sin marcar hasta hoy. **Liquidación**: columnas Sueldo · Costura · Empaque · Servicio de corte ·
  Moldes. Verificado en navegador: 16 días completos + 1 falta + 1 día con 5 h 20 min descontados →
  Bs 1093.83. Migración `20261022120000_liquidacion_sueldo_empaque`. 331 tests en verde.
- **2026-12-03 — Empaque como servicio, en su fecha.** Pedido del dueño: el empaque es un servicio como
  lavandería o bordado y se hace después de que vuelve la lavandería. `Asignacion.fecha` (solo empaque;
  migración `20261203110000_empaque_con_fecha`). El cierre del corte solo exige las operaciones de
  costura; el empaque se asigna con el corte abierto o cerrado (no histórico) y se gana en su `fecha`
  (las asignaciones sin fecha siguen por `fechaCierre`). No se puede cambiar el CT ni la marca de
  empaque de una operación con asignaciones en un mes liquidado. Corte: sección **Empaque** aparte,
  después de los servicios externos, con aviso de prendas en lavandería sin devolver y fecha por fila;
  la hoja de operaciones impresa y el acumulado por operario son **solo de costura**. Ficha de costo:
  Empaque pasa al grupo **Servicios**. Rendición: el empaque muestra su fecha. 473 tests en verde.
