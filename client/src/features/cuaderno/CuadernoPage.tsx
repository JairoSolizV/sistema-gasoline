import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  curvaTallas,
  dateADia,
  diaADate,
  ETIQUETA_TURNO,
  formatBs,
  ROLES_COSTURA,
  type AnotacionDTO,
  type CorteOperacionDTO,
  type Turno,
} from '@taller/shared';
import { useAnotar, useBorrarAnotacion, useCuadernoDia, useEditarAnotacion } from '../../api/cuaderno';
import { useCorte, useCortes } from '../../api/cortes';
import { useOperarios } from '../../api/operarios';
import { ErrorApi } from '../../api/client';
import { hoyLocalISO } from '../../lib/fechas';
import { OpcionesOperario } from '../cortes/OpcionesOperario';

// Cuaderno diario de mano de obra (docs/PLAN_CUADERNO_DIARIO.md): lo que hizo
// cada operario cada día, de día y de noche. Con esto se arman los cortes: no
// hace falta asignar otra vez en el corte. La noche se paga CT + extra por pieza
// y se gana esa misma fecha (cuenta Turno noche).

const DIA_MS = 86_400_000;
const NOMBRE_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const sumarDias = (dia: string, n: number) => dateADia(new Date(diaADate(dia).getTime() + n * DIA_MS));
const nombreDia = (dia: string) => NOMBRE_DIA[diaADate(dia).getUTCDay()];
const etiquetaOp = (o: { proceso: string; pieza: string | null }) => (o.pieza ? `${o.proceso} · ${o.pieza}` : o.proceso);

function mensaje(e: unknown) {
  return e instanceof ErrorApi ? e.message : 'No se pudo guardar';
}

