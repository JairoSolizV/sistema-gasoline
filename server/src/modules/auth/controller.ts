import type { Request, Response } from 'express';
import type { LoginInput } from '@taller/shared';
import { usuarioActual } from '../../middleware/auth.js';
import { ADMINISTRADOR, aSesion, authService } from './service.js';

export const authController = {
  async login(req: Request, res: Response) {
    const { usuario, password } = req.body as LoginInput;
    res.json({ data: await authService.login(usuario, password) });
  },

  /** Quién soy y qué puedo (el panel arma el menú con esto). */
  sesion(_req: Request, res: Response) {
    res.json({ data: aSesion(usuarioActual(res) ?? ADMINISTRADOR) });
  },
};
