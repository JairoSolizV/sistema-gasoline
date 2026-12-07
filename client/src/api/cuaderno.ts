import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CrearAnotacionInput,
  CuadernoDiaDTO,
  EditarAnotacionInput,
  RendimientoSemanaDTO,
} from '@taller/shared';
import { api } from './client';

// Cuaderno diario de mano de obra (docs/PLAN_CUADERNO_DIARIO.md). Toda escritura
// devuelve el día actualizado; además cambia el corte (sus asignaciones) y lo
// ganado del mes (la noche se gana en su fecha).

export function useCuadernoDia(fecha: string) {
  return useQuery({
    queryKey: ['cuaderno', fecha],
    queryFn: () => api<CuadernoDiaDTO>(`/cuaderno?fecha=${fecha}`),
  });
}

function usarDiaActualizado() {
  const qc = useQueryClient();
  return (d: CuadernoDiaDTO) => {
    qc.setQueryData(['cuaderno', d.fecha], d);
    for (const k of ['corte', 'cortes', 'rendimiento', 'liquidacion', 'rendicion', 'dashboard', 'operarios']) {
      qc.invalidateQueries({ queryKey: [k] });
    }
  };
}

export function useAnotar() {
  const aplicar = usarDiaActualizado();
  return useMutation({
    mutationFn: (input: CrearAnotacionInput) =>
      api<CuadernoDiaDTO>('/cuaderno', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: aplicar,
  });
}

export function useEditarAnotacion() {
  const aplicar = usarDiaActualizado();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: EditarAnotacionInput }) =>
      api<CuadernoDiaDTO>(`/cuaderno/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
    onSuccess: aplicar,
  });
}

export function useBorrarAnotacion() {
  const aplicar = usarDiaActualizado();
  return useMutation({
    mutationFn: (id: string) => api<CuadernoDiaDTO>(`/cuaderno/${id}`, { method: 'DELETE' }),
    onSuccess: aplicar,
  });
}

/** Rendimiento de la semana (lunes a sábado) del día dado. */
export function useRendimiento(fecha: string) {
  return useQuery({
    queryKey: ['rendimiento', fecha],
    queryFn: () => api<RendimientoSemanaDTO>(`/cuaderno/rendimiento?fecha=${fecha}`),
  });
}
