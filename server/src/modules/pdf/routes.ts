import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { validar } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errors.js';
import { generarPdf } from './service.js';

export const pdfRouter = Router();

const pdfSchema = z.object({
  html: z.string().min(1).max(20_000_000),
  /** la hoja tiene que salir en una sola página (ej. ficha de costo): se achica hasta que entre */
  unaHoja: z.boolean().optional(),
});

// Cualquier usuario con sesión: el PDF es la misma hoja que ya ve en pantalla
// (middleware/permisos.ts lo deja pasar sin sección).
pdfRouter.post('/', validar(pdfSchema), async (req: Request, res: Response) => {
  let pdf: Uint8Array;
  try {
    const { html, unaHoja } = req.body as z.infer<typeof pdfSchema>;
    pdf = await generarPdf(html, { unaHoja });
  } catch (e) {
    console.error('No se pudo generar el PDF', e);
    throw new AppError('PDF_FALLO', 'No se pudo generar el PDF. Probá de nuevo o usá Imprimir.', 500);
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'no-store');
  res.send(Buffer.from(pdf));
});
