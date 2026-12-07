// Qué sección habilita cada pedido a la API (docs/PLAN_USUARIOS.md §3). La
// regla que primero coincide manda; lo que no figura queda SOLO para el
// administrador (si se agrega una ruta y se olvida acá, nadie más la usa: falla
// cerrado, no abierto).
//
// Las consultas (GET) se habilitan con "ver" en cualquiera de las secciones que
// las necesitan: la pantalla de Anticipos, por ejemplo, necesita la lista de
// operarios aunque el usuario no tenga la sección Operarios. Los cambios (POST,
// PUT, PATCH, DELETE) solo con "editar" en la sección dueña de ese dato.
import { SECCIONES, tienePermiso, type Seccion } from '@taller/shared';
import type { UsuarioActual } from '../modules/auth/service.js';

interface Regla {
  patron: RegExp;
  /** quién puede consultar (GET) */
  ver?: Seccion[];
  /** quién puede cambiar (POST/PUT/PATCH/DELETE) */
  editar?: Seccion[];
}

const TODAS_MENOS_RECEPCION = SECCIONES.map((s) => s.clave).filter((s) => s !== 'recepcion');

const R = (patron: RegExp, ver: Seccion[] = [], editar: Seccion[] = []): Regla => ({ patron, ver, editar });

export const REGLAS: Regla[] = [
  // ── solo administrador (sin secciones): usuarios, configuración (cambios) y el cierre de mes
  R(/^\/usuarios(\/|$)/),
  R(/^\/liquidacion\/cerrar-mes$/),
  R(/^\/configuracion$/, TODAS_MENOS_RECEPCION),

  R(/^\/dashboard$/, ['inicio']),

  // ── personal
  R(/^\/operarios(\/|$)/, ['operarios', 'anticipos', 'rendicion', 'cortes', 'cuaderno', 'asistencia', 'modelos', 'liquidacion', 'caja'], ['operarios']),
  R(/^\/anticipos(\/|$)/, ['anticipos', 'rendicion', 'liquidacion'], ['anticipos']),
  R(/^\/asistencia(\/|$)/, ['asistencia'], ['asistencia']),
  // cuaderno diario y rendimiento (docs/PLAN_CUADERNO_DIARIO.md)
  R(/^\/cuaderno(\/|$)/, ['cuaderno'], ['cuaderno']),
  R(/^\/liquidacion$/, ['liquidacion']),
  R(/^\/rendicion(\/|$)/, ['rendicion']),

  // ── producción
  R(/^\/catalogo(\/|$)/, ['catalogo', 'modelos', 'plantillas', 'cortes'], ['catalogo', 'modelos', 'plantillas']),
  R(/^\/(plantillas|plantilla-operaciones)(\/|$)/, ['plantillas', 'modelos'], ['plantillas']),
  R(/^\/(modelos|versiones|operaciones)(\/|$)/, ['modelos', 'cortes', 'costos', 'catalogo', 'plantillas', 'productos'], ['modelos']),
  R(/^\/colores-lavado(\/|$)/, ['cortes'], ['cortes']),
  R(/^\/cortes\/[^/]+\/requerimiento(\/|$)/, ['cortes', 'inventario', 'costos'], ['cortes']),
  R(
    /^\/cortes(\/|$)/,
    ['cortes', 'cuaderno', 'ventas', 'cuentasPorCobrar', 'costos', 'inventario', 'miPlata', 'tablero', 'asistencia'],
    ['cortes'],
  ),

  // ── compras, inventario y costos
  R(/^\/recepciones\/insumos$/, ['recepcion', 'compras', 'inventario']),
  R(/^\/recepciones(\/|$)/, ['recepcion', 'compras', 'inventario'], ['recepcion', 'compras', 'inventario']),
  R(/^\/costos\/fijos(\/|$)/, ['costosFijos', 'costos', 'caja'], ['costosFijos']),
  R(/^\/costos\/(catalogo$|fichas\/[^/]+\/(catalogo|foto)$)/, ['productos', 'costos', 'ventas'], ['productos', 'costos']),
  R(/^\/costos\/compras(\/|$)/, ['compras', 'costos', 'inventario', 'cuentasPorPagar'], ['compras']),
  R(/^\/costos\/insumos(\/|$)/, ['costos', 'compras', 'inventario', 'cuentasPorPagar', 'productos'], ['compras', 'inventario', 'costos']),
  R(/^\/costos\/conteos(\/|$)/, ['inventario', 'costos'], ['inventario']),
  R(/^\/costos\/(proyeccion|plan)$/, ['costos', 'inventario'], ['costos']),
  R(/^\/costos\/fichas(\/|$)/, ['costos', 'productos', 'ventas', 'cortes', 'inventario'], ['costos']),
  R(/^\/costos\/cortes(\/|$)/, ['costos', 'ventas', 'inventario']),

  // ── ventas y dinero
  R(/^\/dinero\/tablero$/, ['tablero']),
  R(/^\/dinero\/camino$/, ['miPlata']),
  R(/^\/dinero\/cortes\/[^/]+\/paso$/, [], ['miPlata', 'cortes']),
  R(/^\/dinero\/deposito$/, ['miPlata', 'inventario', 'ventas']),
  R(/^\/dinero\/cuentas-por-pagar$/, ['cuentasPorPagar', 'compras', 'tablero']),
  R(/^\/dinero\/cuentas-por-cobrar$/, ['cuentasPorCobrar', 'ventas', 'tablero']),
  R(/^\/dinero\/clientes(\/|$)/, ['ventas', 'cuentasPorCobrar'], ['ventas']),
  R(/^\/dinero\/(pedidos|despachos)(\/|$)/, ['ventas', 'cuentasPorCobrar', 'tablero', 'miPlata'], ['ventas']),
  R(/^\/dinero\/cobros(\/|$)/, ['ventas', 'cuentasPorCobrar', 'tablero', 'miPlata'], ['ventas', 'cuentasPorCobrar']),
  R(/^\/dinero\/proveedores$/, ['compras', 'cuentasPorPagar']),
  R(/^\/dinero\/proveedores\/pagos(\/|$)/, [], ['cuentasPorPagar', 'compras']),
  R(/^\/caja(\/|$)/, ['caja'], ['caja']),
  R(/^\/reportes(\/|$)/, ['reportes']),
];

