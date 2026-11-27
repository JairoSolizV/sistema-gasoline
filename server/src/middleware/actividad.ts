// Registro de actividad: cada cambio que se guardó bien (POST/PUT/PATCH/DELETE
// con respuesta < 400) queda con quién lo hizo y en qué sección. Las consultas no.
import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { esParaTodos, seccionDeCambio } from './permisos.js';
import { usuarioActual } from './auth.js';

const CAMBIOS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function registrarActividad(req: Request, res: Response, next: NextFunction) {
  // sacar un PDF no cambia nada: no se registra
  if (!CAMBIOS.has(req.method) || esParaTodos(req.method, req.path)) return next();
  const ruta = req.path; // relativa a /api/v1, sin la consulta
  const metodo = req.method;
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    const u = usuarioActual(res);
    if (!u) return;
    prisma.registroActividad
      .create({ data: { usuarioId: u.id, nombre: u.nombre, metodo, ruta, seccion: seccionDeCambio(ruta) } })
      .catch((e: unknown) => console.error('No se pudo registrar la actividad', e));
  });
  next();
}
