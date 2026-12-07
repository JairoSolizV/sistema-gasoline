# CLAUDE.md — Sistema de Pagos del Taller de Confección (Fase 1)

> Este archivo es el contexto permanente para el agente. **Léelo completo antes de escribir código** y, sobre todo, lee los documentos de `/docs` referenciados abajo: contienen las reglas de negocio que no puedes inventar.

---

## 0. Antes de empezar: lee estos documentos (en este orden)

Están en `/docs`. Son la fuente de verdad; ante cualquier duda, mandan ellos, no tus suposiciones.

1. `docs/CONTEXTO_NEGOCIO_TALLER.md` — qué es el negocio y todas las reglas.
2. `docs/FLUJO_SISTEMA_TALLER.md` — pantallas, navegación y flujos paso a paso.
3. `docs/MODELO_DATOS_TALLER.md` — entidades, relaciones y esquema Prisma sugerido.
4. `docs/CRITERIOS_ACEPTACION_TALLER.md` — casos numéricos que tu implementación debe pasar.
5. `docs/seed_datos_taller.json` — datos reales del taller (ya validados) para poblar la BD.
6. El mockup de Claude Design — respeta su estructura visual y de pantallas.

Si algo en el código contradice estos documentos, el documento gana.

---

## 1. Qué es esto (en una frase)

Panel web **administrativo** para un taller de confección en Bolivia que calcula cuánto pagar a cada operario según lo que costuró, y consolida esos pagos por semana y mes cruzándolos con anticipos. Moneda: **Bolivianos (Bs)**, siempre **2 decimales**.

---

## 2. Alcance: qué SÍ y qué NO construir

**SÍ (Fase 1):** operarios, modelos con versiones y tarifas, cortes, asignación de trabajo (por grupo o por operación, dividida hasta en 4 operarios), anticipos, consolidado semanal/mensual con saldos y arrastre, cierre de mes, rendición de cuentas filtrada por operario, configuración. **Ampliación (2026-10-01):** roles de operario y servicio de corte interno pagado — búsqueda, moldes, trazado, doblado, corte y clasificación — según `docs/PLAN_SERVICIO_CORTE.md`. **Ampliación (2026-10-21):** ayudantes con sueldo semanal fijo, asistencia diaria y operaciones de empaque (pagadas por prenda, aparte de la costura) según `docs/PLAN_AYUDANTES.md`. **Ampliación (2026-10-22):** cuentas de pago separadas por tipo de trabajo (cada una con su saldo y arrastre; el anticipo se carga a una cuenta) y servicios de proveedores externos (serigrafía, láser, bordado, lavandería), pagados por prenda al devolver, según `docs/PLAN_CUENTAS_SEPARADAS.md`. **Ampliación (2026-10-22):** módulo **Costos** de producción (insumos y compras, ficha de costo por modelo con precio de venta; luego costo real del corte, proyección y costos fijos del taller por prenda), solo de consulta — no toca pagos — según `docs/PLAN_COSTOS.md`. **Ampliación (2026-10-23):** **tablero de dinero** (pedidos de clientes, despachos, cobros, compras a crédito y pagos a proveedores; dónde está la plata en cada etapa del producto y el resultado del mes), tampoco toca pagos, según `docs/PLAN_TABLERO_DINERO.md`. **Ampliación (2026-10-23):** **caja** (efectivo y banco, gastos clasificados por categoría, arqueo; lo ya registrado entra solo), sin tocar pagos, según `docs/PLAN_CAJA.md`. También inventarios (materia prima, insumos con kárdex y producto terminado), cuentas por pagar y catálogo de productos con foto (`docs/PLAN_TABLERO_DINERO.md`, `docs/PLAN_COSTOS.md`). **Ampliación (2026-10-23):** **dólares** — precio fijo de la docena en $us, despachos y cobros en $us con el tipo de cambio de cada día, deuda con proveedores por moneda y caja de dólares con cambio a Bs, sin tocar pagos, según `docs/PLAN_DOLARES.md`. **Ampliación (2026-10-23):** **surtido por colores para la lavandería** — reparto del corte entre colores de lavado por talla y docenas, hoja imprimible y un envío a lavandería por color, sin tocar pagos, según `docs/PLAN_SURTIDO.md`. **Ampliación (2026-10-23):** **requerimiento de insumos** del corte — cierres por talla, hilos por máquina, talla tejida y empaque de la ficha, en envases completos y descontando el inventario — solo consulta, según `docs/PLAN_REQUERIMIENTO.md`. **Ampliación (2026-10-24):** **cortes del catálogo de producción** con su mismo número (incluye sub-número, ej. 28-1); los ya pagados por fuera entran como **históricos** (cerrados, no generan pagos), según `docs/PLAN_CORTES_CATALOGO.md`. **Ampliación (2026-11-26):** **usuarios con permisos por sección** (los crea el administrador; "ver" o "ver y cargar" por sección del menú, bloqueado en el servidor; liquidar el mes, configuración y usuarios solo del administrador), registro de actividad y **recepción de insumos y telas sin precio** para el almacén, según `docs/PLAN_USUARIOS.md`. **Ampliación (2026-11-27):** **descargar en PDF** toda hoja imprimible (el servidor la imprime con Chromium), según `docs/PLAN_PDF.md`. **Ampliación (2026-12-07):** **cuaderno diario** de mano de obra (lo que cada operario hizo cada día arma el corte), **turno noche** pagado a CT + extra por pieza en su propia cuenta, **rendimiento** semanal por operario y **hoja semanal de gastos** con la cuenta de la familia aparte, según `docs/PLAN_CUADERNO_DIARIO.md`.

