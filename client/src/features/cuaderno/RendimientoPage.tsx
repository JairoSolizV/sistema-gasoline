import { Link, useSearchParams } from 'react-router-dom';
import {
  dateADia,
  diaADate,
  formatBs,
  type RendimientoCeldaDTO,
  type RendimientoLineaDTO,
  type RendimientoOperarioDTO,
  type RendimientoSemanaDTO,
} from '@taller/shared';
import { useRendimiento } from '../../api/cuaderno';
import { BotonImprimir } from '../../components/Imprimir';
import { hoyLocalISO } from '../../lib/fechas';

// Rendimiento de la mano de obra por operario (docs/PLAN_CUADERNO_DIARIO.md §3):
// sale del cuaderno diario. Por día y turno: piezas, plata y minutos estándar
// (piezas × segundos de la operación). Rendimiento = minutos ÷ jornada. Solo
// informativo: no toca pagos. Hoja vertical para imprimir o bajar en PDF.

const DIA_MS = 86_400_000;
const CORTO = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const sumarDias = (dia: string, n: number) => dateADia(new Date(diaADate(dia).getTime() + n * DIA_MS));
const diaMes = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;
const nombreCorto = (dia: string) => CORTO[diaADate(dia).getUTCDay()];
const etiquetaOp = (o: { proceso: string; pieza: string | null }) => (o.pieza ? `${o.proceso} · ${o.pieza}` : o.proceso);

function horas(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

/** Color del rendimiento: verde ≥ 85 %, ámbar ≥ 60 %, rojo debajo. */
function colorRend(r: number) {
  return r >= 0.85 ? 'text-ok' : r >= 0.6 ? 'text-amber-700' : 'text-error';
}

export function RendimientoPage() {
  const [parametros, setParametros] = useSearchParams();
  const fecha = parametros.get('fecha') ?? hoyLocalISO();
  const { data, isLoading } = useRendimiento(fecha);
  const ir = (f: string) => setParametros({ fecha: f });

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <Link to="/cuaderno" className="text-sm text-acento hover:underline">
            ← Cuaderno de operaciones
          </Link>
          <h1 className="text-xl font-semibold">Rendimiento de la semana</h1>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => ir(sumarDias(data?.lunes ?? fecha, -7))} className="rounded-md border px-2 py-1 text-sm hover:bg-gray-50">
            ◀ semana anterior
          </button>
          <button
            onClick={() => ir(sumarDias(data?.lunes ?? fecha, 7))}
            disabled={sumarDias(data?.lunes ?? fecha, 7) > hoyLocalISO()}
            className="rounded-md border px-2 py-1 text-sm hover:bg-gray-50 disabled:opacity-40"
          >
            siguiente ▶
          </button>
          <BotonImprimir texto="Imprimir" archivo={`rendimiento-${data?.lunes ?? fecha}`} tamanos={['oficio-v', 'medio-v']} />
        </div>
      </div>

      {isLoading || !data ? (
        <p className="text-sm text-gray-500">Cargando…</p>
      ) : (
        <Hoja data={data} />
      )}
    </div>
  );
}

