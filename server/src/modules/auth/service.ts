// Auth (docs/PLAN_USUARIOS.md). El administrador entra con ADMIN_PASSWORD del
// .env (usuario "admin" o vacío) y puede todo. Los demás usuarios los crea él,
// con contraseña propia y permisos por sección. JWT de 30 días; los permisos de
// un usuario se leen de la BD en cada pedido, así que quitar un permiso o dar de
// baja a alguien vale al instante, sin esperar a que venza su token.
import jwt from 'jsonwebtoken';
import type { LoginRespuestaDTO, Permisos, SesionDTO } from '@taller/shared';
import { AppError } from '../../middleware/errors.js';
import { prisma } from '../../lib/prisma.js';
import { igualesSeguro, verificarPassword } from '../../lib/password.js';

export type TokenPayload = { rol: 'admin' } | { rol: 'usuario'; uid: string };

/** Quién hace el pedido (res.locals.usuario). */
export interface UsuarioActual {
  id: string | null; // null = administrador
  nombre: string;
  usuario: string;
  esAdmin: boolean;
  permisos: Permisos;
}

export const ADMINISTRADOR: UsuarioActual = {
  id: null,
  nombre: 'Administrador',
  usuario: 'admin',
  esAdmin: true,
  permisos: {},
};

function secreto(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET no definida');
  return s;
}

export function firmarToken(payload: TokenPayload = { rol: 'admin' }): string {
  return jwt.sign(payload, secreto(), { expiresIn: '30d' });
}

export function verificarToken(token: string): TokenPayload {
  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(token, secreto());
  } catch {
    throw new AppError('NO_AUTORIZADO', 'Token inválido o expirado', 401);
  }
  if (typeof payload !== 'string' && payload.rol === 'admin') return { rol: 'admin' };
  if (typeof payload !== 'string' && payload.rol === 'usuario' && typeof payload.uid === 'string') {
    return { rol: 'usuario', uid: payload.uid };
  }
  throw new AppError('NO_AUTORIZADO', 'Token inválido', 401);
}

/** Del token al usuario con sus permisos de hoy (401 si lo dieron de baja). */
export async function usuarioDeToken(payload: TokenPayload): Promise<UsuarioActual> {
  if (payload.rol === 'admin') return ADMINISTRADOR;
  const u = await prisma.usuario.findUnique({ where: { id: payload.uid } });
  if (!u || !u.activo) {
    throw new AppError('NO_AUTORIZADO', 'Tu usuario fue dado de baja o ya no existe', 401);
  }
  return { id: u.id, nombre: u.nombre, usuario: u.usuario, esAdmin: false, permisos: u.permisos as Permisos };
}

export const aSesion = (u: UsuarioActual): SesionDTO => ({
  nombre: u.nombre,
  usuario: u.usuario,
  esAdmin: u.esAdmin,
  permisos: u.permisos,
});

const CREDENCIALES = () => new AppError('CREDENCIALES', 'Usuario o contraseña incorrectos', 401);

export const authService = {
  async login(usuario: string | undefined, password: string): Promise<LoginRespuestaDTO> {
    if (!usuario || usuario === 'admin') {
      const esperado = process.env.ADMIN_PASSWORD;
      if (!esperado) throw new Error('ADMIN_PASSWORD no definida');
      if (!igualesSeguro(password, esperado)) {
        throw new AppError('CREDENCIALES', 'Contraseña incorrecta', 401);
      }
      return { token: firmarToken({ rol: 'admin' }), rol: 'admin', sesion: aSesion(ADMINISTRADOR) };
    }
    const u = await prisma.usuario.findUnique({ where: { usuario } });
    if (!u || !(await verificarPassword(password, u.passwordHash))) throw CREDENCIALES();
    if (!u.activo) throw new AppError('CREDENCIALES', 'Tu usuario está dado de baja', 401);
    await prisma.usuario.update({ where: { id: u.id }, data: { ultimoIngreso: new Date() } });
    const actual = await usuarioDeToken({ rol: 'usuario', uid: u.id });
    return { token: firmarToken({ rol: 'usuario', uid: u.id }), rol: 'usuario', sesion: aSesion(actual) };
  },
};
