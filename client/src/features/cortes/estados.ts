// Colores y etiquetas de estado (paleta del mockup) compartidos por las vistas de cortes.
import type { CorteOperacionDTO, EstadoCorte } from '@taller/shared';

export const ESTILO_ESTADO_OP = {
  asignada: { color: '#127a45', bg: '#e6f4ec', border: '#bfe3cd' },
  sin_asignar: { color: '#7c8492', bg: '#eef0f3', border: '#dde1e7' },
  parcial: { color: '#c0362c', bg: '#fbeceb', border: '#f2c9c5' },
  progreso: { color: '#9a6a12', bg: '#fbf3e3', border: '#eeddb8' },
} as const;

export function etiquetaOperacion(op: { estado: string; asignado: number; diferencia: number }) {
  // el saldo son las prendas que faltan costurar de esa operación (pedido del
  // dueño, como la columna SALDO de su Excel); saldo 0 = completa
  if (op.estado === 'asignada') return { texto: '✓ Completa', ...ESTILO_ESTADO_OP.asignada };
  if (op.estado === 'sin_asignar') return { texto: `Saldo ${op.diferencia}`, ...ESTILO_ESTADO_OP.sin_asignar };
  return {
    texto: op.diferencia > 0 ? `Saldo ${op.diferencia}` : `Sobran ${-op.diferencia}`,
    ...ESTILO_ESTADO_OP.parcial,
  };
}

export function etiquetaGrupo(ops: CorteOperacionDTO[]) {
  const ok = ops.filter((o) => o.estado === 'asignada').length;
  const sin = ops.filter((o) => o.estado === 'sin_asignar').length;
  const parciales = ops.filter((o) => o.estado === 'parcial').length;
  if (ok === ops.length) return { texto: 'Completo', ...ESTILO_ESTADO_OP.asignada, ok };
  if (sin === ops.length) return { texto: 'Pendiente', ...ESTILO_ESTADO_OP.sin_asignar, ok };
  if (parciales > 0) return { texto: 'Con descuadre', ...ESTILO_ESTADO_OP.parcial, ok };
  return { texto: 'En progreso', ...ESTILO_ESTADO_OP.progreso, ok };
}

/** Estado del corte; un histórico del catálogo se marca aparte (no paga). */
export function badgeEstadoCorte(estado: EstadoCorte, historico = false) {
  if (historico) return { texto: 'Histórico', color: '#6b4fa8', bg: '#f3effb', border: '#d9cdf0' };
  if (estado === 'abierto') return { texto: 'Abierto', ...ESTILO_ESTADO_OP.asignada };
  if (estado === 'cerrado') return { texto: 'Cerrado', ...ESTILO_ESTADO_OP.sin_asignar };
  return { texto: 'Borrador', ...ESTILO_ESTADO_OP.progreso };
}