**NO (no lo construyas todavía, aunque parezca útil):**
- Rol operario / login de operarios / app móvil (es Fase 2).
- Importar/exportar cortes desde Excel (Fase 2).
- Gestión de alimentación u otros costos del taller más allá de los costos fijos del módulo Costos (`docs/PLAN_COSTOS.md` §7c).
- Login de operarios / roles complejos (jerarquías, permisos por registro). Los usuarios del panel tienen permisos simples por sección (`docs/PLAN_USUARIOS.md`); el administrador sigue siendo uno solo.

Si crees que algo fuera de alcance es necesario, **pregunta antes** de construirlo.

---

## 3. Stack

- **Backend:** Node.js + Express + **Prisma** + **PostgreSQL**.
- **Frontend:** React (Vite) + Tailwind CSS + **TanStack Query** (estado de servidor) + React Router.
- **Lenguaje:** **TypeScript** en backend y frontend. Es un sistema de cálculo de dinero; el tipado reduce errores. (Si el mockup vino en JS, migrá los componentes a TS.)
- **Auth Fase 1:** un único admin. JWT simple o sesión básica; no te compliques.
- **Ejecución:** **100% local** por ahora (mismo wifi del taller). No configures despliegue en la nube en esta fase.

Usa versiones estables actuales de cada paquete. Verifica en la documentación oficial si dudas de una API.

---

## 4. Estructura de carpetas sugerida

```
/docs                      # los 5 documentos + seed (NO los modifiques sin avisar)
/server
  /prisma/schema.prisma    # basado en el Anexo B del modelo de datos
  /prisma/seed.ts          # carga docs/seed_datos_taller.json
  /src
    /modules               # una carpeta por dominio: operarios, modelos, cortes, anticipos, liquidacion
    /lib/money.ts          # utilidades de dinero y redondeo (ver sección 6)
    /lib/calculo.ts        # lógica de pago/saldo (el corazón; con tests)
    app.ts / server.ts
  /tests                   # tests que reflejan docs/CRITERIOS_ACEPTACION_TALLER.md
/client
  /src
    /pages                 # una por sección del menú (Inicio, Operarios, Modelos, Cortes, ...)
    /components
    /api                   # hooks de TanStack Query contra el backend
```

---

## 5. Orden de construcción (rebanadas verticales)

No hagas "todo el backend y luego todo el frontend". Construí **una funcionalidad completa de punta a punta** (BD → API → UI → test) y luego la siguiente. Orden sugerido:

1. **Base:** Prisma schema + migración + seed cargando el JSON.
2. **Operarios** (CRUD + baja lógica).
3. **Modelos y versiones** (catálogo, suma de CT, versionar).
4. **Cortes + Asignación** (la pantalla estrella; incluye snapshot y validación de suma exacta). ← lo más importante y riesgoso.
5. **Anticipos.**
6. **Liquidación / Consolidado** (ganado por período, saldo, arrastre, cierre de mes).
7. **Rendición de cuentas** (vista filtrada por operario).
8. **Dashboard + Configuración.**

Al terminar cada rebanada, corré los criterios de aceptación relevantes antes de seguir.

---

## 6. Reglas que NO se pueden violar (invariantes)

Estas son fuente de errores de pago reales. Trátalas como sagradas:

1. **Suma exacta por operación.** La suma de piezas asignadas a una operación **debe ser exactamente** la cantidad del corte. Una operación con suma distinta queda `parcial` y **bloquea el cierre del corte**. (CA-3.2 a CA-3.4) Solo las operaciones de **costura** bloquean el cierre; el **empaque** no (se hace después de lavandería, `docs/PLAN_AYUDANTES.md` §7).
2. **Snapshot inmutable.** Al crear un corte, **copia** las operaciones y su `ct` a `CorteOperacion`. Editar tarifas de una versión **no** debe alterar cortes ya creados. (CA-1.4)
3. **El PLUS se paga.** `cantidad_total = Σ corte_por_talla + Σ plus_por_talla`. (CA-2.2)
4. **Versionar conserva el original.** Nueva versión = copia; la anterior queda intacta. (CA-1.3)
5. **Costura: ganado solo de cortes cerrados**, agrupados por `fecha_cierre`. Un corte a medias no paga costura (aunque el cuaderno diario anote la fecha de cada día). (CA-5.2, CA-5.7) Lo cosido en **turno noche** se gana en la **fecha de esa noche** a CT + extra por pieza, nunca en un mes ya liquidado. El **servicio de corte interno** (búsqueda, trazado, doblado, corte, clasificación) y los **moldes** se ganan en la **fecha de cada trabajo**, aunque el corte siga abierto; nunca en un mes ya liquidado. El **empaque** es un servicio que se hace cuando vuelve la lavandería: se asigna aunque el corte esté cerrado y se gana en la **fecha de cada empaque** (las asignaciones viejas sin fecha, por `fecha_cierre`); nunca en un mes ya liquidado. El **sueldo de los ayudantes** se gana por **fecha de asistencia**: Σ (sueldo semanal × minutos pagados) ÷ 3240, redondeado una vez por mes y repartido por semana y día con el mayor resto (una semana completa paga exacto su sueldo); el **cierre de mes exige la asistencia completa**. Cada tipo de trabajo se acumula en **su propia cuenta** (moldes, servicio de corte, operaciones, turno noche, serigrafía, láser, bordado, lavandería, empaque, sueldo); **las cuentas nunca se suman ni se compensan entre sí**. (`docs/PLAN_SERVICIO_CORTE.md`, `docs/PLAN_AYUDANTES.md`, `docs/PLAN_CUENTAS_SEPARADAS.md`, `docs/PLAN_CUADERNO_DIARIO.md`)
6. **Saldo = saldo_entrada + ganado − anticipos, por operario y por cuenta.** Cada anticipo se carga a una cuenta y solo descuenta de ella. Se arrastra semana a semana dentro de la misma cuenta; el negativo también se arrastra (y no se cubre con otra cuenta). Un solo cierre de mes liquida todas las cuentas y deja cada saldo en 0 salvo la excepción `arrastra_saldo`, que es por cuenta. (CA-5.3 a CA-6.3, `docs/PLAN_CUENTAS_SEPARADAS.md`)
7. **Maestro externo** = tarifa base + diferencial (0.10 por defecto, editable). El diferencial se guarda en la asignación. (CA-4.1 a CA-4.3)
8. **Privacidad.** La vista/endpoint de un operario devuelve **solo** sus datos; verifica que el payload no filtre a otros. (CA-7.1, CA-7.2)
9. **Máximo 4 operarios por operación.** (CA-3.5; eran 3, el dueño lo subió a 4 el 2026-11-30)
10. **Baja de operario = lógica** (`activo=false`). Borrado físico solo de un operario **ya de baja y sin historial** (sin asignaciones, anticipos, liquidaciones, trabajos del servicio de corte, pagos de moldes, días de asistencia ni modelos donde figure como buscador); con historial se conserva siempre. (CA-8.2)

---

## 7. Manejo de dinero (importante)

- Nunca sumes montos con floats "a lo bruto". Usa **enteros en centavos** o una librería decimal (ej. `decimal.js`), y redondeá **una sola vez** al fijar cada `total`, con una regla consistente (half-up a 2 decimales).
- Persistí montos como `Decimal(10,2)` (Prisma) y cuidá la conversión Decimal↔número en la frontera con JS.
- La suma de los totales por operario de un corte debe cuadrar con `cantidad × costo_por_prenda` **sin descuadres de centavos**. (CA-8.1)

---

## 8. Testing

- Traducí `docs/CRITERIOS_ACEPTACION_TALLER.md` a tests automatizados, priorizando los grupos 3 (asignación), 5 (saldos) y 6 (cierre).
- Usá `docs/seed_datos_taller.json` como fixture: varios números salen directo de ahí (8.10, 5.97, 7.68, 6.29, 7.18; 372; 234; −256.40).
- Cada rebanada vertical entrega con sus tests en verde.

---

## 9. Cómo levantar (documentar en README a medida que se crea)

Objetivo: que el dueño levante todo en su máquina del taller con pasos mínimos.
- `server`: variables en `.env` (`DATABASE_URL` a un Postgres local), `prisma migrate dev`, `prisma db seed`, `npm run dev`.
- `client`: `npm run dev`, apuntando a la API local.
- Las demás máquinas del taller acceden por la IP local del equipo servidor.
Mantené este apartado actualizado en el `README.md` real.

---

## 10. Estilo de trabajo con el dueño

- El dueño es estudiante de ingeniería de sistemas: podés ser técnico, pero **explicá las decisiones no obvias** (sobre todo las de la sección 6).
- Ante ambigüedad de negocio, **preguntá** en vez de asumir; los documentos de `/docs` cubren casi todo.
- No sobre-construyas. Fase 1 chica, correcta y verificable vale más que una grande a medias.
