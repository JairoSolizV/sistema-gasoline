// Usuarios con permisos por sección (docs/PLAN_USUARIOS.md). El administrador
// (la contraseña del .env) ve y hace todo; cada usuario creado por él tiene, por
// sección del menú, "ver" (solo mirar) o "editar" (mirar y cargar/cambiar).
// Lo que no figura en sus permisos no existe para él: el menú lo esconde y el
// servidor lo rechaza (403). Liquidar el mes, la configuración y los usuarios
// quedan solo para el administrador.

export const NIVELES_PERMISO = ['ver', 'editar'] as const;
export type NivelPermiso = (typeof NIVELES_PERMISO)[number];

export const SECCIONES = [
  { clave: 'inicio', nombre: 'Inicio (resumen del taller)', area: 'general', ruta: '/' },
  { clave: 'costos', nombre: 'Costos de producción', area: 'costos', ruta: '/costos' },
  { clave: 'productos', nombre: 'Catálogo de productos', area: 'costos', ruta: '/productos' },
  { clave: 'compras', nombre: 'Compras y proveedores', area: 'compras', ruta: '/compras' },
  { clave: 'recepcion', nombre: 'Recepción de insumos y telas (sin precios)', area: 'compras', ruta: '/recepcion' },
  { clave: 'inventario', nombre: 'Inventario', area: 'compras', ruta: '/inventario' },
  { clave: 'cuentasPorPagar', nombre: 'Cuentas por pagar', area: 'compras', ruta: '/cuentas-por-pagar' },
  { clave: 'cortes', nombre: 'Cortes', area: 'produccion', ruta: '/cortes' },
  { clave: 'cuaderno', nombre: 'Cuaderno diario y rendimiento', area: 'produccion', ruta: '/cuaderno' },
  { clave: 'modelos', nombre: 'Modelos', area: 'produccion', ruta: '/modelos' },
  { clave: 'plantillas', nombre: 'Plantillas', area: 'produccion', ruta: '/plantillas' },
  { clave: 'catalogo', nombre: 'Catálogo de operaciones', area: 'produccion', ruta: '/catalogo' },
  { clave: 'asistencia', nombre: 'Asistencia', area: 'produccion', ruta: '/asistencia' },
  { clave: 'operarios', nombre: 'Operarios', area: 'personal', ruta: '/operarios' },
  { clave: 'anticipos', nombre: 'Anticipos', area: 'personal', ruta: '/anticipos' },
  { clave: 'liquidacion', nombre: 'Pagos del mes (sin liquidar)', area: 'personal', ruta: '/liquidacion' },
  { clave: 'rendicion', nombre: 'Cuenta de cada operario', area: 'personal', ruta: '/rendicion' },
  { clave: 'ventas', nombre: 'Ventas y cobros', area: 'ventas', ruta: '/ventas' },
  { clave: 'cuentasPorCobrar', nombre: 'Cuentas por cobrar', area: 'ventas', ruta: '/cuentas-por-cobrar' },
  { clave: 'miPlata', nombre: '¿Dónde está mi plata?', area: 'finanzas', ruta: '/mi-plata' },
  { clave: 'tablero', nombre: 'Tablero de dinero', area: 'finanzas', ruta: '/tablero' },
  { clave: 'caja', nombre: 'Caja', area: 'finanzas', ruta: '/caja' },
  { clave: 'costosFijos', nombre: 'Costos fijos', area: 'finanzas', ruta: '/costos-fijos' },
  { clave: 'reportes', nombre: 'Reportes', area: 'finanzas', ruta: '/reportes' },
] as const;

export type Seccion = (typeof SECCIONES)[number]['clave'];
export const CLAVES_SECCION = SECCIONES.map((s) => s.clave) as unknown as readonly [Seccion, ...Seccion[]];

/** Permisos de un usuario: sección → nivel. Lo que no está, no lo ve. */
export type Permisos = Partial<Record<Seccion, NivelPermiso>>;

/** ¿Alcanza el permiso? "editar" incluye "ver". */
export function tienePermiso(permisos: Permisos, seccion: Seccion, nivel: NivelPermiso): boolean {
  const p = permisos[seccion];
  return p === 'editar' || (p === 'ver' && nivel === 'ver');
}

/** Sección de una ruta del panel (el prefijo más largo gana). Rutas sin
 *  sección: la guía (todos) y las del administrador (configuración, usuarios). */
export function seccionDeRuta(ruta: string): Seccion | null {
  if (ruta === '/') return 'inicio';
  const extra: [string, Seccion][] = [['/costos/fichas', 'costos']];
  const candidatas: [string, Seccion][] = [
    ...extra,
    ...SECCIONES.filter((s) => s.ruta !== '/').map((s) => [s.ruta, s.clave] as [string, Seccion]),
  ];
  return (
    candidatas
      .filter(([p]) => ruta === p || ruta.startsWith(`${p}/`))
      .sort((a, b) => b[0].length - a[0].length)[0]?.[1] ?? null
  );
}

/** Rutas del panel que solo ve el administrador. */
export const RUTAS_SOLO_ADMIN = ['/configuracion', '/usuarios'] as const;
