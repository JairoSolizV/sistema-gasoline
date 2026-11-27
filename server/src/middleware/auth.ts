// requireAuth: token válido → res.locals.usuario (UsuarioActual, con sus permisos
// de hoy). autorizar: el usuario tiene permiso para ESTE pedido según la tabla de
// middleware/permisos.ts (el administrador pasa siempre).
import type { NextFunction, Request, Response } from 'express';
import { AppError } from './errors.js';
import { usuarioDeToken, verificarToken, type UsuarioActual } from '../modules/auth/service.js';
import { permitido } from './permisos.js';

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new AppError('NO_AUTORIZADO', 'Falta autenticación', 401);
  }
  const payload = verificarToken(header.slice(7)); // lanza 401 si inválido
  res.locals.usuario = await usuarioDeToken(payload);
  next();
}

/** Corre después de requireAuth, con la ruta relativa a /api/v1. */
export function autorizar(req: Request, res: Response, next: NextFunction) {
  const usuario = res.locals.usuario as UsuarioActual;
  if (!permitido(usuario, req.method, req.path)) {
    throw new AppError('PROHIBIDO', 'No tenés permiso para esta sección o acción. Pedíselo al administrador.', 403);
  }
  next();
}

/** Quién hace el pedido; sin auth (tests de módulos) es el administrador. */
export function usuarioActual(res: Response): UsuarioActual | undefined {
  return res.locals.usuario as UsuarioActual | undefined;
}