function Hoja({ data }: { data: RendimientoSemanaDTO }) {
  const ultimo = data.dias[data.dias.length - 1];
  const sinTiempos = data.operarios.some((o) => o.semana.dia.sinTiempo + o.semana.noche.sinTiempo > 0);
  return (
    <div className="hoja-rendimiento space-y-6 text-[13px] print:text-[11px]">
      <div className="flex items-baseline justify-between border-b-2 border-gray-800 pb-1">
        <h2 className="text-base font-semibold">Mano de obra y rendimiento por operario</h2>
        <span className="text-sm">
          semana del {nombreCorto(data.lunes)} {diaMes(data.lunes)} al {nombreCorto(ultimo)} {diaMes(ultimo)}
        </span>
      </div>

      {data.operarios.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-6 text-center text-gray-500">
          No hay nada anotado en el cuaderno esta semana.
        </p>
      ) : (
        <>
          <TablaSemana data={data} />
          <p className="text-[11px] text-gray-500">
            Cada día: <strong>piezas</strong> de día (abajo, lo que ganó) y 🌙 las de noche. <strong>Min.</strong> =
            minutos estándar (piezas × segundos de cada operación). <strong>Rend.</strong> = minutos de día ÷ (días
            trabajados × {data.minutosJornada} min de jornada).
            {sinTiempos && ' Las operaciones sin tiempo cargado no suman minutos: cargalos en el Catálogo de operaciones.'}
          </p>

          <section className="space-y-3">
            <h3 className="font-semibold">Qué hizo cada uno, día por día</h3>
            {data.operarios.map((o) => (
              <DetalleOperario key={o.operario.id} o={o} />
            ))}
          </section>

          <section className="space-y-3" style={{ breakBefore: 'auto' }}>
            <h3 className="font-semibold">Avance de cada corte en la semana (piezas por operación)</h3>
            {data.cortes.map((c) => (
              <table key={c.corteId} className="w-full border-collapse overflow-hidden rounded-lg border border-gray-200 bg-white" style={{ breakInside: 'avoid' }}>
                <thead>
                  <tr className="bg-gray-50 text-left text-[11px] text-gray-500">
                    <th className="px-2 py-1 font-semibold text-gray-800">
                      Corte {c.codigo} <span className="font-normal text-gray-500">· {c.modeloNombre}</span>
                    </th>
                    {data.dias.map((d) => (
                      <th key={d} className="w-12 px-1 py-1 text-right font-medium">
                        {nombreCorto(d)} {d.slice(8)}
                      </th>
                    ))}
                    <th className="w-14 px-2 py-1 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {c.operaciones.map((op, i) => (
                    <tr key={i} className="border-t border-gray-100">
                      <td className="px-2 py-0.5">
                        <span className="text-gray-400">{op.grupo} · </span>
                        {etiquetaOp(op)}
                      </td>
                      {data.dias.map((d) => (
                        <td key={d} className="mono px-1 py-0.5 text-right">
                          {op.porDia[d] ?? ''}
                        </td>
                      ))}
                      <td className="mono px-2 py-0.5 text-right font-semibold">{op.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function Celda({ c, noche }: { c: RendimientoCeldaDTO; noche: RendimientoCeldaDTO }) {
  if (c.piezas === 0 && noche.piezas === 0) return <td className="border-l border-gray-100 px-1 py-1 text-center text-gray-300">—</td>;
  return (
    <td className="border-l border-gray-100 px-1 py-1 text-right align-top">
      {c.piezas > 0 && (
        <>
          <div className="mono font-semibold">{c.piezas}</div>
          <div className="mono text-[10px] text-gray-500">{formatBs(c.total)}</div>
        </>
      )}
      {noche.piezas > 0 && <div className="mono text-[10px] text-[#2c2f5a]">🌙 {noche.piezas}</div>}
    </td>
  );
}

function TablaSemana({ data }: { data: RendimientoSemanaDTO }) {
  const totalDia = (f: string) =>
    data.operarios.reduce((s, o) => {
      const d = o.dias.find((x) => x.fecha === f)!;
      return s + d.dia.piezas + d.noche.piezas;
    }, 0);
  return (
    <table className="w-full border-collapse overflow-hidden rounded-lg border border-gray-200 bg-white">
      <thead>
        <tr className="bg-gray-50 text-[11px] text-gray-500">
          <th className="px-2 py-1 text-left font-medium">Operario</th>
          {data.dias.map((d) => (
            <th key={d} className="border-l border-gray-100 px-1 py-1 text-right font-medium">
              {nombreCorto(d)} {diaMes(d)}
            </th>
          ))}
          <th className="border-l border-gray-300 px-1 py-1 text-right font-medium">Piezas</th>
          <th className="px-1 py-1 text-right font-medium">🌙</th>
          <th className="px-1 py-1 text-right font-medium">Gana Bs</th>
          <th className="px-1 py-1 text-right font-medium">Min.</th>
          <th className="px-2 py-1 text-right font-medium">Rend.</th>
        </tr>
      </thead>
      <tbody>
        {data.operarios.map((o) => (
          <tr key={o.operario.id} className="border-t border-gray-100 even:bg-slate-50">
            <td className="px-2 py-1 font-medium">{o.operario.nombre}</td>
            {o.dias.map((d) => (
              <Celda key={d.fecha} c={d.dia} noche={d.noche} />
            ))}
            <td className="mono border-l border-gray-300 px-1 py-1 text-right font-semibold">{o.semana.dia.piezas}</td>
            <td className="mono px-1 py-1 text-right text-[#2c2f5a]">{o.semana.noche.piezas || ''}</td>
            <td className="mono px-1 py-1 text-right">{formatBs(o.semana.dia.total + o.semana.noche.total)}</td>
            <td className="mono px-1 py-1 text-right text-gray-600">
              {o.semana.dia.minutos + o.semana.noche.minutos > 0 ? horas(o.semana.dia.minutos + o.semana.noche.minutos) : '—'}
            </td>
            <td className="mono px-2 py-1 text-right font-semibold">
              {o.rendimiento == null ? (
                <span className="text-gray-400" title="Sin tiempos cargados en sus operaciones">—</span>
              ) : (
                <span className={colorRend(o.rendimiento)}>{Math.round(o.rendimiento * 100)} %</span>
              )}
            </td>
          </tr>
        ))}
        <tr className="border-t-2 border-gray-300 bg-gray-50 font-semibold">
          <td className="px-2 py-1">Total del taller</td>
          {data.dias.map((d) => (
            <td key={d} className="mono border-l border-gray-100 px-1 py-1 text-right">
              {totalDia(d) || ''}
            </td>
          ))}
          <td className="mono border-l border-gray-300 px-1 py-1 text-right">
            {data.operarios.reduce((s, o) => s + o.semana.dia.piezas, 0)}
          </td>
          <td className="mono px-1 py-1 text-right text-[#2c2f5a]">
            {data.operarios.reduce((s, o) => s + o.semana.noche.piezas, 0) || ''}
          </td>
          <td className="mono px-1 py-1 text-right">
            {formatBs(data.operarios.reduce((s, o) => s + o.semana.dia.total + o.semana.noche.total, 0))}
          </td>
          <td colSpan={2} />
        </tr>
      </tbody>
    </table>
  );
}

function DetalleOperario({ o }: { o: RendimientoOperarioDTO }) {
  const porDia = new Map<string, RendimientoLineaDTO[]>();
  for (const l of o.detalle) {
    const clave = `${l.fecha}:${l.turno}`;
    porDia.set(clave, [...(porDia.get(clave) ?? []), l]);
  }
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-3 py-2" style={{ breakInside: 'avoid' }}>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="font-semibold">{o.operario.nombre}</span>
        <span className="mono text-xs text-gray-500">
          {o.semana.dia.piezas + o.semana.noche.piezas} pzs · Bs {formatBs(o.semana.dia.total + o.semana.noche.total)}
        </span>
      </div>
      <div className="space-y-0.5">
        {[...porDia.entries()].map(([clave, lineas]) => {
          const [f, turno] = clave.split(':');
          return (
            <div key={clave} className="flex gap-2">
              <span className={`mono w-20 flex-none text-xs ${turno === 'noche' ? 'text-[#2c2f5a]' : 'text-gray-500'}`}>
                {turno === 'noche' ? '🌙 ' : ''}
                {nombreCorto(f)} {diaMes(f)}
              </span>
              <span className="flex flex-wrap gap-x-3 gap-y-0.5">
                {lineas.map((l, i) => (
                  <span key={i}>
                    <span className="text-gray-400">C{l.corteCodigo}</span> {etiquetaOp(l)}
                    {l.esEmpaque && <span className="text-[#7c3aed]"> (emp.)</span>}{' '}
                    <span className="mono font-semibold">×{l.cantidad}</span>
                    {l.tiempoSeg == null && <span className="text-[10px] text-amber-700" title="Sin tiempo cargado"> ⏱?</span>}
                  </span>
                ))}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
