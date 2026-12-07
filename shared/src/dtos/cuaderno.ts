import type { Turno } from '../schemas/cuaderno.js';

// Cuaderno diario de mano de obra (docs/PLAN_CUADERNO_DIARIO.md).

export interface AnotacionDTO {
  id: string;
  fecha: string; // 'aaaa-mm-dd'
  turno: Turno;
  operario: { id: string; nombre: string };
  corte: { id: string; codigo: string; modeloNombre: string; estado: 'borrador' | 'abierto' | 'cerrado' };
  operacion: {
    id: string;
    grupo: string;
    proceso: string;
    pieza: string | null;
    esEmpaque: boolean;
    ct: number; // centavos
    tiempoSeg: number | null; // segundos por prenda (congelado en el corte)
  };
  cantidad: number;
  tallas: number[];
  esMaestroExterno: boolean;
  diferencial: number; // centavos por pieza: extra de noche (+ maestro)
  tarifaEfectiva: number; // centavos = ct + diferencial
  total: number; // centavos = cantidad × tarifaEfectiva
  // se gana por fecha (noche o empaque) en un mes ya liquidado: no se toca
  bloqueada: boolean;
}

export interface CuadernoDiaDTO {
  fecha: string;
  extraNoche: number; // centavos por pieza (Configuración), para mostrarlo al anotar
  anotaciones: AnotacionDTO[];
}

// ── Rendimiento por operario (semana de lunes a sábado) ─────────────────────

/** Lo de un operario en un turno de un día. */
export interface RendimientoCeldaDTO {
  piezas: number;
  total: number; // centavos (lo que gana: CT, + extra de noche)
  minutos: number; // minutos estándar: Σ piezas × segundos por prenda ÷ 60 (las que tienen tiempo)
  sinTiempo: number; // piezas de operaciones sin tiempo cargado (no suman minutos)
}

export interface RendimientoDiaDTO {
  fecha: string; // 'aaaa-mm-dd'
  dia: RendimientoCeldaDTO;
  noche: RendimientoCeldaDTO;
}

/** Una línea del detalle: qué hizo, en qué orden (frecuencia y secuencia). */
export interface RendimientoLineaDTO {
  fecha: string;
  turno: Turno;
  corteId: string;
  corteCodigo: string;
  grupo: string;
  proceso: string;
  pieza: string | null;
  esEmpaque: boolean;
  cantidad: number;
  tiempoSeg: number | null;
  total: number;
}

export interface RendimientoOperarioDTO {
  operario: { id: string; nombre: string };
  dias: RendimientoDiaDTO[]; // los días de la semana, en orden
  semana: { dia: RendimientoCeldaDTO; noche: RendimientoCeldaDTO };
  diasConTrabajo: number; // días con algo anotado de día
  // minutos estándar de día ÷ (días con trabajo × jornada); null = sin tiempos
  rendimiento: number | null; // 0.85 = 85 %
  detalle: RendimientoLineaDTO[];
}

/** Avance de un corte en la semana: piezas de cada operación por día. */
export interface RendimientoCorteDTO {
  corteId: string;
  codigo: string;
  modeloNombre: string;
  operaciones: {
    grupo: string;
    proceso: string;
    pieza: string | null;
    porDia: Record<string, number>; // fecha → piezas (día + noche)
    total: number;
  }[];
}

export interface RendimientoSemanaDTO {
  lunes: string;
  dias: string[]; // lunes a sábado (y el domingo si tuvo algo anotado)
  minutosJornada: number; // 540
  operarios: RendimientoOperarioDTO[];
  cortes: RendimientoCorteDTO[];
}
