import { useState } from 'react';
import { SECCIONES, type NivelPermiso, type Permisos, type Seccion, type UsuarioDTO } from '@taller/shared';
import { useActividad, useEliminarUsuario, useGuardarUsuario, useUsuarios } from '../../api/usuarios';
import { ErrorApi } from '../../api/client';
import { Modal } from '../../components/Modal';
import { TABLA } from '../../components/tabla';

const claseInput =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-acento';
const mensaje = (e: unknown) => (e instanceof ErrorApi ? e.message : 'Error al guardar');
const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es-BO', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });

const AREAS: Record<string, string> = {
  general: 'General',
  costos: 'Costos',
  compras: 'Compras',
  produccion: 'Producción',
  personal: 'Personal',
  ventas: 'Ventas',
  finanzas: 'Finanzas',
};

// Atajos para no marcar sección por sección (se pueden ajustar después).
const PERFILES: { nombre: string; ayuda: string; permisos: Permisos }[] = [
  {
    nombre: 'Encargada de producción',
    ayuda: 'modelos, operarios, cortes, anticipos y asistencia',
    permisos: {
      cortes: 'editar',
      modelos: 'editar',
      plantillas: 'editar',
      catalogo: 'editar',
      asistencia: 'editar',
      operarios: 'editar',
      anticipos: 'editar',
      liquidacion: 'ver',
      rendicion: 'ver',
    },
  },
  {
    nombre: 'Almacén',
    ayuda: 'solo recibe insumos y telas, sin precios',
    permisos: { recepcion: 'editar' },
  },
];

const resumen = (p: Permisos) => {
  const n = Object.keys(p).length;
  return n === 0 ? 'sin secciones' : `${n} sección${n === 1 ? '' : 'es'}`;
};

