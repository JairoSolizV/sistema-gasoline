import { Router } from 'express';
import {
  crearAnotacionSchema,
  cuadernoQuerySchema,
  editarAnotacionSchema,
  rendimientoQuerySchema,
} from '@taller/shared';
import { validar } from '../../middleware/validate.js';
import { cuadernoController } from './controller.js';

// Cuaderno diario de mano de obra (docs/PLAN_CUADERNO_DIARIO.md). Toda
// escritura devuelve el día actualizado, que es lo que muestra la pantalla.
export const cuadernoRouter = Router();

cuadernoRouter.get('/', validar(cuadernoQuerySchema, 'query'), cuadernoController.dia);
cuadernoRouter.get('/rendimiento', validar(rendimientoQuerySchema, 'query'), cuadernoController.rendimiento);
cuadernoRouter.post('/', validar(crearAnotacionSchema), cuadernoController.crear);
cuadernoRouter.patch('/:id', validar(editarAnotacionSchema), cuadernoController.editar);
cuadernoRouter.delete('/:id', cuadernoController.borrar);
