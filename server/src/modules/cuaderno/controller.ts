// HTTP puro: lee lo validado, llama al service, responde { data } (ARQUITECTURA §2.1).
import type { Request, Response } from 'express';
import type { CrearAnotacionInput, EditarAnotacionInput } from '@taller/shared';
import { cuadernoService } from './service.js';

export const cuadernoController = {
  async rendimiento(_req: Request, res: Response) {
    const { fecha } = res.locals.query as { fecha: string };
    res.json({ data: await cuadernoService.rendimiento(fecha) });
  },

  async dia(_req: Request, res: Response) {
    const { fecha } = res.locals.query as { fecha: string };
    res.json({ data: await cuadernoService.dia(fecha) });
  },

  async crear(req: Request, res: Response) {
    res.status(201).json({ data: await cuadernoService.crear(req.body as CrearAnotacionInput) });
  },

  async editar(req: Request, res: Response) {
    res.json({ data: await cuadernoService.editar(String(req.params.id), req.body as EditarAnotacionInput) });
  },

  async borrar(req: Request, res: Response) {
    res.json({ data: await cuadernoService.borrar(String(req.params.id)) });
  },
};
