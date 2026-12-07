import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState, type ReactNode } from 'react';
import { RUTAS_SOLO_ADMIN, SECCIONES, seccionDeRuta, type Seccion, type SesionDTO } from '@taller/shared';
import { logout, puede, useSesion } from '../api/auth';
import { BotonImprimir } from './Imprimir';
import { Ayuda } from './Ayuda';

function Icono({ d }: { d: string }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

// Áreas del sistema, cada una con su color. En el menú van en el orden en que
// trabaja el taller: costear → comprar → producir → personal → vender → finanzas. El color identifica el área en el
// menú y en la franja de arriba de cada página; los botones de acción siguen
// en azul y el verde/rojo quedan para plata a favor o en contra.
type Area = { nombre: string; color: string; claro: string };
export const AREAS = {
  diario: { nombre: 'Cuadernos del día', color: '#D4537E', claro: '#ED93B1' },
  produccion: { nombre: 'Producción', color: '#378ADD', claro: '#85B7EB' },
  personal: { nombre: 'Personal', color: '#1D9E75', claro: '#5DCAA5' },
  compras: { nombre: 'Compras', color: '#BA7517', claro: '#EF9F27' },
  ventas: { nombre: 'Ventas', color: '#7F77DD', claro: '#AFA9EC' },
  costos: { nombre: 'Costos', color: '#D85A30', claro: '#F0997B' },
  finanzas: { nombre: 'Finanzas', color: '#639922', claro: '#97C459' },
  sistema: { nombre: 'Sistema', color: '#888780', claro: '#B4B2A9' },
} satisfies Record<string, Area>;
type ClaveArea = keyof typeof AREAS;

// a qué área pertenece cada ruta (el prefijo más largo gana)
const RUTAS_AREA: [string, ClaveArea][] = [
  ['/modelos', 'produccion'],
  ['/plantillas', 'produccion'],
  ['/catalogo', 'produccion'],
  ['/cortes', 'produccion'],
  ['/cuaderno', 'diario'],
  ['/caja/diario', 'diario'],
  ['/asistencia', 'produccion'],
  ['/operarios', 'personal'],
  ['/anticipos', 'personal'],
  ['/liquidacion', 'personal'],
  ['/rendicion', 'personal'],
  ['/compras', 'compras'],
  ['/recepcion', 'compras'],
  ['/inventario', 'compras'],
  ['/cuentas-por-pagar', 'compras'],
  ['/ventas', 'ventas'],
  ['/cuentas-por-cobrar', 'ventas'],
  ['/costos-fijos', 'finanzas'],
  ['/productos', 'costos'],
  ['/costos', 'costos'],
  ['/tablero', 'finanzas'],
  ['/mi-plata', 'finanzas'],
  ['/reportes', 'finanzas'],
  ['/caja', 'finanzas'],
  ['/configuracion', 'sistema'],
  ['/usuarios', 'sistema'],
];
const areaDeRuta = (ruta: string): ClaveArea | null =>
  RUTAS_AREA.filter(([p]) => ruta === p || ruta.startsWith(`${p}/`)).sort((a, b) => b[0].length - a[0].length)[0]?.[1] ??
  null;

function ItemMenu({
  a,
  icono,
  children,
  badge,
  area,
}: {
  a: string;
  icono: ReactNode;
  children: ReactNode;
  badge?: string;
  area?: ClaveArea;
}) {
  const color = area ? AREAS[area].color : '#2f6fe0';
  return (
    <NavLink
      to={a}
      end={a === '/'}
      style={({ isActive }) => (isActive ? { boxShadow: `inset 3px 0 0 ${color}`, background: `${color}26` } : undefined)}
      className={({ isActive }) =>
        `flex w-full items-center gap-3 px-4 py-2 text-[13.5px] font-medium transition-colors ${
          isActive ? 'text-[#eef4ff]' : 'text-[#98a2b3] hover:text-[#cdd6e2]'
        }`
      }
    >
      {icono}
      <span>{children}</span>
      {badge && (
        <span className="ml-auto rounded-full bg-acento px-1.5 py-px text-[10px] font-semibold text-white">
          {badge}
        </span>
      )}
    </NavLink>
  );
}

function TituloSeccion({ area }: { area: ClaveArea }) {
  const { nombre, claro } = AREAS[area];
  return (
    <div
      className="flex items-center gap-2 px-5 pt-4 pb-1.5 text-[10.5px] font-semibold tracking-widest uppercase"
      style={{ color: claro }}
    >
      <span className="h-2 w-2 rounded-sm" style={{ background: claro }} />
      {nombre}
    </div>
  );
}

// Menú: cada ítem con la sección que lo habilita (null = todos; 'admin' = solo el administrador).
type ItemDef = { a: string; area?: ClaveArea; badge?: string; icono: ReactNode; texto: string; acceso: Seccion | 'admin' | null };
const MENU: ItemDef[] = [
  { a: '/', icono: <Icono d="M3 11l9-7 9 7M5 10v9h14v-9" />, texto: 'Inicio', acceso: null },
  { a: '/guia', icono: <Icono d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01" />, texto: 'Cómo se usa', acceso: null },
  { a: '/cuaderno', area: 'diario', icono: <Icono d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM6 3v18M9 8h6M9 12h6M9 16h4" />, texto: 'Cuaderno de operaciones', acceso: 'cuaderno' },
  { a: '/caja/diario', area: 'diario', icono: <Icono d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6zM6 3v18M12 7v10M14.5 9c0-1-1.1-1.6-2.5-1.6S9.5 8 9.5 9s1.1 1.4 2.5 1.6 2.5.7 2.5 1.7-1.1 1.7-2.5 1.7-2.5-.6-2.5-1.6" />, texto: 'Cuaderno de gastos', acceso: 'caja' },
  { a: '/costos', area: 'costos', icono: <Icono d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3" />, texto: 'Costos de producción', acceso: 'costos' },
  { a: '/productos', area: 'costos', icono: <Icono d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />, texto: 'Catálogo de productos', acceso: 'productos' },
  { a: '/compras', area: 'compras', icono: <Icono d="M5 7h14l-1.5 9h-11zM9 7V5h6v2M9 20h.01M15 20h.01" />, texto: 'Compras y proveedores', acceso: 'compras' },
  { a: '/recepcion', area: 'compras', icono: <Icono d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5.2l9 4" />, texto: 'Recepción de insumos', acceso: 'recepcion' },
  { a: '/inventario', area: 'compras', icono: <Icono d="M4 8l8-4 8 4v10l-8 4-8-4zM4 8l8 4 8-4M12 12v10" />, texto: 'Inventario', acceso: 'inventario' },
  { a: '/cuentas-por-pagar', area: 'compras', icono: <Icono d="M4 5h16v14H4zM4 9h16M8 14h4M15 14h1" />, texto: 'Cuentas por pagar', acceso: 'cuentasPorPagar' },
  { a: '/cortes', area: 'produccion', badge: 'central', icono: <Icono d="M3.5 4.5h17v15h-17zM3.5 9.5h17M9 9.5v10" />, texto: 'Cortes', acceso: 'cortes' },
  { a: '/modelos', area: 'produccion', icono: <Icono d="M12 3l8 4-8 4-8-4 8-4zM4 12l8 4 8-4M4 16.5l8 4 8-4" />, texto: 'Modelos', acceso: 'modelos' },
  { a: '/plantillas', area: 'produccion', icono: <Icono d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7" />, texto: 'Plantillas', acceso: 'plantillas' },
  { a: '/catalogo', area: 'produccion', icono: <Icono d="M4 6h16M4 12h10M4 18h6M18 12v6M15 15h6" />, texto: 'Catálogo de operaciones', acceso: 'catalogo' },
  { a: '/asistencia', area: 'produccion', icono: <Icono d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8.5 15l2 2 4-4" />, texto: 'Asistencia', acceso: 'asistencia' },
  { a: '/operarios', area: 'personal', icono: <Icono d="M12 11a3.2 3.2 0 1 0-3.2-3.2A3.2 3.2 0 0 0 12 11zm-6 8c0-3 2.7-4.6 6-4.6s6 1.6 6 4.6" />, texto: 'Operarios', acceso: 'operarios' },
  { a: '/anticipos', area: 'personal', icono: <Icono d="M3 6h18v12H3zM12 9.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8z" />, texto: 'Anticipos', acceso: 'anticipos' },
  { a: '/liquidacion', area: 'personal', icono: <Icono d="M9.5 6h10M9.5 12h10M9.5 18h10M4 5.6l1.3 1.3L7.6 4.6M4 11.6l1.3 1.3 2.3-2.3M4 17.6l1.3 1.3 2.3-2.3" />, texto: 'Pagos del mes', acceso: 'liquidacion' },
  { a: '/rendicion', area: 'personal', icono: <Icono d="M6 3h8l4 4v14H6zM14 3v4h4M9 12.5h6M9 16h6" />, texto: 'Cuenta de cada operario', acceso: 'rendicion' },
  { a: '/ventas', area: 'ventas', icono: <Icono d="M3 7h18l-2 11H5zM8 7V5a4 4 0 0 1 8 0v2" />, texto: 'Ventas y cobros', acceso: 'ventas' },
  { a: '/cuentas-por-cobrar', area: 'ventas', icono: <Icono d="M4 5h16v14H4zM4 9h16M15 14h1M8 14h4" />, texto: 'Cuentas por cobrar', acceso: 'cuentasPorCobrar' },
  { a: '/mi-plata', area: 'finanzas', icono: <Icono d="M12 2v20M7 7h7.5a3.5 3.5 0 0 1 0 7H8M6 18h9" />, texto: '¿Dónde está mi plata?', acceso: 'miPlata' },
  { a: '/tablero', area: 'finanzas', icono: <Icono d="M4 19V10M10 19V5M16 19v-7M22 19H2" />, texto: 'Tablero de dinero', acceso: 'tablero' },
  { a: '/caja', area: 'finanzas', icono: <Icono d="M3 7h18v12H3zM3 11h18M7 15h3" />, texto: 'Caja', acceso: 'caja' },
  { a: '/costos-fijos', area: 'finanzas', icono: <Icono d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5" />, texto: 'Costos fijos', acceso: 'costosFijos' },
  { a: '/reportes', area: 'finanzas', icono: <Icono d="M4 20h16M7 16v-5M12 16V8M17 16v-8" />, texto: 'Reportes', acceso: 'reportes' },
  { a: '/usuarios', area: 'sistema', icono: <Icono d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19c0-2.8 2.5-4.5 5.5-4.5s5.5 1.7 5.5 4.5M16 11a2.5 2.5 0 1 0 0-5M17.5 14.5c1.9.4 3 1.8 3 4" />, texto: 'Usuarios', acceso: 'admin' },
  { a: '/configuracion', area: 'sistema', icono: <Icono d="M5 7h14M5 12h14M5 17h14" />, texto: 'Configuración', acceso: 'admin' },
];

function visible(i: ItemDef, sesion: SesionDTO | undefined): boolean {
  if (i.acceso === null) return true;
  if (!sesion) return false;
  if (i.acceso === 'admin') return sesion.esAdmin;
  return puede(sesion, i.acceso);
}

/** ¿Puede abrir esta página? Inicio siempre (sin permiso muestra la bienvenida). */
function accesoRuta(ruta: string, sesion: SesionDTO): 'editar' | 'ver' | 'no' {
  if (sesion.esAdmin) return 'editar';
  if (RUTAS_SOLO_ADMIN.some((r) => ruta === r || ruta.startsWith(`${r}/`))) return 'no';
  const seccion = seccionDeRuta(ruta);
  if (!seccion || seccion === 'inicio') return 'editar';
  return puede(sesion, seccion, 'editar') ? 'editar' : puede(sesion, seccion, 'ver') ? 'ver' : 'no';
}

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

function SinPermiso() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold">Sin permiso</h1>
      <p className="mt-2 text-sm text-gray-600">
        Tu usuario no tiene acceso a esta sección. Si la necesitás, pedíselo al administrador del taller.
      </p>
    </div>
  );
}

export function Layout() {
  const ruta = useLocation().pathname;
  const area = areaDeRuta(ruta);
  const { data: sesion, isLoading } = useSesion();
  const acceso = sesion ? accesoRuta(ruta, sesion) : 'no';
  const seccion: Seccion | null = seccionDeRuta(ruta);
  // en el celular el menú va escondido y se abre con ☰ (se cierra al cambiar de página)
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [ruta]);
  return (
    <div className="flex h-screen w-full overflow-hidden print:block print:h-auto print:overflow-visible">
      {menu && <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setMenu(false)} />}
      <aside
        className={`${menu ? 'fixed inset-y-0 left-0 z-40 flex' : 'hidden'} h-full w-[246px] flex-none flex-col border-r border-black/40 bg-lateral md:static md:flex`}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
          <div className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-lg bg-acento">
            <Icono d="M4 6l4-2 4 2 4-2 4 2v3l-2 1v9H6v-9l-2-1z" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-white">Taller · Pagos</div>
            <div className="text-[11px] text-[#6b7688]">Panel administrativo</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-3">
          {MENU.filter((i) => visible(i, sesion)).map((i, n, visibles) => (
            <div key={i.a}>
              {i.area && i.area !== visibles[n - 1]?.area && <TituloSeccion area={i.area} />}
              <ItemMenu a={i.a} area={i.area} badge={i.badge} icono={i.icono}>
                {i.texto}
              </ItemMenu>
            </div>
          ))}
        </nav>

        <div className="flex items-center gap-3 border-t border-white/10 px-4 py-3.5">
          <div className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-[#2a3644] text-xs font-semibold text-[#cdd6e2]">
            {sesion ? (sesion.esAdmin ? 'DT' : iniciales(sesion.nombre)) : '…'}
          </div>
          <div className="flex-1 leading-tight">
            <div className="text-[12.5px] font-medium text-[#e5e9ef]">
              {sesion?.esAdmin ? 'Dueño del taller' : (sesion?.nombre ?? '')}
            </div>
            <div className="text-[11px] text-[#6b7688]">{sesion?.esAdmin ? 'Administrador' : `Usuario · ${sesion?.usuario ?? ''}`}</div>
          </div>
          <button
            onClick={logout}
            title="Cerrar sesión"
            className="rounded-md p-1.5 text-[#6b7688] hover:bg-white/5 hover:text-[#cdd6e2]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="M16 17l5-5-5-5M21 12H9" />
            </svg>
          </button>
        </div>
      </aside>

      <main className="h-full flex-1 overflow-y-auto">
        <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-black/40 bg-lateral px-4 py-2.5 md:hidden print:hidden">
          <button
            onClick={() => setMenu(true)}
            aria-label="Abrir el menú"
            className="rounded-md p-1.5 text-[#cdd6e2] hover:bg-white/10"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <span className="text-sm font-semibold text-white">Taller · Pagos</span>
          <span className="ml-auto truncate text-xs text-[#98a2b3]">{sesion?.esAdmin ? 'Administrador' : sesion?.nombre}</span>
        </div>
        {area && (
          <div className="print:hidden" style={{ borderTop: `3px solid ${AREAS[area].color}` }}>
            <div className="flex items-center justify-between px-8 pt-3">
              <span className="text-[11px] font-semibold tracking-widest uppercase" style={{ color: AREAS[area].color }}>
                {AREAS[area].nombre}
              </span>
              <BotonImprimir />
            </div>
          </div>
        )}
        {acceso !== 'no' && !(ruta === '/' && !puede(sesion, 'inicio')) && <Ayuda ruta={ruta} />}
        {/* encabezado de cada hoja impresa */}
        <div className="hidden px-0 pb-2 text-[10px] text-gray-500 print:block">
          Taller · {area ? AREAS[area].nombre : 'Inicio'} · impreso el{' '}
          {new Date().toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' })}
        </div>
        {isLoading ? (
          <div className="p-8 text-sm text-gray-500">Cargando…</div>
        ) : acceso === 'no' ? (
          <SinPermiso />
        ) : (
          <>
            {acceso === 'ver' && seccion && (
              <div className="mx-8 mt-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-800 print:hidden">
                <strong>Solo lectura:</strong> podés mirar {SECCIONES.find((s) => s.clave === seccion)?.nombre}, pero no
                guardar cambios. Si necesitás cargar algo, pedíselo al administrador.
              </div>
            )}
            <Outlet />
          </>
        )}
      </main>
    </div>
  );
}
