// Único acceso a Prisma del módulo. El cierre de mes es transaccional
// (ARQUITECTURA §3.2): crea el Periodo y todas las Liquidacion de una sola vez.
import type { Cuenta, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';

/** Rango [inicio, fin) del mes en UTC — consistente con la comparación del dominio. */
export function rangoMesUTC(anio: number, mes: number) {
  return { inicio: new Date(Date.UTC(anio, mes - 1, 1)), fin: new Date(Date.UTC(anio, mes, 1)) };
}

/** Asignaciones ganadas en el mes. Costura (de día o cargada en el corte):
 *  corte cerrado con fechaCierre en el mes. Empaque: su `fecha` en el mes
 *  (aunque el corte siga abierto); el empaque viejo sin fecha se sigue ganando
 *  al cerrar el corte. Turno noche (costura o empaque): la fecha de esa noche
 *  (docs/PLAN_CUADERNO_DIARIO.md). */
export function whereGanadoDelMes(anio: number, mes: number): Prisma.AsignacionWhereInput {
  const { inicio, fin } = rangoMesUTC(anio, mes);
  const cerradoEnElMes = { estado: 'cerrado' as const, fechaCierre: { gte: inicio, lt: fin } };
  const deDia = { OR: [{ turno: null }, { turno: 'dia' as const }] };
  return {
    OR: [
      { AND: [deDia, { corteOperacion: { esEmpaque: false, corte: cerradoEnElMes } }] },
      { fecha: null, corteOperacion: { esEmpaque: true, corte: cerradoEnElMes } },
      { AND: [deDia, { fecha: { gte: inicio, lt: fin }, corteOperacion: { esEmpaque: true } }] },
      { turno: 'noche', fecha: { gte: inicio, lt: fin } },
    ],
  };
}

/** Cuenta en la que se gana una asignación y la fecha que la ubica en una
 *  semana (el repo ya filtró por mes). */
export function cuentaDeAsignacion(a: {
  turno: 'dia' | 'noche' | null;
  fecha: Date | null;
  corteOperacion: { esEmpaque: boolean; corte: { fechaCierre: Date | null } };
}): { cuenta: 'operaciones' | 'empaque' | 'turno_noche'; fecha: Date } {
  if (a.turno === 'noche') return { cuenta: 'turno_noche', fecha: a.fecha! };
  if (a.corteOperacion.esEmpaque) {
    return { cuenta: 'empaque', fecha: a.fecha ?? a.corteOperacion.corte.fechaCierre! };
  }
  // costura: al cerrar el corte, aunque el cuaderno diga qué día se hizo
  return { cuenta: 'operaciones', fecha: a.corteOperacion.corte.fechaCierre! };
}

/** Clave del saldo de un operario en una cuenta (los saldos son por cuenta). */
export const claveSaldo = (operarioId: string, cuenta: Cuenta) => `${operarioId}:${cuenta}`;

/** ¿(anioA, mesA) es un mes anterior a (anioB, mesB)? */
export function mesAnteriorA(anioA: number, mesA: number, anioB: number, mesB: number): boolean {
  return anioA < anioB || (anioA === anioB && mesA < mesB);
}

export const liquidacionRepository = {
  operariosTodos() {
    return prisma.operario.findMany({ orderBy: { nombre: 'asc' } });
  },

  /** Lo ganado por operaciones en el mes: la COSTURA de cortes cerrados con
   *  fechaCierre en el mes, y el EMPAQUE por su propia fecha (se hace después
   *  de lavandería, aparte del cierre; 2026-12-03). */
  asignacionesGanadoDelMes(anio: number, mes: number) {
    return prisma.asignacion.findMany({
      where: whereGanadoDelMes(anio, mes),
      select: {
        operarioId: true,
        total: true,
        fecha: true,
        turno: true,
        corteOperacion: {
          select: { corteId: true, esEmpaque: true, corte: { select: { fechaCierre: true } } },
        },
      },
    });
  },

  /** Trabajos del servicio de corte con `fecha` en el mes: se pagan cuando se
   *  terminó el proceso, no al cerrar el corte (PLAN_SERVICIO_CORTE §2.5). */
  trabajosCorteDelMes(anio: number, mes: number) {
    const { inicio, fin } = rangoMesUTC(anio, mes);
    return prisma.trabajoCorte.findMany({
      where: { fecha: { gte: inicio, lt: fin } },
      select: { operarioId: true, total: true, fecha: true },
    });
  },

  /** Pagos de moldes con `fecha` en el mes (una vez por versión). */
  pagosMoldeDelMes(anio: number, mes: number) {
    const { inicio, fin } = rangoMesUTC(anio, mes);
    return prisma.pagoMolde.findMany({
      where: { fecha: { gte: inicio, lt: fin } },
      select: { operarioId: true, monto: true, fecha: true },
    });
  },

  /** Envíos a lavandería/bordado DEVUELTOS en el mes: se ganan en la fecha de
   *  devolución (PLAN_CUENTAS_SEPARADAS §5). */
  enviosDevueltosDelMes(anio: number, mes: number) {
    const { inicio, fin } = rangoMesUTC(anio, mes);
    return prisma.envioServicio.findMany({
      where: { fechaDevolucion: { gte: inicio, lt: fin } },
      select: { operarioId: true, servicio: true, total: true, fechaDevolucion: true, corteId: true },
    });
  },

  anticiposDelMes(anio: number, mes: number) {
    const { inicio, fin } = rangoMesUTC(anio, mes);
    return prisma.anticipo.findMany({
      where: { fecha: { gte: inicio, lt: fin } },
      select: { operarioId: true, monto: true, cuenta: true },
    });
  },

  periodo(anio: number, mes: number) {
    return prisma.periodo.findUnique({
      where: { anio_mes: { anio, mes } },
      include: { liquidaciones: { include: { operario: true } } },
    });
  },

  /** Liquidaciones del último Periodo cerrado ANTERIOR al mes → mapa
   *  claveSaldo(operarioId, cuenta) ⇒ saldoSalida (arrastre por cuenta). Busca
   *  hacia atrás (no solo el mes inmediato) para que el arrastre atraviese
   *  meses vacíos sin cerrar. */
  async saldosEntradaDesde(anio: number, mes: number): Promise<Map<string, number>> {
    const periodo = await prisma.periodo.findFirst({
      where: {
        estado: 'cerrado',
        OR: [{ anio: { lt: anio } }, { anio, mes: { lt: mes } }],
      },
      orderBy: [{ anio: 'desc' }, { mes: 'desc' }],
      include: {
        liquidaciones: { select: { operarioId: true, cuenta: true, saldoSalida: true } },
      },
    });
    const mapa = new Map<string, number>();
    for (const l of periodo?.liquidaciones ?? []) {
      mapa.set(claveSaldo(l.operarioId, l.cuenta), l.saldoSalida);
    }
    return mapa;
  },

  /** El Periodo cerrado más reciente de todos (o null si nunca se cerró un mes). */
  ultimoPeriodoCerrado() {
    return prisma.periodo.findFirst({
      where: { estado: 'cerrado' },
      orderBy: [{ anio: 'desc' }, { mes: 'desc' }],
      select: { anio: true, mes: true },
    });
  },

  /** ¿Hay dinero (cortes cerrados, anticipos, trabajos del servicio de corte,
   *  moldes, asistencia o envíos devueltos) en los meses ESTRICTAMENTE entre el
   *  último cierre y el mes dado? Si lo hay, cerrar el mes dado lo dejaría sin
   *  liquidar. */
  async hayMovimientosEntre(
    despuesDe: { anio: number; mes: number },
    antesDe: { anio: number; mes: number },
  ): Promise<boolean> {
    const inicio = new Date(Date.UTC(despuesDe.anio, despuesDe.mes, 1)); // mes siguiente al último cierre
    const fin = rangoMesUTC(antesDe.anio, antesDe.mes).inicio;
    if (inicio.getTime() >= fin.getTime()) return false;
    const enRango = { gte: inicio, lt: fin };
    const hallazgos = await Promise.all([
      prisma.corte.findFirst({
        where: { estado: 'cerrado', fechaCierre: enRango },
        select: { id: true },
      }),
      prisma.anticipo.findFirst({ where: { fecha: enRango }, select: { id: true } }),
      prisma.trabajoCorte.findFirst({ where: { fecha: enRango }, select: { id: true } }),
      prisma.pagoMolde.findFirst({ where: { fecha: enRango }, select: { id: true } }),
      prisma.asistencia.findFirst({ where: { fecha: enRango }, select: { id: true } }),
      prisma.envioServicio.findFirst({ where: { fechaDevolucion: enRango }, select: { id: true } }),
    ]);
    return hallazgos.some((h) => h !== null);
  },

  crearCierre(
    anio: number,
    mes: number,
    fechaCierre: Date,
    liquidaciones: Omit<Prisma.LiquidacionCreateManyPeriodoInput, 'id'>[],
  ) {
    return prisma.$transaction(async (tx) => {
      const periodo = await tx.periodo.create({
        data: { anio, mes, estado: 'cerrado', fechaCierre },
      });
      await tx.liquidacion.createMany({
        data: liquidaciones.map((l) => ({ ...l, periodoId: periodo.id })),
      });
      return periodo;
    });
  },
};