/** La regla de un pedido (ruta relativa a /api/v1), o null si no hay ninguna. */
export function reglaDe(ruta: string): Regla | null {
  return REGLAS.find((r) => r.patron.test(ruta)) ?? null;
}

const esConsulta = (metodo: string) => metodo === 'GET' || metodo === 'HEAD';

/** Pedidos que cualquier usuario con sesión puede hacer (no son datos de una sección). */
export const esParaTodos = (metodo: string, ruta: string) => metodo === 'POST' && ruta === '/pdf';

export function permitido(usuario: UsuarioActual, metodo: string, ruta: string): boolean {
  if (usuario.esAdmin) return true;
  // el PDF es la misma hoja que ya está viendo: lo que llega lo armó su pantalla
  if (esParaTodos(metodo, ruta)) return true;
  const regla = reglaDe(ruta);
  if (!regla) return false;
  return esConsulta(metodo)
    ? (regla.ver ?? []).some((s) => tienePermiso(usuario.permisos, s, 'ver'))
    : (regla.editar ?? []).some((s) => tienePermiso(usuario.permisos, s, 'editar'));
}

/** Nombre legible de la sección de un cambio (para el registro de actividad). */
export function seccionDeCambio(ruta: string): string {
  const s = reglaDe(ruta)?.editar?.[0];
  if (s) return SECCIONES.find((x) => x.clave === s)?.nombre ?? s;
  if (/^\/usuarios/.test(ruta)) return 'Usuarios';
  if (/^\/configuracion/.test(ruta)) return 'Configuración';
  if (/^\/liquidacion\/cerrar-mes/.test(ruta)) return 'Liquidar mes';
  return ruta.split('/')[1] ?? ruta;
}
