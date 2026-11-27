import { useMutation, useQuery } from '@tanstack/react-query';
import { seccionDeRuta, tienePermiso, type LoginRespuestaDTO, type NivelPermiso, type Seccion, type SesionDTO } from '@taller/shared';
import { api, tokenStore } from './client';

export function useLogin() {
  return useMutation({
    mutationFn: (datos: { usuario: string; password: string }) =>
      api<LoginRespuestaDTO>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ usuario: datos.usuario.trim() || undefined, password: datos.password }),
      }),
    onSuccess: (data) => tokenStore.set(data.token),
  });
}

/** Quién está usando el panel y qué puede (los permisos se leen del servidor). */
export function useSesion() {
  return useQuery({
    queryKey: ['sesion'],
    queryFn: () => api<SesionDTO>('/auth/sesion'),
    staleTime: 60_000,
  });
}

/** ¿Puede la sesión ver/editar esta sección? El administrador, siempre. */
export function puede(sesion: SesionDTO | undefined, seccion: Seccion, nivel: NivelPermiso = 'ver'): boolean {
  if (!sesion) return false;
  return sesion.esAdmin || tienePermiso(sesion.permisos, seccion, nivel);
}

/** Hook corto para las pantallas: ¿puedo editar la sección de esta ruta? */
export function usePuedeEditar(seccion: Seccion): boolean {
  const { data } = useSesion();
  return puede(data, seccion, 'editar');
}

export { seccionDeRuta };

export function logout() {
  tokenStore.clear();
  window.location.href = '/login';
}
