# Usuarios con permisos por sección (ampliación 2026-11-26)

> Pedido del dueño: que su esposa cargue modelos, operaciones y anticipos con su propio usuario,
> y que el personal del almacén solo registre los insumos y telas que llegan, **sin ver precios ni
> otras secciones**. Decisiones del dueño: permisos **por sección** (no roles fijos), el almacén
> **sin precios**, y **liquidar el mes solo el administrador**.

## 1. Quién entra

- **Administrador:** usuario `admin` (o vacío) + `ADMIN_PASSWORD` del `.env`. Puede todo. No vive
  en la base: así nunca queda afuera aunque se borre o rompa un usuario.
- **Usuarios:** los crea el administrador en *Sistema → Usuarios* con nombre, usuario (minúsculas,
  sin espacios) y contraseña (mínimo 6, guardada con scrypt y sal propia; nunca en texto).
- **Baja lógica** (`activo=false`): no puede entrar y su token deja de valer al instante (los
  permisos se leen de la base en cada pedido, no del token). **Borrado** solo si está de baja y
  nunca guardó nada; con actividad queda de baja para saber quién hizo qué.

## 2. Permisos

Por cada sección del menú: nada, **ver** (mirar) o **editar** (mirar y cargar/cambiar).
Lista en `shared/src/permisos.ts` (`SECCIONES`). Lo que no tiene no aparece en el menú, la página
muestra "Sin permiso" y el servidor responde **403**.

Solo del administrador, aunque se marque la sección: **liquidar el mes**
(`POST /liquidacion/cerrar-mes`), **cambiar la configuración** (`PATCH /configuracion`) y
**usuarios** (`/usuarios`).

Atajos al crear: *Encargada de producción* (cortes, modelos, plantillas, catálogo de operaciones,
asistencia, operarios y anticipos para cargar; pagos del mes y cuenta de cada operario para mirar)
y *Almacén* (solo recepción).

## 3. Cómo lo bloquea el servidor

`server/src/middleware/permisos.ts` tiene una tabla ruta → secciones. La primera regla que
coincide manda:

- **Consultas (GET):** alcanza "ver" en **cualquiera** de las secciones que las usan. Ej.: la lista
  de operarios la necesitan Operarios, Anticipos, Cortes, Asistencia, Modelos (buscador)… Sin esto,
  la pantalla de Anticipos no podría elegir operario.
- **Cambios (POST/PUT/PATCH/DELETE):** hace falta "editar" en la sección **dueña** del dato. Ej.:
  crear un operario solo con Operarios "editar", aunque se vea desde Anticipos.
- **Ruta sin regla = solo administrador** (falla cerrado: si mañana se agrega una ruta y se olvida
  acá, nadie más la usa).

El panel además esconde el botón *Liquidar mes* y muestra un aviso "Solo lectura" en las
secciones con "ver"; pero quien manda es el servidor.

## 4. Recepción de insumos y telas sin precio

Para el almacén: anota **qué llegó, cuánto, de quién**, la fecha y (opcional) el corte. Ve la lista
de insumos con su stock y **ningún dato de plata** (`GET /recepciones/insumos` devuelve solo id,
nombre, categoría, unidad, color y stock; un test verifica que no aparezcan precio, valor, compra
ni monto). No entra a Compras, Costos ni Configuración.

- Lo recibido **suma al stock y al kárdex al instante** (renglón "Recibido (sin precio)").
- Quien compra lo ve arriba en *Compras* ("Recibido en el almacén, falta el precio") y lo
  **completa**: se abre la compra con todo cargado; al guardar, la compra reemplaza a la recepción
  **en la misma transacción** (el stock no se cuenta dos veces). Desde ahí sigue siendo una compra
  común: precio, contado/crédito, caja, deuda con el proveedor.
- Si no está el insumo en la lista, lo crea el administrador (el almacén no crea insumos).

## 5. Registro de actividad

Cada cambio guardado (POST/PUT/PATCH/DELETE con respuesta < 400) queda con fecha, quién, la acción
(creó/cambió/borró) y la sección. Se ve en *Usuarios → Actividad reciente*, filtrable por persona.
Las consultas no se registran.

## 6. Celular

El menú lateral se esconde en pantallas chicas y se abre con ☰, para cargar desde el teléfono
(pensado para la recepción del almacén).

## 7. Fuera de alcance

Login de operarios (Fase 2), permisos por registro (ej. "solo sus anticipos"), varios
administradores, recuperar contraseña por correo (la cambia el administrador).

## Bitácora

- 2026-11-26: implementado (tablas `Usuario`, `RecepcionInsumo`, `RegistroActividad`; migración
  `20261126100000_usuarios`). Tests en `server/tests/usuarios.test.ts`.
- 2026-12-07: nueva sección `cuaderno` (Cuaderno diario y rendimiento, área producción); quien la tiene
  también ve operarios y cortes para elegir en el formulario (`docs/PLAN_CUADERNO_DIARIO.md`).
