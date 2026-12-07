import { useEffect, useMemo, useState, type HTMLAttributes } from 'react';
import {
  aCentavos,
  formatBs,
  type CorteOperacionDTO,
  type OperarioDTO,
  type PrendasTalla,
} from '@taller/shared';
import { useReemplazarAsignaciones } from '../../api/cortes';
import { ErrorApi } from '../../api/client';
import { MarcaEmpaque } from '../../components/MarcaEmpaque';
import { etiquetaOperacion } from './estados';
import { OpcionesOperario } from './OpcionesOperario';
import { hoyLocalISO } from '../../lib/fechas';

// Diferencial por defecto SOLO para el feedback en vivo; el que vale lo pone el
// server desde Configuración al guardar (CA-4.1/4.3).
const DIF_DEFECTO = 10;
// hasta 4 operarios por operación (eran 3; el dueño lo subió el 2026-11-30)
const MAX_OPERARIOS = 4;

interface FilaEditor {
  operarioId: string;
  cantidad: string;
  maestro: boolean;
  difBs: string; // vacío = usar el de configuración
  tallas: number[]; // tallas que hizo ([] = sin marcar; con tallas, la cantidad sale de ellas)
  fecha: string; // solo empaque: día en que lo hizo ('aaaa-mm-dd'; se gana ese día)
}

/** Columnas de la tabla de operaciones: ⠿ · N · máquina · operación · CT ·
 *  estado · total (· acciones con el corte abierto). El encabezado del grupo
 *  usa la misma plantilla, así todo queda alineado en columnas. */
export function columnasOperacion(conAcciones: boolean): string {
  // N, máquina y saldo angostas ("Saldo 576", "✓ Completa"); la operación
  // nunca baja de 13rem (con la pantalla angosta la tabla se desliza de
  // costado en vez de aplastarla)
  return `1rem 1.25rem 5.5rem minmax(13rem,1fr) 5.5rem 5.75rem 6rem${conAcciones ? ' 5.5rem' : ''}`;
}

const entero = (s: string) => (/^\d+$/.test(s.trim()) ? parseInt(s, 10) : 0);
const PATRON_BS = /^\d+(\.\d{1,2})?$/;

/** Lo anotado en el CUADERNO DIARIO (docs/PLAN_CUADERNO_DIARIO.md), agrupado
 *  por operario y turno: en el corte se ve, pero se corrige en el cuaderno. */
interface DelCuaderno {
  operarioId: string;
  nombre: string;
  turno: 'dia' | 'noche';
  cantidad: number;
  total: number;
  dias: string[]; // 'aaaa-mm-dd', en orden
  tallas: number[];
}

function delCuaderno(op: CorteOperacionDTO): DelCuaderno[] {
  const grupos = new Map<string, DelCuaderno>();
  for (const a of op.asignaciones) {
    if (a.turno == null) continue;
    const clave = `${a.operarioId}:${a.turno}`;
    const g = grupos.get(clave) ?? {
      operarioId: a.operarioId,
      nombre: a.operarioNombre,
      turno: a.turno,
      cantidad: 0,
      total: 0,
      dias: [],
      tallas: [],
    };
    g.cantidad += a.cantidad;
    g.total += a.total;
    if (a.fecha && !g.dias.includes(a.fecha)) g.dias.push(a.fecha);
    g.tallas.push(...a.tallas);
    grupos.set(clave, g);
  }
  return [...grupos.values()].map((g) => ({
    ...g,
    dias: g.dias.sort(),
    tallas: [...new Set(g.tallas)].sort((x, y) => x - y),
  }));
}

const diaCorto = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;

function desdeDTO(op: CorteOperacionDTO): FilaEditor[] {
  // solo las filas cargadas en el corte: las del cuaderno no se editan acá
  return op.asignaciones.filter((a) => a.turno == null).map((a) => ({
    operarioId: a.operarioId,
    cantidad: String(a.cantidad),
    maestro: a.esMaestroExterno,
    difBs: a.esMaestroExterno ? formatBs(a.diferencial).replace(/ /g, '') : '',
    tallas: a.tallas ?? [],
    fecha: a.fecha ?? hoyLocalISO(),
  }));
}

