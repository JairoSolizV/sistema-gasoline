import { Router, type Request, type Response } from 'express';
import { recepcionInputSchema, type RecepcionInput } from '@taller/shared';
import { validar } from '../../middleware/validate.js';
import { usuarioActual } from '../../middleware/auth.js';
import { recepcionesService } from './service.js';

export const recepcionesRouter = Router();

recepcionesRouter.get('/insumos', async (_req: Request, res: Response) => {
  res.json({ data: await recepcionesService.insumos() });
});
recepcionesRouter.get('/', async (_req: Request, res: Response) => {
  res.json({ data: await recepcionesService.listar() });
});
recepcionesRouter.post('/', validar(recepcionInputSchema), async (req: Request, res: Response) => {
  const quien = usuarioActual(res)?.nombre ?? 'Administrador';
  res.status(201).json({ data: await recepcionesService.crear(req.body as RecepcionInput, quien) });
});
recepcionesRouter.delete('/:id', async (req: Request, res: Response) => {
  await recepcionesService.eliminar(String(req.params.id));
  res.json({ data: { eliminado: true } });
});
