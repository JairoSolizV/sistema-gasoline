import { Router, type Request, type Response } from 'express';
import { crearUsuarioSchema, editarUsuarioSchema } from '@taller/shared';
import type { CrearUsuarioInput, EditarUsuarioInput } from '@taller/shared';
import { validar } from '../../middleware/validate.js';
import { usuariosService } from './service.js';

// Todo /usuarios es solo del administrador (middleware/permisos.ts).
export const usuariosRouter = Router();

usuariosRouter.get('/', async (_req: Request, res: Response) => {
  res.json({ data: await usuariosService.listar() });
});
usuariosRouter.get('/actividad', async (req: Request, res: Response) => {
  const u = typeof req.query.usuarioId === 'string' ? req.query.usuarioId : undefined;
  res.json({ data: await usuariosService.actividad(u) });
});
usuariosRouter.post('/', validar(crearUsuarioSchema), async (req: Request, res: Response) => {
  res.status(201).json({ data: await usuariosService.crear(req.body as CrearUsuarioInput) });
});
usuariosRouter.patch('/:id', validar(editarUsuarioSchema), async (req: Request, res: Response) => {
  res.json({ data: await usuariosService.editar(String(req.params.id), req.body as EditarUsuarioInput) });
});
usuariosRouter.delete('/:id', async (req: Request, res: Response) => {
  await usuariosService.eliminar(String(req.params.id));
  res.json({ data: { eliminado: true } });
});