export function OperacionFila({
  corteId,
  op,
  operarios,
  curva,
  editable,
  asignable,
  manija,
  onEditar,
  onQuitar,
}: {
  corteId: string;
  op: CorteOperacionDTO;
  operarios: OperarioDTO[];
  // curva de tallas del corte: al asignar se marca qué tallas hizo cada uno
  curva: PrendasTalla[];
  editable: boolean;
  // se pueden cargar operarios (por defecto = editable; el empaque también con
  // el corte cerrado, porque se hace después de lavandería)
  asignable?: boolean;
  // cambios de último momento (solo con el corte abierto)
  manija?: HTMLAttributes<HTMLSpanElement>;
  onEditar?: () => void;
  onQuitar?: () => void;
}) {
  const puedeAsignar = asignable ?? editable;
  const guardar = useReemplazarAsignaciones();
  const [filas, setFilas] = useState<FilaEditor[]>(() => desdeDTO(op));
  const [sucio, setSucio] = useState(false);

  useEffect(() => {
    setFilas(desdeDTO(op));
    setSucio(false);
  }, [op]);

  const cambiar = (i: number, cambio: Partial<FilaEditor>) => {
    setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, ...cambio } : f)));
    setSucio(true);
  };

  // marcar/desmarcar una talla: la cantidad pasa a ser las prendas de sus
  // tallas (corte + plus); sin tallas, la cantidad se escribe a mano
  const prendasDe = new Map(curva.map((t) => [t.talla, t.prendas]));
  const alternarTalla = (i: number, talla: number) => {
    const f = filas[i];
    const tallas = f.tallas.includes(talla)
      ? f.tallas.filter((t) => t !== talla)
      : [...f.tallas, talla].sort((a, b) => a - b);
    const cantidad =
      tallas.length > 0 ? String(tallas.reduce((s, t) => s + (prendasDe.get(t) ?? 0), 0)) : f.cantidad;
    cambiar(i, { tallas, cantidad });
  };
  // lo anotado en el cuaderno diario (de solo lectura acá)
  const cuaderno = useMemo(() => delCuaderno(op), [op]);
  const delCorte = op.asignaciones.filter((a) => a.turno == null);
  const piezasCuaderno = cuaderno.reduce((a, c) => a + c.cantidad, 0);
  // quién marcó cada talla en esta operación (una talla, un solo operario):
  // índice de la fila del editor, o el nombre si viene del cuaderno
  const duenoTalla = new Map<number, number>();
  filas.forEach((f, i) => f.tallas.forEach((t) => duenoTalla.set(t, i)));
  const tallaDelCuaderno = new Map<number, string>();
  for (const c of cuaderno) for (const t of c.tallas) tallaDelCuaderno.set(t, c.nombre);
  const nombreDe = (id: string) => operarios.find((o) => o.id === id)?.nombre ?? 'otro operario';
  // hasta 4 operarios distintos contando los del cuaderno
  const soloEnCuaderno = new Set(
    cuaderno.map((c) => c.operarioId).filter((id) => !filas.some((f) => f.operarioId === id)),
  ).size;

  // feedback EN VIVO (verde/rojo instantáneo); la verdad la confirma el backend
  const vivo = useMemo(() => {
    const asignado = piezasCuaderno + filas.reduce((a, f) => a + entero(f.cantidad), 0);
    const diferencia = op.cantidadObjetivo - asignado;
    const estado =
      filas.length === 0 && cuaderno.length === 0 ? 'sin_asignar' : diferencia === 0 ? 'asignada' : 'parcial';
    return { estado, asignado, diferencia };
  }, [filas, op.cantidadObjetivo, piezasCuaderno, cuaderno.length]);

  const badge = etiquetaOperacion(vivo);

  const difCentavos = (f: FilaEditor) =>
    f.maestro ? (PATRON_BS.test(f.difBs) ? aCentavos(f.difBs) : DIF_DEFECTO) : 0;

  const conAcciones = !!(onEditar || onQuitar);
  const grilla = { display: 'grid', gridTemplateColumns: columnasOperacion(conAcciones), columnGap: '0.75rem' };

  const filasValidas = filas.every(
    (f) => f.operarioId !== '' && entero(f.cantidad) >= 1 && (!op.esEmpaque || f.fecha !== ''),
  );

  const onGuardar = async () => {
    await guardar.mutateAsync({
      corteId,
      corteOperacionId: op.id,
      input: {
        asignaciones: filas.map((f) => ({
          operarioId: f.operarioId,
          cantidad: entero(f.cantidad),
          esMaestroExterno: f.maestro,
          ...(f.maestro && PATRON_BS.test(f.difBs) ? { diferencial: aCentavos(f.difBs) } : {}),
          tallas: f.tallas,
          ...(op.esEmpaque ? { fecha: f.fecha } : {}),
        })),
      },
    });
  };

  return (
    <div
      className="border-b border-gray-100 px-5 py-2.5 last:border-0"
      style={{ background: vivo.estado === 'parcial' ? '#fffafa' : undefined }}
    >
      <div className="items-center" style={grilla}>
        {manija ? (
          <span
            {...manija}
            className="cursor-grab text-gray-300 select-none hover:text-gray-500 active:cursor-grabbing"
          >
            ⠿
          </span>
        ) : (
          <span />
        )}
        <span className="mono text-xs text-gray-400">{op.n ?? '—'}</span>
        <span className="truncate text-xs text-gray-500" title={op.equipo}>
          {op.equipo}
        </span>
        <span className="min-w-0 text-sm font-medium">
          {op.proceso}
          {op.pieza && <span className="font-normal text-gray-500"> · {op.pieza}</span>}
          {op.esEmpaque && <MarcaEmpaque />}
          {op.agregadaEnCorte ? (
            <span
              title="Operación agregada solo en este corte (no está en el modelo)"
              className="ml-2 inline-block rounded-full border border-[#b9dcc6] bg-[#eef8f1] px-1.5 py-px text-[10px] font-semibold text-[#2f8a55]"
            >
              agregada
            </span>
          ) : (
            op.modificadaEnCorte && (
              <span
                title="Distinta al modelo: se modificó solo en este corte (ver historial abajo)"
                className="ml-2 inline-block rounded-full border border-amber-300 bg-amber-50 px-1.5 py-px text-[10px] font-semibold text-amber-700"
              >
                modificada
              </span>
            )
          )}
        </span>
        <span className="mono text-right text-sm">Bs {formatBs(op.ct)}</span>
        <span
          className="rounded-full border px-2 py-0.5 text-center text-[11px] font-semibold"
          style={{ color: badge.color, background: badge.bg, borderColor: badge.border }}
        >
          {badge.texto}
        </span>
        <span className="mono text-right text-sm font-semibold">
          Bs {formatBs(op.totalOperacion)}
        </span>
        {conAcciones && (
          <span className="flex justify-end gap-2 text-[12px] font-medium">
            {onEditar && (
              <button onClick={onEditar} className="text-acento hover:underline">
                Editar
              </button>
            )}
            {onQuitar && (
              <button
                onClick={onQuitar}
                disabled={op.asignaciones.length > 0}
                title={
                  op.asignaciones.length > 0
                    ? 'Tiene operarios asignados: quitalos primero'
                    : 'Quitar esta operación solo de este corte'
                }
                className="text-error hover:underline disabled:cursor-not-allowed disabled:text-gray-300 disabled:no-underline"
              >
                Quitar
              </button>
            )}
          </span>
        )}
      </div>

      <div className="mt-1.5 space-y-1">
        {/* al cargar, los operarios van de a dos por renglón si entran (con 4
            operarios la operación ocupa 2 renglones en vez de 4) */}
        {puedeAsignar && filas.length > 0 && (
          <div style={grilla}>
            <div
              className="grid gap-x-4 gap-y-1 [grid-template-columns:repeat(auto-fill,minmax(24rem,1fr))]"
              style={{ gridColumn: '4 / -1' }}
            >
              {filas.map((f, i) => (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                <select
                  value={f.operarioId}
                  onChange={(e) => cambiar(i, { operarioId: e.target.value })}
                  className="w-36 rounded-md border border-gray-300 bg-white px-2 py-1 text-[13px] outline-none focus:border-acento"
                >
                  <option value="">Operario…</option>
                  <OpcionesOperario operarios={operarios} />
                  {f.operarioId !== '' && !operarios.some((o) => o.id === f.operarioId) && (
                    <option value={f.operarioId}>(operario de baja)</option>
                  )}
                </select>
                <input
                  value={f.cantidad}
                  onChange={(e) => cambiar(i, { cantidad: e.target.value.replace(/\D/g, '') })}
                  placeholder="piezas"
                  inputMode="numeric"
                  readOnly={f.tallas.length > 0}
                  title={f.tallas.length > 0 ? 'Son las prendas de sus tallas (desmarcalas para escribirla)' : undefined}
                  className="mono w-16 rounded-md border border-gray-300 px-2 py-1 text-[13px] outline-none read-only:bg-gray-50 read-only:text-gray-600 focus:border-acento"
                />
                <button
                  onClick={() => cambiar(i, { maestro: !f.maestro })}
                  title="Maestro externo (+diferencial por pieza)"
                  className="rounded-md border px-2 py-1 text-[11px] font-semibold"
                  style={
                    f.maestro
                      ? { color: '#2f6fe0', borderColor: '#2f6fe0', background: 'rgba(47,111,224,0.1)' }
                      : { color: '#98a0ac', borderColor: '#d7dbe2', background: '#fff' }
                  }
                >
                  maestro
                </button>
                {f.maestro && (
                  <input
                    value={f.difBs}
                    onChange={(e) => cambiar(i, { difBs: e.target.value })}
                    placeholder="0.10"
                    title="Diferencial Bs/pieza (vacío = el de configuración)"
                    inputMode="decimal"
                    className="mono w-14 rounded-md border border-gray-300 px-2 py-1 text-[13px] outline-none focus:border-acento"
                  />
                )}
                <span className="mono w-[4.5rem] text-right text-[13px] text-gray-600">
                  Bs {formatBs(entero(f.cantidad) * (op.ct + difCentavos(f)))}
                </span>
                <button
                  onClick={() => {
                    setFilas((fs) => fs.filter((_, j) => j !== i));
                    setSucio(true);
                  }}
                  className="text-gray-400 hover:text-error"
                  title="Quitar operario"
                >
                  ✕
                </button>
                {(curva.length > 0 || op.esEmpaque) && (
                  <div className="flex basis-full flex-wrap items-center gap-1 pl-0.5">
                    {/* el empaque se gana el día que se hizo (no al cerrar el corte) */}
                    {op.esEmpaque && (
                      <label className="mr-2 flex items-center gap-1 text-[11px] text-gray-400">
                        día
                        <input
                          type="date"
                          value={f.fecha}
                          onChange={(e) => cambiar(i, { fecha: e.target.value })}
                          title="Día en que hizo el empaque: se le paga en esa fecha"
                          className="mono rounded border border-gray-300 px-1 py-px text-[11px] text-gray-700 outline-none focus:border-acento"
                        />
                      </label>
                    )}
                    {curva.length > 0 && <span className="text-[11px] text-gray-400">tallas</span>}
                    {curva.map(({ talla, prendas }) => {
                      const dueno = duenoTalla.get(talla);
                      const delCuadernoNombre = tallaDelCuaderno.get(talla);
                      const mia = dueno === i;
                      const ajena = (dueno !== undefined && !mia) || delCuadernoNombre !== undefined;
                      return (
                        <button
                          key={talla}
                          onClick={() => alternarTalla(i, talla)}
                          disabled={ajena}
                          title={
                            delCuadernoNombre !== undefined
                              ? `La hizo ${delCuadernoNombre} (cuaderno)`
                              : ajena
                                ? `La hizo ${nombreDe(filas[dueno!].operarioId)}`
                                : `Talla ${talla}: ${prendas} prendas`
                          }
                          className={`mono rounded border px-1.5 py-px text-[11px] font-semibold ${
                            mia
                              ? 'border-acento bg-acento text-white'
                              : ajena
                                ? 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-300 line-through'
                                : 'border-gray-300 bg-white text-gray-600 hover:border-acento'
                          }`}
                        >
                          {talla}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              ))}
            </div>
          </div>
        )}
        {/* lo anotado en el cuaderno diario: se ve acá, se corrige en el cuaderno */}
        {cuaderno.map((c) => (
          <div key={`${c.operarioId}:${c.turno}`} className="items-center text-[13px] text-gray-600" style={grilla}>
            <span className="flex flex-wrap items-center gap-x-2" style={{ gridColumn: '4' }}>
              <span className="text-gray-300">└</span>
              <span className="font-medium text-gray-800">{c.nombre}</span>
              <span
                title="Anotado en el cuaderno diario: se corrige allá"
                className={`rounded-full px-1.5 text-[10px] font-semibold ${c.turno === 'noche' ? 'bg-[#2c2f5a] text-white' : 'bg-gray-100 text-gray-500'}`}
              >
                {c.turno === 'noche' ? '🌙 noche' : 'cuaderno'}
              </span>
              <span className="mono text-[11px] text-gray-500" title="Días anotados">
                {c.dias.map(diaCorto).join(' · ')}
              </span>
              {c.tallas.length > 0 && (
                <span className="mono text-[11px] text-gray-500" title="Tallas que hizo">
                  T {c.tallas.join(' · ')}
                </span>
              )}
            </span>
            <span className="mono text-right">{c.cantidad} pzas</span>
            <span />
            <span className="mono text-right">Bs {formatBs(c.total)}</span>
          </div>
        ))}

        {!puedeAsignar &&
          filas.map((f, i) => (
            // operario debajo de la operación, piezas bajo el CT y monto bajo el total
            <div key={i} className="items-center text-[13px] text-gray-600" style={grilla}>
              <span className="flex items-center gap-2" style={{ gridColumn: '4' }}>
                <span className="text-gray-300">└</span>
                <span className="font-medium text-gray-800">
                  {delCorte[i]?.operarioNombre}
                </span>
                {f.maestro && (
                  <span className="rounded-full bg-[rgba(47,111,224,0.1)] px-1.5 text-[10px] font-semibold text-acento">
                    maestro +{f.difBs || '0.10'}
                  </span>
                )}
                {f.tallas.length > 0 && (
                  <span className="mono text-[11px] text-gray-500" title="Tallas que hizo">
                    T {f.tallas.join(' · ')}
                  </span>
                )}
                {op.esEmpaque && delCorte[i]?.fecha && (
                  <span className="mono text-[11px] text-gray-500" title="Día en que hizo el empaque">
                    {delCorte[i].fecha!.split('-').reverse().join('/')}
                  </span>
                )}
              </span>
              <span className="mono text-right">{f.cantidad} pzas</span>
              <span />
              <span className="mono text-right">
                Bs {formatBs(delCorte[i]?.total ?? 0)}
              </span>
            </div>
          ))}

        {puedeAsignar && (
          <div className="flex items-center gap-3 pt-0.5" style={{ paddingLeft: 'calc(7.75rem + 2.25rem)' /* ⠿ + N + máquina + 3 huecos */ }}>
            {filas.length + soloEnCuaderno < MAX_OPERARIOS && (
              <button
                onClick={() => {
                  setFilas((fs) => [...fs, { operarioId: '', cantidad: '', maestro: false, difBs: '', tallas: [], fecha: hoyLocalISO() }]);
                  setSucio(true);
                }}
                className="text-[12px] font-medium text-acento hover:underline"
              >
                + operario {filas.length + soloEnCuaderno > 0 ? `(${filas.length + soloEnCuaderno}/${MAX_OPERARIOS})` : ''}
              </button>
            )}
            {sucio && (
              <>
                <button
                  onClick={onGuardar}
                  disabled={!filasValidas || guardar.isPending}
                  className="rounded-md bg-acento px-3 py-1 text-[12px] font-semibold text-white hover:bg-[#265dc2] disabled:opacity-50"
                >
                  Guardar asignación
                </button>
                {!filasValidas && (
                  <span className="text-[11px] text-gray-400">
                    elegí operario y cantidad (&gt;0) en cada fila
                  </span>
                )}
              </>
            )}
            {guardar.error != null && sucio && (
              <span className="text-[11px] text-error">
                {guardar.error instanceof ErrorApi ? guardar.error.message : 'Error al guardar'}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
