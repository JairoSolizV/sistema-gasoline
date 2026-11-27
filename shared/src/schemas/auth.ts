import { z } from 'zod';
import { CLAVES_SECCION, NIVELES_PERMISO } from '../permisos.js';

// Sin usuario (o "admin") entra el administrador con la contraseña del .env.
export const loginSchema = z.object({
  usuario: z.string().trim().toLowerCase().max(30).optional(),
  password: z.string().min(1, 'Ingresá la contraseña'),
});

export type LoginInput = z.infer<typeof loginSchema>;

const permisosSchema = z.partialRecord(z.enum(CLAVES_SECCION), z.enum(NIVELES_PERMISO));

const nombreUsuario = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, 'El usuario: de 3 a 30 letras sin espacios ni acentos (ej. maria, almacen1)')
  .refine((u) => u !== 'admin', 'El usuario "admin" es del administrador');

const password = z.string().min(6, 'La contraseña debe tener al menos 6 caracteres').max(100);

export const crearUsuarioSchema = z.object({
  nombre: z.string().trim().min(1, 'Indicá el nombre').max(60),
  usuario: nombreUsuario,
  password,
  permisos: permisosSchema,
});

export const editarUsuarioSchema = z
  .object({
    nombre: z.string().trim().min(1, 'Indicá el nombre').max(60),
    password, // solo si se cambia
    permisos: permisosSchema,
    activo: z.boolean(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, { message: 'Nada que actualizar' });

export type CrearUsuarioInput = z.infer<typeof crearUsuarioSchema>;
export type EditarUsuarioInput = z.infer<typeof editarUsuarioSchema>;
