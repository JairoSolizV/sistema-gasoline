import type { GrupoGastoFijo } from '@taller/shared';

// Color de cada cuenta de la ficha de costo: franja a la izquierda, fondo del
// título y punto en el resumen. Las clases van escritas enteras para que
// Tailwind las encuentre al compilar.
export interface ColorCuenta {
  franja: string; // borde izquierdo
  fondo: string; // fondo del título
  punto: string; // punto del resumen
  texto: string; // título
}

export type CuentaFicha = 'mp' | 'mano' | 'insumos' | 'avios' | 'servicios' | 'logistica' | 'indirectos';

export const COLOR_CUENTA: Record<CuentaFicha, ColorCuenta> = {
  mp: { franja: 'border-l-sky-500', fondo: 'bg-sky-100', punto: 'bg-sky-500', texto: 'text-sky-900' },
  mano: { franja: 'border-l-violet-500', fondo: 'bg-violet-100', punto: 'bg-violet-500', texto: 'text-violet-900' },
  insumos: { franja: 'border-l-amber-500', fondo: 'bg-amber-100', punto: 'bg-amber-500', texto: 'text-amber-900' },
  avios: { franja: 'border-l-rose-500', fondo: 'bg-rose-100', punto: 'bg-rose-500', texto: 'text-rose-900' },
  servicios: { franja: 'border-l-teal-500', fondo: 'bg-teal-100', punto: 'bg-teal-500', texto: 'text-teal-900' },
  logistica: { franja: 'border-l-slate-500', fondo: 'bg-slate-200', punto: 'bg-slate-500', texto: 'text-slate-900' },
  indirectos: { franja: 'border-l-indigo-500', fondo: 'bg-indigo-100', punto: 'bg-indigo-500', texto: 'text-indigo-900' },
};

/** Subcuentas de los costos indirectos (grupos de Costos fijos y préstamos). */
export const COLOR_GRUPO_FIJO: Record<GrupoGastoFijo | 'prestamos', ColorCuenta> = {
  personal: { franja: 'border-l-orange-400', fondo: 'bg-orange-50', punto: 'bg-orange-400', texto: 'text-orange-900' },
  operativos: { franja: 'border-l-lime-500', fondo: 'bg-lime-50', punto: 'bg-lime-500', texto: 'text-lime-900' },
  servicios: { franja: 'border-l-cyan-500', fondo: 'bg-cyan-50', punto: 'bg-cyan-500', texto: 'text-cyan-900' },
  maquinas: { franja: 'border-l-fuchsia-400', fondo: 'bg-fuchsia-50', punto: 'bg-fuchsia-400', texto: 'text-fuchsia-900' },
  impuestos: { franja: 'border-l-red-400', fondo: 'bg-red-50', punto: 'bg-red-400', texto: 'text-red-900' },
  prestamos: { franja: 'border-l-emerald-500', fondo: 'bg-emerald-50', punto: 'bg-emerald-500', texto: 'text-emerald-900' },
  otros: { franja: 'border-l-stone-400', fondo: 'bg-stone-100', punto: 'bg-stone-400', texto: 'text-stone-900' },
};

export const items = (n: number) => `${n} ${n === 1 ? 'ítem' : 'ítems'}`;
