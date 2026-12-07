// Caja (docs/PLAN_CAJA.md). Dinero en centavos.
import type { Caja, OrigenCaja } from '../schemas/caja.js';

export interface CategoriaCajaDTO {
  id: string;
  nombre: string;
  tipo: 'ingreso' | 'egreso';
  clave: string | null; // la usa el sistema: no se desactiva
  familia: boolean; // gasto de la casa: va aparte en la hoja semanal, no es costo del taller
  activo: boolean;
}

/** Un renglón de la caja: anotado a mano, ajuste de arqueo, o algo que entró
 *  solo desde otra pantalla (origen). */
export interface MovimientoCajaDTO {
  id: string; // único en la lista
  origen: OrigenCaja | 'manual' | 'transferencia' | 'liquidacion' | 'arqueo';
  origenId: string; // id del registro de origen (para borrar o cambiar de caja)
  caja: Caja;
  fecha: string;
  tipo: 'ingreso' | 'egreso';
  categoria: { id: string; nombre: string } | null;
  descripcion: string;
  monto: number; // siempre positivo, en la moneda de la caja; el tipo dice si suma o resta
  montoBs: number; // su equivalente en Bs (para sumar por categoría; en Bs, igual a monto)
}

export interface ResumenCajaDTO {
  caja: Caja;
  configurada: boolean;
  desde: string | null;
  saldoInicial: number; // el configurado al empezar a llevar la caja
  saldoInicioMes: number; // saldo al empezar el mes (o el inicial, si empezó en el mes)
  ingresos: number;
  egresos: number;
  ajustes: number; // diferencias de arqueo del mes
  saldoFinal: number; // hasta fin de mes (o hasta hoy, si es el mes en curso)
  ultimoArqueo: { fecha: string; contado: number; diferencia: number } | null;
}

export interface CajaMesDTO {
  anio: number;
  mes: number;
  cajas: ResumenCajaDTO[];
  porCategoria: { categoria: { id: string; nombre: string }; tipo: 'ingreso' | 'egreso'; monto: number }[];
  movimientos: MovimientoCajaDTO[]; // del mes, más reciente primero
  categorias: CategoriaCajaDTO[];
}

// ── Hoja semanal de gastos (docs/PLAN_CUADERNO_DIARIO.md §3) ─────────────────

export type SeccionGastos =
  | 'compras'
  | 'taller'
  | 'servicios_basicos'
  | 'maquinas'
  | 'alimentacion'
  | 'operarios'
  | 'familia';

export interface LineaGastoDTO {
  fecha: string; // 'aaaa-mm-dd'
  descripcion: string;
  categoria: string | null;
  caja: 'efectivo' | 'banco' | 'dolares' | null; // null = a crédito (no salió plata)
  origen: MovimientoCajaDTO['origen']; // de dónde viene (manual se borra desde el cuaderno; compra, desde Compras)
  origenId: string;
  montoBs: number; // centavos
}

export interface SeccionGastosDTO {
  seccion: SeccionGastos;
  titulo: string;
  familia: boolean; // la de la familia: no es costo del taller
  lineas: LineaGastoDTO[]; // por fecha
  total: number; // lo que salió de la caja (sin las compras a crédito)
  credito: number; // compras a crédito de la semana (solo en Compras)
}

export interface HojaGastosSemanaDTO {
  lunes: string;
  hasta: string; // último día mostrado (sábado, o domingo si tuvo gastos)
  secciones: SeccionGastosDTO[]; // siempre todas, en orden
  totalTaller: number; // lo que salió de la caja para el taller
  totalFamilia: number; // lo de la familia (aparte, no se suman)
  ingresos: number; // lo que entró en la semana (cobros, aportes…), informativo
}

/** Cuaderno diario de gastos (docs/PLAN_CUADERNO_DIARIO.md §3b): lo gastado en
 *  un día, por sección, y las categorías para anotar rápido. */
export interface CuadernoGastosDiaDTO {
  fecha: string;
  secciones: SeccionGastosDTO[]; // siempre todas, en orden
  totalTaller: number;
  totalFamilia: number;
  categorias: { id: string; nombre: string; seccion: SeccionGastos }[]; // gastos activos para anotar a mano
}