export function CuadernoPage() {
  const hoy = hoyLocalISO();
  const [fecha, setFecha] = useState(hoy);
  const [turno, setTurno] = useState<Turno>('dia');
  const { data, isLoading } = useCuadernoDia(fecha);

  const delTurno = (t: Turno) => data?.anotaciones.filter((a) => a.turno === t) ?? [];
  const resumen = (t: Turno) => {
    const l = delTurno(t);
    return { piezas: l.reduce((s, a) => s + a.cantidad, 0), total: l.reduce((s, a) => s + a.total, 0), n: l.length };
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Cuaderno de operaciones</h1>
          <p className="text-sm text-gray-500">
            Lo que hizo cada operario, día por día. Con esto se arman los cortes: no hace falta
            asignar otra vez en el corte.
          </p>
        </div>
        <Link to={`/cuaderno/rendimiento?fecha=${fecha}`} className="text-sm font-medium text-acento hover:underline">
          Rendimiento de la semana →
        </Link>
      </div>

      {/* día y turno */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm">
        <button onClick={() => setFecha(sumarDias(fecha, -1))} className="rounded-md border px-2 py-1 text-sm hover:bg-gray-50" aria-label="Día anterior">
          ◀
        </button>
        <input
          type="date"
          value={fecha}
          max={hoy}
          onChange={(e) => e.target.value && setFecha(e.target.value)}
          className="rounded-md border border-gray-300 px-2 py-1 text-sm"
        />
        <button
          onClick={() => setFecha(sumarDias(fecha, 1))}
          disabled={fecha >= hoy}
          className="rounded-md border px-2 py-1 text-sm hover:bg-gray-50 disabled:opacity-40"
          aria-label="Día siguiente"
        >
          ▶
        </button>
        <span className="text-sm font-medium capitalize text-gray-600">{nombreDia(fecha)}</span>
        {fecha !== hoy && (
          <button onClick={() => setFecha(hoy)} className="text-xs text-acento hover:underline">
            ir a hoy
          </button>
        )}
        <div className="ml-auto flex overflow-hidden rounded-lg border border-gray-300">
          {(['dia', 'noche'] as const).map((t) => {
            const r = resumen(t);
            return (
              <button
                key={t}
                onClick={() => setTurno(t)}
                className={`px-4 py-1.5 text-sm ${turno === t ? (t === 'noche' ? 'bg-[#2c2f5a] text-white' : 'bg-acento text-white') : 'bg-white hover:bg-gray-50'}`}
              >
                {t === 'noche' ? '🌙 ' : '☀ '}
                {ETIQUETA_TURNO[t]}
                {r.n > 0 && <span className="ml-1.5 text-xs opacity-80">({r.piezas} pzs)</span>}
              </button>
            );
          })}
        </div>
      </div>

      {turno === 'noche' && data && (
        <p className="rounded-lg border border-[#c9cdf0] bg-[#f1f2fb] px-3 py-2 text-sm text-[#2c2f5a]">
          Turno noche: cada pieza se paga a su CT <strong>+ Bs {formatBs(data.extraNoche)}</strong> y se
          gana <strong>esta misma fecha</strong>, en la cuenta «Turno noche» (no espera a que se cierre el
          corte). El extra se cambia en Configuración.
        </p>
      )}

      <FormAnotar fecha={fecha} turno={turno} />

      {isLoading ? (
        <p className="text-sm text-gray-500">Cargando…</p>
      ) : (
        <ListaDelTurno anotaciones={delTurno(turno)} turno={turno} />
      )}
    </div>
  );
}

// ── Formulario para anotar ──────────────────────────────────────────────────

function FormAnotar({ fecha, turno }: { fecha: string; turno: Turno }) {
  const { data: activos } = useOperarios('activos');
  const operarios = activos?.filter((o) => ROLES_COSTURA.some((r) => o.roles.includes(r))) ?? [];
  const { data: abiertos } = useCortes('abierto');
  const { data: cerrados } = useCortes('cerrado');
  const cerradosConEmpaque = (cerrados ?? []).filter((c) => !c.historico);

  const [operarioId, setOperarioId] = useState('');
  const [corteId, setCorteId] = useState('');
  const [opId, setOpId] = useState('');
  const [cantidad, setCantidad] = useState('');
  const [tallas, setTallas] = useState<number[]>([]);
  const [maestro, setMaestro] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const anotar = useAnotar();

  const { data: corte } = useCorte(corteId || undefined);
  const curva = useMemo(() => (corte ? curvaTallas(corte) : []), [corte]);
  // con el corte cerrado solo queda el empaque (va después de lavandería)
  const ops: CorteOperacionDTO[] =
    corte?.operaciones.filter((o) => corte.estado === 'abierto' || o.esEmpaque) ?? [];
  const op = ops.find((o) => o.id === opId);
  // de quién es cada talla en esta operación
  const duenoTalla = new Map<number, string>();
  for (const a of op?.asignaciones ?? []) for (const t of a.tallas) duenoTalla.set(t, a.operarioNombre);

  const elegirOp = (id: string) => {
    setOpId(id);
    setTallas([]);
    const o = ops.find((x) => x.id === id);
    setCantidad(o && o.diferencia > 0 ? String(o.diferencia) : '');
  };
  const alternarTalla = (t: number) => {
    const nuevas = tallas.includes(t) ? tallas.filter((x) => x !== t) : [...tallas, t];
    setTallas(nuevas);
    if (nuevas.length > 0) {
      setCantidad(String(nuevas.reduce((s, x) => s + (curva.find((c) => c.talla === x)?.prendas ?? 0), 0)));
    }
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAviso(null);
    const n = Number(cantidad);
    if (!operarioId || !opId) return setError('Elegí operario, corte y operación');
    if (!Number.isInteger(n) || n <= 0) return setError('La cantidad tiene que ser un número entero mayor a 0');
    try {
      await anotar.mutateAsync({
        fecha,
        turno,
        operarioId,
        corteOperacionId: opId,
        cantidad: n,
        esMaestroExterno: maestro,
        tallas: [...tallas].sort((a, b) => a - b),
      });
      const nombre = operarios.find((o) => o.id === operarioId)?.nombre ?? '';
      setAviso(`Anotado: ${nombre} · ${op ? etiquetaOp(op) : ''} · ${n} pzs`);
      // queda el mismo operario y corte: se suele anotar varias operaciones seguidas
      setOpId('');
      setCantidad('');
      setTallas([]);
      setMaestro(false);
    } catch (err) {
      setError(mensaje(err));
    }
  };

  return (
    <form onSubmit={guardar} className="space-y-3 rounded-xl border border-gray-200 bg-white px-4 py-4 shadow-sm">
      <div className="text-sm font-semibold">
        Anotar · {ETIQUETA_TURNO[turno].toLowerCase()} del {fecha.split('-').reverse().join('/')}
      </div>
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_1.6fr_110px_auto]">
        <label className="text-xs text-gray-500">
          Operario
          <select value={operarioId} onChange={(e) => setOperarioId(e.target.value)} className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900">
            <option value="">Elegí…</option>
            <OpcionesOperario operarios={operarios} />
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Corte
          <select
            value={corteId}
            onChange={(e) => {
              setCorteId(e.target.value);
              elegirOp('');
            }}
            className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
          >
            <option value="">Elegí…</option>
            <optgroup label="Abiertos">
              {(abiertos ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.codigo} · {c.modeloNombre}
                </option>
              ))}
            </optgroup>
            {cerradosConEmpaque.length > 0 && (
              <optgroup label="Cerrados · solo empaque">
                {cerradosConEmpaque.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.codigo} · {c.modeloNombre}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Operación
          <select
            value={opId}
            onChange={(e) => elegirOp(e.target.value)}
            disabled={!corte}
            className="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900 disabled:bg-gray-50"
          >
            <option value="">{corte ? 'Elegí…' : 'Primero el corte'}</option>
            {[...new Set(ops.map((o) => o.grupo))].map((g) => (
              <optgroup key={g} label={g}>
                {ops
                  .filter((o) => o.grupo === g)
                  .map((o) => (
                    <option key={o.id} value={o.id} disabled={o.diferencia <= 0}>
                      {etiquetaOp(o)} — {o.diferencia > 0 ? `faltan ${o.diferencia}` : 'completa'} · Bs {formatBs(o.ct)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Piezas
          <input
            type="number"
            min={1}
            value={cantidad}
            readOnly={tallas.length > 0}
            onChange={(e) => setCantidad(e.target.value)}
            className="mono mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm text-gray-900 read-only:bg-gray-50"
          />
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={anotar.isPending}
            className={`w-full rounded-lg px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-60 ${turno === 'noche' ? 'bg-[#2c2f5a] hover:bg-[#1f2142]' : 'bg-acento hover:brightness-95'}`}
          >
            Anotar
          </button>
        </div>
      </div>

      {op && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-600">
          {curva.length > 0 && (
            <span className="flex flex-wrap items-center gap-1">
              tallas (opcional):
              {curva.map((c) => {
                const dueno = duenoTalla.get(c.talla);
                const marcada = tallas.includes(c.talla);
                return (
                  <button
                    type="button"
                    key={c.talla}
                    disabled={!!dueno}
                    title={dueno ? `La hizo ${dueno}` : `${c.prendas} prendas`}
                    onClick={() => alternarTalla(c.talla)}
                    className={`rounded border px-1.5 py-0.5 ${marcada ? 'border-acento bg-acento text-white' : 'border-gray-300 bg-white'} disabled:cursor-not-allowed disabled:text-gray-300 disabled:line-through`}
                  >
                    {c.talla}
                  </button>
                );
              })}
            </span>
          )}
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={maestro} onChange={(e) => setMaestro(e.target.checked)} />
            maestro externo
          </label>
          <span>
            {op.asignado} de {op.cantidadObjetivo} anotadas
            {op.asignaciones.length > 0 && ` (${[...new Set(op.asignaciones.map((a) => a.operarioNombre))].join(', ')})`}
          </span>
        </div>
      )}
      {error && <p className="text-sm text-error">{error}</p>}
      {aviso && !error && <p className="text-sm text-ok">✓ {aviso}</p>}
    </form>
  );
}

// ── Lo anotado en el turno, por operario ─────────────────────────────────────

function ListaDelTurno({ anotaciones, turno }: { anotaciones: AnotacionDTO[]; turno: Turno }) {
  if (anotaciones.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-6 text-center text-sm text-gray-500">
        Nada anotado {turno === 'noche' ? 'esta noche' : 'este día'} todavía.
      </p>
    );
  }
  const porOperario = new Map<string, AnotacionDTO[]>();
  for (const a of anotaciones) porOperario.set(a.operario.id, [...(porOperario.get(a.operario.id) ?? []), a]);
  const piezas = anotaciones.reduce((s, a) => s + a.cantidad, 0);
  const total = anotaciones.reduce((s, a) => s + a.total, 0);

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-4 py-2 text-sm">
        <span className="font-semibold">
          {porOperario.size} operario{porOperario.size === 1 ? '' : 's'} · {piezas} piezas
        </span>
        <span className="mono font-semibold">Bs {formatBs(total)}</span>
      </div>
      <table className="w-full text-sm">
        <tbody>
          {[...porOperario.entries()].map(([id, filas]) => (
            <FilasOperario key={id} filas={filas} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FilasOperario({ filas }: { filas: AnotacionDTO[] }) {
  const total = filas.reduce((s, a) => s + a.total, 0);
  const piezas = filas.reduce((s, a) => s + a.cantidad, 0);
  return (
    <>
      <tr className="border-t border-gray-200 bg-[#fafafa]">
        <td colSpan={4} className="px-4 py-1.5 font-semibold">
          {filas[0].operario.nombre}
        </td>
        <td className="mono px-2 py-1.5 text-right text-xs text-gray-500">{piezas} pzs</td>
        <td className="mono px-4 py-1.5 text-right font-semibold">Bs {formatBs(total)}</td>
        <td />
      </tr>
      {filas.map((a) => (
        <FilaAnotacion key={a.id} a={a} />
      ))}
    </>
  );
}

function FilaAnotacion({ a }: { a: AnotacionDTO }) {
  const editar = useEditarAnotacion();
  const borrar = useBorrarAnotacion();
  const [editando, setEditando] = useState(false);
  const [cantidad, setCantidad] = useState(String(a.cantidad));
  const [error, setError] = useState<string | null>(null);

  const guardar = async () => {
    setError(null);
    const n = Number(cantidad);
    if (!Number.isInteger(n) || n <= 0) return setError('Cantidad inválida');
    try {
      // cambiar la cantidad desmarca las tallas (ya no serían esas prendas)
      await editar.mutateAsync({ id: a.id, input: { cantidad: n, tallas: n === a.cantidad ? a.tallas : [] } });
      setEditando(false);
    } catch (e) {
      setError(mensaje(e));
    }
  };
  const quitar = async () => {
    if (!confirm(`¿Borrar ${a.cantidad} pzs de «${etiquetaOp(a.operacion)}» de ${a.operario.nombre}?`)) return;
    try {
      await borrar.mutateAsync(a.id);
    } catch (e) {
      setError(mensaje(e));
    }
  };

  return (
    <tr className="border-t border-gray-100">
      <td className="w-6" />
      <td className="py-1.5 pr-2">
        <Link to={`/cortes/${a.corte.id}`} className="text-acento hover:underline">
          {a.corte.codigo}
        </Link>{' '}
        <span className="text-xs text-gray-400">{a.corte.modeloNombre}</span>
      </td>
      <td className="py-1.5 pr-2">
        <span className="text-xs text-gray-400">{a.operacion.grupo} · </span>
        {etiquetaOp(a.operacion)}
        {a.operacion.esEmpaque && (
          <span className="ml-1 rounded-full bg-[rgba(124,58,237,0.1)] px-1.5 text-[10px] font-semibold text-[#7c3aed]">empaque</span>
        )}
        {a.esMaestroExterno && (
          <span className="ml-1 rounded-full bg-[rgba(47,111,224,0.1)] px-1.5 text-[10px] font-semibold text-acento">maestro</span>
        )}
        {a.tallas.length > 0 && <span className="ml-1 text-xs text-gray-500">T {a.tallas.join(' · ')}</span>}
        {error && <div className="text-xs text-error">{error}</div>}
      </td>
      <td className="mono py-1.5 pr-2 text-right text-xs text-gray-500">× Bs {formatBs(a.tarifaEfectiva)}</td>
      <td className="mono py-1.5 pr-2 text-right">
        {editando ? (
          <input
            type="number"
            min={1}
            value={cantidad}
            autoFocus
            onChange={(e) => setCantidad(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') guardar();
              if (e.key === 'Escape') setEditando(false);
            }}
            className="w-20 rounded border border-gray-300 px-1 py-0.5 text-right text-sm"
          />
        ) : (
          <>{a.cantidad} pzs</>
        )}
      </td>
      <td className="mono px-4 py-1.5 text-right">Bs {formatBs(a.total)}</td>
      <td className="whitespace-nowrap pr-3 text-right text-xs">
        {a.bloqueada ? (
          <span className="text-gray-400" title={a.corte.estado === 'cerrado' ? 'El corte ya se cerró' : 'Ese mes ya se liquidó'}>
            🔒 {a.corte.estado === 'cerrado' && !a.operacion.esEmpaque ? 'corte cerrado' : 'mes liquidado'}
          </span>
        ) : editando ? (
          <>
            <button onClick={guardar} disabled={editar.isPending} className="font-medium text-acento hover:underline">
              Guardar
            </button>{' '}
            <button onClick={() => setEditando(false)} className="text-gray-500 hover:underline">
              No
            </button>
          </>
        ) : (
          <>
            <button onClick={() => setEditando(true)} className="text-acento hover:underline">
              Corregir
            </button>{' '}
            <button onClick={quitar} disabled={borrar.isPending} className="text-error hover:underline">
              Borrar
            </button>
          </>
        )}
      </td>
    </tr>
  );
}
