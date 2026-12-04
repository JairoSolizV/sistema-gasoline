// FUNCIONES PURAS de validación de asignación y cierre (ARQUITECTURA §2.2).
// Son el corazón de los invariantes 1, 9 y CA-8.3: cualquier error aquí paga mal.

export type EstadoOperacion = 'sin_asignar' | 'parcial' | 'asignada';

export interface ResultadoSumaExacta {
  estado: EstadoOperacion;
  asignado: number;
  /** cantidadObjetivo − asignado: >0 faltan piezas, <0 sobran. */
  diferencia: number;
}

/** Regla 6.2 (CRÍTICA): la suma asignada debe ser EXACTAMENTE la cantidad del corte. */
export function validarSumaExacta(
  cantidades: ReadonlyArray<number>,
  cantidadObjetivo: number,
): ResultadoSumaExacta {
  const asignado = cantidades.reduce((acc, n) => acc + n, 0);
  const diferencia = cantidadObjetivo - asignado;
  const estado: EstadoOperacion =
    cantidades.length === 0 ? 'sin_asignar' : diferencia === 0 ? 'asignada' : 'parcial';
  return { estado, asignado, diferencia };
}

export const MAX_OPERARIOS_POR_OPERACION = 4;

/** Regla 6.1 / CA-3.5: una operación se parte entre 1 y 4 operarios (eran 3;
 *  el dueño lo subió a 4 el 2026-11-30). */
export function validarMaximoOperarios(cantidadAsignaciones: number): boolean {
  return cantidadAsignaciones <= MAX_OPERARIOS_POR_OPERACION;
}

/** CA-8.3: un corte solo puede cerrarse con TODAS sus operaciones asignadas. */
export function puedeCerrarCorte(estados: ReadonlyArray<EstadoOperacion>): boolean {
  return estados.length > 0 && estados.every((e) => e === 'asignada');
}

/** Reordenar operaciones: el nuevo orden debe tener EXACTAMENTE las mismas
 *  operaciones (ni faltantes, ni ajenas, ni repetidas), solo en otra posición. */
export function esReordenValido(
  actuales: ReadonlyArray<string>,
  nuevoOrden: ReadonlyArray<string>,
): boolean {
  const set = new Set(nuevoOrden);
  return (
    nuevoOrden.length === actuales.length &&
    set.size === nuevoOrden.length &&
    actuales.every((id) => set.has(id))
  );
}

/** Tallas que hizo cada operario de una operación (pedido del dueño
 *  2026-12-03: si llega una falla, saber quién hizo esa talla). Opcionales;
 *  si se marcan: cada talla es del corte, ninguna se repite entre los operarios
 *  de la operación y la cantidad es EXACTAMENTE las prendas de esas tallas
 *  (corte + plus). Devuelve el error o null. */
export function validarTallasAsignadas(
  asignaciones: ReadonlyArray<{ cantidad: number; tallas: ReadonlyArray<number> }>,
  prendasPorTalla: ReadonlyMap<number, number>,
): string | null {
  const usadas = new Set<number>();
  for (const a of asignaciones) {
    for (const t of a.tallas) {
      if (!prendasPorTalla.has(t)) return `La talla ${t} no es de este corte`;
      if (usadas.has(t)) return `La talla ${t} está marcada en dos operarios`;
      usadas.add(t);
    }
    if (a.tallas.length > 0) {
      const prendas = a.tallas.reduce((s, t) => s + (prendasPorTalla.get(t) ?? 0), 0);
      if (prendas !== a.cantidad) {
        return `Las tallas ${a.tallas.join(', ')} son ${prendas} prendas, no ${a.cantidad}`;
      }
    }
  }
  return null;
}
