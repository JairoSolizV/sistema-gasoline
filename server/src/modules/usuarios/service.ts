// Usuarios del panel (docs/PLAN_USUARIOS.md): los crea y administra solo el
// administrador. Baja lógica (activo=false): el usuario no puede entrar más y lo
// que cargó queda con su nombre. Borrado físico solo si nunca guardó nada.
import type {
  ActividadDTO,
  CrearUsuarioInput,
  EditarUsuarioInput,
  Permisos,
  UsuarioDTO,
} from '@taller/shared';
import type { Usuario } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { hashPassword } from '../../lib/password.js';
import { AppError } from '../../middleware/errors.js';

const aDTO = (u: Usuario): UsuarioDTO => ({
  id: u.id,
  nombre: u.nombre,
  usuario: u.usuario,
  activo: u.activo,
  permisos: u.permisos as Permisos,
  creadoEn: u.creadoEn.toISOString(),
  ultimoIngreso: u.ultimoIngreso ? u.ultimoIngreso.toISOString() : null,
});

async function obtenerOError(id: string): Promise<Usuario> {
  const u = await prisma.usuario.findUnique({ where: { id } });
  if (!u) throw new AppError('NO_ENCONTRADO', 'Usuario no encontrado', 404);
  return u;
}

const ACCION: Record<string, ActividadDTO['accion']> = {
  POST: 'creó',
  PUT: 'cambió',
  PATCH: 'cambió',
  DELETE: 'borró',
};

export const usuariosService = {
  async listar(): Promise<UsuarioDTO[]> {
    const us = await prisma.usuario.findMany({ orderBy: [{ activo: 'desc' }, { nombre: 'asc' }] });
    return us.map(aDTO);
  },

  async crear(input: CrearUsuarioInput): Promise<UsuarioDTO> {
    if (await prisma.usuario.findUnique({ where: { usuario: input.usuario } })) {
      throw new AppError('DUPLICADO', `Ya existe el usuario "${input.usuario}"`, 409);
    }
    const u = await prisma.usuario.create({
      data: {
        nombre: input.nombre,
        usuario: input.usuario,
        passwordHash: await hashPassword(input.password),
        permisos: input.permisos,
      },
    });
    return aDTO(u);
  },

  async editar(id: string, input: EditarUsuarioInput): Promise<UsuarioDTO> {
    await obtenerOError(id);
    const u = await prisma.usuario.update({
      where: { id },
      data: {
        ...(input.nombre !== undefined ? { nombre: input.nombre } : {}),
        ...(input.permisos !== undefined ? { permisos: input.permisos } : {}),
        ...(input.activo !== undefined ? { activo: input.activo } : {}),
        ...(input.password !== undefined ? { passwordHash: await hashPassword(input.password) } : {}),
      },
    });
    return aDTO(u);
  },

  async eliminar(id: string): Promise<void> {
    const u = await obtenerOError(id);
    if (u.activo) {
      throw new AppError('USUARIO_ACTIVO', 'Primero dá de baja al usuario; recién después se puede borrar', 409);
    }
    if (await prisma.registroActividad.count({ where: { usuarioId: id } })) {
      throw new AppError(
        'USUARIO_CON_HISTORIAL',
        'Este usuario ya guardó cambios en el sistema: queda dado de baja para conservar quién hizo qué',
        409,
      );
    }
    await prisma.usuario.delete({ where: { id } });
  },

  async actividad(usuarioId?: string): Promise<ActividadDTO[]> {
    const filas = await prisma.registroActividad.findMany({
      where: usuarioId === undefined ? {} : { usuarioId: usuarioId === 'admin' ? null : usuarioId },
      orderBy: { fecha: 'desc' },
      take: 300,
    });
    return filas.map((f) => ({
      id: f.id,
      fecha: f.fecha.toISOString(),
      nombre: f.nombre,
      accion: ACCION[f.metodo] ?? 'cambió',
      seccion: f.seccion,
      ruta: `${f.metodo} ${f.ruta}`,
    }));
  },
};
