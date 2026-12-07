import { z } from 'zod';
import { esDiaValido } from '../dias.js';

// Cuaderno diario de mano de obra (docs/PLAN_CUADERNO_DIARIO.md): cada
// anotación es una asignación con día y turno.

export const TURNOS = ['dia', 'noche'] as const;
export type Turno = (typeof TURNOS)[number];
export const ETIQUETA_TURNO: Record<Turno, string> = { dia: 'Día', noche: 'Noche' };

const diaSchema = z.string().refine(esDiaValido, 'Fecha inválida (aaaa-mm-dd)');

export const crearAnotacionSchema = z.object({
  fecha: diaSchema,
  turno: z.enum(TURNOS),
  operarioId: z.uuid(),
  corteOperacionId: z.uuid(),
  cantidad: z.number().int().min(1, 'La cantidad debe ser mayor a 0'),
  esMaestroExterno: z.boolean().default(false),
  // tallas que hizo (opcional): la cantidad pasa a ser las prendas de esas tallas
  tallas: z.array(z.number().int().min(0)).max(40).default([]),
});

/** Corregir una anotación: cantidad y tallas. Para cambiar el día, el turno,
 *  el operario o la operación se borra y se anota de nuevo. */
export const editarAnotacionSchema = z.object({
  cantidad: z.number().int().min(1, 'La cantidad debe ser mayor a 0'),
  tallas: z.array(z.number().int().min(0)).max(40).default([]),
});

export const cuadernoQuerySchema = z.object({ fecha: diaSchema });

/** Semana del reporte de rendimiento: cualquier día de la semana (lun–sáb). */
export const rendimientoQuerySchema = z.object({ fecha: diaSchema });

export type CrearAnotacionInput = z.infer<typeof crearAnotacionSchema>;
export type EditarAnotacionInput = z.infer<typeof editarAnotacionSchema>;
