# Cortes del catálogo de producción

> **Estado:** implementado y verificado el 2026-10-24. **Corrido con los datos reales el 2026-11-20**:
> registrados 25, 26, 27, 28 y 29 como históricos y 28-1, 30, 31 y 32 abiertos (ver §6).

---

## 1. Para qué

El dueño anotó sus cortes en el catálogo local (`C:\CATALOGO PRODUCCION\_CORTES\corte NN.json`), numerados:
25, 26, 27, 28, 28-1, 29, 30, 31 y 32. Se registran en el sistema **con el mismo número**, para que costos,
stock, surtido, requerimiento y el historial los vean.

## 2. Decisiones del dueño (2026-10-24)

1. **Terminados (25–29) como históricos; en producción (30, 31, 32, 28-1) como cortes normales.**
   - **Histórico:** ya se pagó por Excel. Queda **cerrado**, sin asignaciones ni servicio de corte, en
     depósito, y **no genera ningún pago**: el sistema le rechaza envíos, procesos y asignaciones
     (`CORTE_HISTORICO`). Sí cuenta para costos y descuenta su material del stock. No aparece en el
     tablero de dinero (ya se vendió por fuera: si no, inventaría plata en depósito).
   - **Normal:** abierto, con el snapshot de su modelo, para asignar operarios y pagar desde el sistema.
     Queda como corte **interno** (servicio de corte): si el corte ya se pagó afuera, se marca externo en
     su tarjeta de servicio de corte.
2. **Los modelos los carga el dueño.** El corte encuentra su modelo por la **ficha de costo** con el
   código del modelo del catálogo, vinculada a un modelo de Taller · Pagos (Costos → Fichas).
3. **Sub-número:** "28-1" es una parte del corte 28. El corte guarda `codigo` + `subcodigo` (0 = sin
   parte), únicos juntos, y se muestra como texto ("23", "28-1") en todo el sistema. Al crear o corregir
   un corte se puede escribir "28-1".
4. **Qué se copia:** fecha, curva por talla, tela (proveedor y color), ancho (el catálogo lo anota en m
   o en cm), tizado (largo y prendas por capa), rollos y empalme, y **dónde está** según la última etapa
   o envío con lugar (cortado → mesa, costura, lavado → lavandería, empaque; el bordado no tiene lugar
   propio). Los históricos quedan en depósito, cerrados en la fecha de esa etapa. **No** se copia quién
   tendió o cortó ni los envíos: generan pagos y se registran a mano si corresponde.

## 3. Código

- `shared/src/codigoCorte.ts`: `textoCodigoCorte` y `leerCodigoCorte` ("28-1" ⇄ 28 / 1).
- `Corte.subcodigo`, `Corte.historico`; índice único `(codigo, subcodigo)`.
- `server/src/modules/cortes/catalogo.ts`: `leerCorteCatalogo` (puro) e `importarCorteCatalogo`
  (crear → abrir → marcar histórico o dónde está). Un corte que ya existe no se toca.
- `server/prisma/importar-cortes-catalogo.ts`: corre el importador sobre la carpeta.

## 4. Tests (`server/tests/cortes-catalogo.test.ts`)

CAT-1 código con parte · CAT-2/3 lectura del JSON (curva, tela, ancho m/cm, tizado, rollos, dónde está) ·
CAT-4 histórico cerrado sin pagos (envío y asignación rechazados) · CAT-5 parte abierta · CAT-6 no se
registra dos veces ni sin modelo · CAT-7 número con parte único y editable.

## 5. Cómo correrlo con los datos reales

1. Cargar los modelos 25–32 en Modelos (o desde una plantilla) y vincular cada ficha 25–32 a su modelo
   (Costos → Fichas → "Vinculada a un modelo"). El 28-1 usa la ficha 28.
2. Copiar la carpeta al contenedor y correr:

```bash
docker cp "C:/CATALOGO PRODUCCION/_CORTES" taller-server:/tmp/cortes-catalogo
docker exec -w /app/server taller-server npx tsx prisma/importar-cortes-catalogo.ts /tmp/cortes-catalogo --historicos=25,26,27,28,29
```

Prueba en seco del 2026-10-24 sobre los datos reales: los 9 archivos se leen bien y ninguno se registró
(ninguna ficha vinculada todavía).

## 6. Registro real (2026-11-20)

El dueño cargó los modelos 25–32 y vinculó las fichas. Respaldo previo:
`backups/taller_pagos_antes_registro_cortes_2026-11-20.dump`.

| COD | Estado | Dónde está | Prendas |
|---|---|---|---|
| 25, 26, 27, 28, 29 | histórico, cerrado | depósito | 660 / 594 / 392 / 840 / 1000 |
| 28-1 | abierto | mesa | 96 |
| 30 | abierto | lavandería | 1010 |
| 31 | abierto | costura | 1690 |
| 32 | abierto | mesa | 576 |

Sin asignaciones, trabajos del servicio de corte ni envíos: nada generó pagos. El **corte 33** (nuevo en el
catálogo, 31/10) quedó esperando: no tiene ficha 33. Se registra volviendo a correr el comando de §5
cuando exista su ficha vinculada.
