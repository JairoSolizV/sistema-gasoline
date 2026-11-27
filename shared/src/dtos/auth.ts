import type { Permisos } from '../permisos.js';

/** Quién está usando el panel y qué puede hacer. */
export interface SesionDTO {
  nombre: string;
  usuario: string; // 'admin' para el administrador
  esAdmin: boolean;
  permisos: Permisos; // el administrador: vacío (puede todo)
}

export interface LoginRespuestaDTO {
  token: string;
  rol: 'admin' | 'usuario';
  sesion: SesionDTO;
}

export interface UsuarioDTO {
  id: string;
  nombre: string;
  usuario: string;
  activo: boolean;
  permisos: Permisos;
  creadoEn: string;
  ultimoIngreso: string | null;
}

/** Un cambio guardado en el sistema: quién, cuándo y en qué sección. */
export interface ActividadDTO {
  id: string;
  fecha: string;
  nombre: string; // quién (nombre del usuario o "Administrador")
  accion: 'creó' | 'cambió' | 'borró';
  seccion: string; // nombre legible de la sección
  ruta: string; // ej. "POST /anticipos"
}
