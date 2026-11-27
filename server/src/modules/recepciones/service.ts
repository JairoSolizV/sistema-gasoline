// Recepción de insumos y telas sin precio (docs/PLAN_USUARIOS.md §4): quien
// recibe la mercadería registra qué llegó, cuánto y de quién; NO ve precios,
// compras ni costos. Suma al stock y al kárdex al instante. Quien compra la
// completa con el precio desde Compras y pasa a ser una compra común
// (costosService.crearCompra con recepcionId).
import { dateADia, diaADate, type InsumoRecepcionDTO, type RecepcionDTO, type RecepcionInput } from '@taller/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errors.js';
import { STOCK_VACIO, stockPorInsumo } from '../costos/produccion.js';

const incluir = { insumo: { select: { id: true, nombre: true, unidad: true } } } as const;
type RecepcionConInsumo = Prisma.RecepcionInsumoGetPayload<{ include: typeof incluir }>;

const aDTO = (r: RecepcionConInsumo): RecepcionDTO => ({
  id: r.id,
  insumo: r.insumo,
  fecha: dateADia(r.fecha),
  cantidad: r.cantidad,
  proveedor: r.proveedor,
  codigoCorte: r.codigoCorte,
  notas: r.notas,
  registradoPor: r.registradoPor,
  creadoEn: r.creadoEn.toISOString(),
});

export const recepcionesService = {
  /** Insumos activos con su stock, SIN ningún dato de plata. */
  async insumos(): Promise<InsumoRecepcionDTO[]> {
    const [insumos, stock] = await Promise.all([
      prisma.insumo.findMany({
        where: { activo: true },
        orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
        select: { id: true, nombre: true, categoria: true, unidad: true, color: true },
      }),
      stockPorInsumo(),
    ]);
    return insumos.map((i) => ({ ...i, stock: (stock.get(i.id) ?? STOCK_VACIO).stock }));
  },

  /** Las que esperan precio, de la más nueva a la más vieja. */
  async listar(): Promise<RecepcionDTO[]> {
    const rs = await prisma.recepcionInsumo.findMany({
      orderBy: [{ fecha: 'desc' }, { creadoEn: 'desc' }],
      include: incluir,
    });
    return rs.map(aDTO);
  },

  async crear(input: RecepcionInput, registradoPor: string): Promise<RecepcionDTO> {
    const insumo = await prisma.insumo.findUnique({ where: { id: input.insumoId } });
    if (!insumo || !insumo.activo) throw new AppError('NO_ENCONTRADO', 'Insumo no encontrado o desactivado', 404);
    const r = await prisma.recepcionInsumo.create({
      data: {
        insumoId: input.insumoId,
        fecha: diaADate(input.fecha),
        cantidad: input.cantidad,
        proveedor: input.proveedor,
        codigoCorte: input.codigoCorte ?? null,
        notas: input.notas ?? null,
        registradoPor,
      },
      include: incluir,
    });
    return aDTO(r);
  },

  async eliminar(id: string): Promise<void> {
    const r = await prisma.recepcionInsumo.findUnique({ where: { id } });
    if (!r) throw new AppError('NO_ENCONTRADO', 'La recepción ya fue completada o quitada', 404);
    await prisma.recepcionInsumo.delete({ where: { id } });
  },
};
