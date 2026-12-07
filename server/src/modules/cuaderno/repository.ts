// Único acceso a Prisma del cuaderno diario (docs/PLAN_CUADERNO_DIARIO.md).
import type { EstadoCorteOp, Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';

const corteSelect = {
  id: true,
  codigo: true,
  subcodigo: true,
  estado: true,
  historico: true,
  tallas: true,
  cortePorTalla: true,
  plusPorTalla: true,
  version: { select: { modelo: { select: { nombre: true } } } },
} satisfies Prisma.CorteSelect;

const operacionInclude = {
  corte: { select: corteSelect },
  asignaciones: { select: { id: true, operarioId: true, cantidad: true, tallas: true } },
} satisfies Prisma.CorteOperacionInclude;

const anotacionInclude = {
  operario: { select: { id: true, nombre: true } },
  corteOperacion: { include: operacionInclude },
} satisfies Prisma.AsignacionInclude;

export type OperacionConCorte = Prisma.CorteOperacionGetPayload<{ include: typeof operacionInclude }>;
export type AnotacionConDetalle = Prisma.AsignacionGetPayload<{ include: typeof anotacionInclude }>;

export const cuadernoRepository = {
  configuracion() {
    return prisma.configuracion.findUnique({ where: { id: 1 } });
  },

  operacion(id: string) {
    return prisma.corteOperacion.findUnique({ where: { id }, include: operacionInclude });
  },

  anotacion(id: string) {
    return prisma.asignacion.findUnique({ where: { id }, include: anotacionInclude });
  },

  /** Lo anotado en el cuaderno un día (día y noche). */
  delDia(fecha: Date) {
    return prisma.asignacion.findMany({
      where: { fecha, turno: { not: null } },
      include: anotacionInclude,
      orderBy: [
        { turno: 'asc' },
        { operario: { nombre: 'asc' } },
        { corteOperacion: { corte: { codigo: 'asc' } } },
        { corteOperacion: { orden: 'asc' } },
      ],
    });
  },

  /** Lo anotado en el cuaderno entre dos días [desde, hasta) — rendimiento. */
  entre(desde: Date, hasta: Date) {
    return prisma.asignacion.findMany({
      where: { fecha: { gte: desde, lt: hasta }, turno: { not: null } },
      include: anotacionInclude,
      orderBy: [{ fecha: 'asc' }, { turno: 'asc' }, { corteOperacion: { orden: 'asc' } }],
    });
  },

  crear(data: Prisma.AsignacionUncheckedCreateInput, estado: EstadoCorteOp) {
    return prisma.$transaction([
      prisma.asignacion.create({ data }),
      prisma.corteOperacion.update({ where: { id: data.corteOperacionId }, data: { estado } }),
    ]);
  },

  editar(
    id: string,
    data: { cantidad: number; tallas: number[]; total: number },
    corteOperacionId: string,
    estado: EstadoCorteOp,
  ) {
    return prisma.$transaction([
      prisma.asignacion.update({ where: { id }, data }),
      prisma.corteOperacion.update({ where: { id: corteOperacionId }, data: { estado } }),
    ]);
  },

  borrar(id: string, corteOperacionId: string, estado: EstadoCorteOp) {
    return prisma.$transaction([
      prisma.asignacion.delete({ where: { id } }),
      prisma.corteOperacion.update({ where: { id: corteOperacionId }, data: { estado } }),
    ]);
  },
};
