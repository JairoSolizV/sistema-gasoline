import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ActividadDTO, CrearUsuarioInput, EditarUsuarioInput, UsuarioDTO } from '@taller/shared';
import { api } from './client';

export const useUsuarios = () =>
  useQuery({ queryKey: ['usuarios'], queryFn: () => api<UsuarioDTO[]>('/usuarios') });

export const useActividad = (usuarioId?: string) =>
  useQuery({
    queryKey: ['usuarios', 'actividad', usuarioId ?? 'todos'],
    queryFn: () => api<ActividadDTO[]>(`/usuarios/actividad${usuarioId ? `?usuarioId=${usuarioId}` : ''}`),
  });

export function useGuardarUsuario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: CrearUsuarioInput | EditarUsuarioInput }) =>
      id
        ? api<UsuarioDTO>(`/usuarios/${id}`, { method: 'PATCH', body: JSON.stringify(input) })
        : api<UsuarioDTO>('/usuarios', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['usuarios'] }),
  });
}

export function useEliminarUsuario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ eliminado: boolean }>(`/usuarios/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['usuarios'] }),
  });
}
