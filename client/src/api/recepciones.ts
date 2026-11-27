import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InsumoRecepcionDTO, RecepcionDTO, RecepcionInput } from '@taller/shared';
import { api } from './client';

// Recepción de insumos y telas sin precio (docs/PLAN_USUARIOS.md §4).
export const useInsumosRecepcion = () =>
  useQuery({ queryKey: ['recepciones', 'insumos'], queryFn: () => api<InsumoRecepcionDTO[]>('/recepciones/insumos') });

export const useRecepciones = (activo = true) =>
  useQuery({ queryKey: ['recepciones', 'lista'], queryFn: () => api<RecepcionDTO[]>('/recepciones'), enabled: activo });

function useInvalidar() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['recepciones'] }),
      qc.invalidateQueries({ queryKey: ['costos'] }), // stock y kárdex
    ]);
}

export function useCrearRecepcion() {
  const onSuccess = useInvalidar();
  return useMutation({
    mutationFn: (input: RecepcionInput) =>
      api<RecepcionDTO>('/recepciones', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess,
  });
}

export function useEliminarRecepcion() {
  const onSuccess = useInvalidar();
  return useMutation({
    mutationFn: (id: string) => api<{ eliminado: boolean }>(`/recepciones/${id}`, { method: 'DELETE' }),
    onSuccess,
  });
}