/** Usuarios del panel (docs/PLAN_USUARIOS.md): solo el administrador entra acá. */
export function UsuariosPage() {
  const { data: usuarios, isLoading } = useUsuarios();
  const [editar, setEditar] = useState<UsuarioDTO | 'nuevo' | null>(null);
  const [borrar, setBorrar] = useState<UsuarioDTO | null>(null);
  const [filtro, setFiltro] = useState('');
  const guardar = useGuardarUsuario();

  return (
    <div className="p-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Usuarios</h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-500">
            Cada persona entra con su usuario y contraseña y ve solo las secciones que le marques. Vos seguís entrando
            como administrador, con la contraseña de siempre. Liquidar el mes, la configuración y esta pantalla son
            solo tuyas.
          </p>
        </div>
        <button
          onClick={() => setEditar('nuevo')}
          className="rounded-lg bg-acento px-4 py-2 text-sm font-semibold whitespace-nowrap text-white hover:bg-[#265dc2]"
        >
          + Nuevo usuario
        </button>
      </div>

      <div className={`mt-5 ${TABLA.contenedor}`}>
        <table className="text-sm">
          <thead className={TABLA.cabecera}>
            <tr className={TABLA.filaCabecera}>
              <th className="px-4 py-2.5">Nombre</th>
              <th className="px-3 py-2.5">Usuario</th>
              <th className="px-3 py-2.5">Puede usar</th>
              <th className="px-3 py-2.5">Último ingreso</th>
              <th className="px-3 py-2.5">Estado</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-gray-500">
                  Cargando…
                </td>
              </tr>
            )}
            {usuarios?.map((u) => (
              <tr key={u.id} className={`${TABLA.fila} ${u.activo ? '' : 'text-gray-400'}`}>
                <td className="px-4 py-2 font-medium">{u.nombre}</td>
                <td className="mono px-3 py-2">{u.usuario}</td>
                <td className="max-w-[320px] px-3 py-2 text-xs text-gray-600">
                  {SECCIONES.filter((s) => u.permisos[s.clave])
                    .map((s) => `${s.nombre}${u.permisos[s.clave] === 'ver' ? ' (ver)' : ''}`)
                    .join(', ') || resumen(u.permisos)}
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap text-gray-500">
                  {u.ultimoIngreso ? fechaHora(u.ultimoIngreso) : 'nunca'}
                </td>
                <td className="px-3 py-2">
                  {u.activo ? (
                    <span className="rounded-full bg-ok-suave px-2 py-0.5 text-[11px] font-semibold text-ok">activo</span>
                  ) : (
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-500">de baja</span>
                  )}
                </td>
                <td className="px-3 py-2 text-right text-[13px] font-medium whitespace-nowrap">
                  <button onClick={() => setEditar(u)} className="mr-3 text-acento hover:underline">
                    Editar
                  </button>
                  <button
                    onClick={() => guardar.mutate({ id: u.id, input: { activo: !u.activo } })}
                    className="mr-3 text-gray-600 hover:underline"
                  >
                    {u.activo ? 'Dar de baja' : 'Reactivar'}
                  </button>
                  {!u.activo && (
                    <button onClick={() => setBorrar(u)} className="text-error hover:underline">
                      Borrar
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {usuarios?.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-10 text-center text-gray-500">
                  Todavía no hay usuarios. Creá uno con “+ Nuevo usuario”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {guardar.error != null && !editar && (
        <p className="mt-3 rounded-lg bg-error-suave px-3 py-2 text-xs text-error">{mensaje(guardar.error)}</p>
      )}

      <div className="mt-8 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Actividad reciente</h2>
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm">
          <option value="">Todos</option>
          <option value="admin">Administrador</option>
          {usuarios?.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nombre}
            </option>
          ))}
        </select>
      </div>
      <Actividad usuarioId={filtro || undefined} />

      {editar && <ModalUsuario usuario={editar === 'nuevo' ? null : editar} onCerrar={() => setEditar(null)} />}
      {borrar && <ModalBorrar usuario={borrar} onCerrar={() => setBorrar(null)} />}
    </div>
  );
}

function Actividad({ usuarioId }: { usuarioId?: string }) {
  const { data, isLoading } = useActividad(usuarioId);
  return (
    <div className={`mt-2 ${TABLA.contenedor}`}>
      <table className="text-sm">
        <thead className={TABLA.cabecera}>
          <tr className={TABLA.filaCabecera}>
            <th className="px-4 py-2.5">Cuándo</th>
            <th className="px-3 py-2.5">Quién</th>
            <th className="px-3 py-2.5">Qué</th>
            <th className="px-3 py-2.5">Detalle</th>
          </tr>
        </thead>
        <tbody>
          {isLoading && (
            <tr>
              <td colSpan={4} className="px-5 py-6 text-center text-gray-500">
                Cargando…
              </td>
            </tr>
          )}
          {data?.map((a) => (
            <tr key={a.id} className={TABLA.fila}>
              <td className="px-4 py-1.5 text-xs whitespace-nowrap text-gray-500">{fechaHora(a.fecha)}</td>
              <td className="px-3 py-1.5 font-medium">{a.nombre}</td>
              <td className="px-3 py-1.5">
                {a.accion} en <strong>{a.seccion}</strong>
              </td>
              <td className="mono px-3 py-1.5 text-[11px] text-gray-400">{a.ruta}</td>
            </tr>
          ))}
          {data?.length === 0 && (
            <tr>
              <td colSpan={4} className="px-5 py-6 text-center text-gray-500">
                Sin cambios registrados todavía.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function ModalUsuario({ usuario, onCerrar }: { usuario: UsuarioDTO | null; onCerrar: () => void }) {
  const guardar = useGuardarUsuario();
  const [nombre, setNombre] = useState(usuario?.nombre ?? '');
  const [login, setLogin] = useState(usuario?.usuario ?? '');
  const [password, setPassword] = useState('');
  const [permisos, setPermisos] = useState<Permisos>(usuario?.permisos ?? {});
  const [error, setError] = useState<string | null>(null);

  const fijar = (s: Seccion, nivel: NivelPermiso | null) =>
    setPermisos((p) => {
      const nuevo = { ...p };
      if (nivel) nuevo[s] = nivel;
      else delete nuevo[s];
      return nuevo;
    });

  const onGuardar = async () => {
    setError(null);
    if (!nombre.trim()) return setError('Indicá el nombre');
    if (!usuario && !/^[a-z0-9._-]{3,30}$/.test(login.trim().toLowerCase())) {
      return setError('El usuario: de 3 a 30 letras o números, sin espacios ni acentos (ej. maria)');
    }
    if (!usuario && password.length < 6) return setError('La contraseña debe tener al menos 6 caracteres');
    if (usuario && password && password.length < 6) return setError('La contraseña nueva debe tener al menos 6 caracteres');
    try {
      await guardar.mutateAsync(
        usuario
          ? { id: usuario.id, input: { nombre, permisos, ...(password ? { password } : {}) } }
          : { id: null, input: { nombre, usuario: login.trim().toLowerCase(), password, permisos } },
      );
      onCerrar();
    } catch (e) {
      setError(mensaje(e));
    }
  };

  const areas = [...new Set(SECCIONES.map((s) => s.area))];

  return (
    <Modal onCerrar={onCerrar} ancho="max-w-2xl">
      <h2 className="text-lg font-semibold">{usuario ? `Editar a ${usuario.nombre}` : 'Nuevo usuario'}</h2>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-sm font-medium">Nombre</label>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="ej. María" className={claseInput} />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">Usuario</label>
          <input
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            disabled={!!usuario}
            autoCapitalize="none"
            placeholder="ej. maria"
            className={`${claseInput} mono disabled:bg-gray-50 disabled:text-gray-500`}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium">{usuario ? 'Contraseña nueva' : 'Contraseña'}</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            placeholder={usuario ? 'vacío = no cambia' : 'mínimo 6'}
            className={claseInput}
          />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">Qué puede usar</span>
        {PERFILES.map((p) => (
          <button
            key={p.nombre}
            type="button"
            onClick={() => setPermisos(p.permisos)}
            title={p.ayuda}
            className="rounded-full border border-gray-300 px-3 py-1 text-xs hover:border-acento hover:text-acento"
          >
            {p.nombre}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPermisos({})}
          className="rounded-full border border-gray-300 px-3 py-1 text-xs text-gray-500 hover:border-error hover:text-error"
        >
          Nada
        </button>
      </div>

      <div className="mt-2 max-h-[45vh] overflow-y-auto rounded-lg border border-gray-200">
        <table className="w-full text-sm">
          <thead className="sticky top-0">
            <tr className="bg-gray-50 text-left text-[11px] font-semibold tracking-wider text-gray-500 uppercase shadow-[inset_0_-1px_0_#e5e7eb]">
              <th className="px-4 py-2">Sección</th>
              <th className="px-2 py-2 text-center">No</th>
              <th className="px-2 py-2 text-center">Ver</th>
              <th className="px-2 py-2 text-center">Ver y cargar</th>
            </tr>
          </thead>
          {areas.map((area) => (
            <tbody key={area}>
              <tr className="bg-gray-50/60">
                <td colSpan={4} className="px-4 py-1 text-[11px] font-semibold tracking-wider text-gray-500 uppercase">
                  {AREAS[area] ?? area}
                </td>
              </tr>
              {SECCIONES.filter((s) => s.area === area).map((s) => {
                const actual = permisos[s.clave] ?? null;
                return (
                  <tr key={s.clave} className="border-b border-gray-100 last:border-0">
                    <td className="px-4 py-1.5">{s.nombre}</td>
                    {([null, 'ver', 'editar'] as const).map((nivel) => (
                      <td key={nivel ?? 'no'} className="px-2 py-1.5 text-center">
                        <input
                          type="radio"
                          name={`p-${s.clave}`}
                          checked={actual === nivel}
                          onChange={() => fijar(s.clave, nivel)}
                          aria-label={`${s.nombre}: ${nivel ?? 'no'}`}
                        />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
      <p className="mt-2 text-[11px] text-gray-500">
        “Ver” deja mirar sin guardar nada. “Pagos del mes” nunca permite liquidar: eso es solo del administrador.
      </p>

      {error && <p className="mt-3 rounded-lg bg-error-suave px-3 py-2 text-xs text-error">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onCerrar} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">
          Cancelar
        </button>
        <button
          onClick={onGuardar}
          disabled={guardar.isPending}
          className="rounded-lg bg-acento px-4 py-2 text-sm font-semibold text-white hover:bg-[#265dc2] disabled:opacity-60"
        >
          {guardar.isPending ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </Modal>
  );
}

function ModalBorrar({ usuario, onCerrar }: { usuario: UsuarioDTO; onCerrar: () => void }) {
  const eliminar = useEliminarUsuario();
  return (
    <Modal onCerrar={onCerrar}>
      <h2 className="text-lg font-semibold">Borrar a {usuario.nombre}</h2>
      <p className="mt-2 text-sm text-gray-600">
        Se borra el usuario “{usuario.usuario}”. Solo se puede si nunca guardó nada; si ya cargó datos, queda dado de
        baja para saber quién hizo qué.
      </p>
      {eliminar.error != null && (
        <p className="mt-3 rounded-lg bg-error-suave px-3 py-2 text-xs text-error">{mensaje(eliminar.error)}</p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onCerrar} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">
          Cancelar
        </button>
        <button
          onClick={() => eliminar.mutate(usuario.id, { onSuccess: onCerrar })}
          className="rounded-lg bg-error px-4 py-2 text-sm font-semibold text-white"
        >
          Borrar
        </button>
      </div>
    </Modal>
  );
}
