import { Link, useSearchParams } from 'react-router-dom';
import { dateADia, diaADate, ETIQUETA_CAJA, formatBs, type HojaGastosSemanaDTO, type SeccionGastosDTO } from '@taller/shared';
import { useHojaGastos } from '../../api/caja';
import { BotonImprimir } from '../../components/Imprimir';
import { hoyLocalISO } from '../../lib/fechas';

// Hoja semanal de gastos (docs/PLAN_CUADERNO_DIARIO.md §3): lo que salió de la
// caja de lunes a sábado, por sección: compras, gastos del taller, servicios
// básicos, máquinas, alimentación, operarios y, aparte, la familia. Las compras
// a crédito se anotan pero no suman (no salió plata). Hoja vertical.

const DIA_MS = 86_400_000;
const CORTO = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const sumarDias = (dia: string, n: number) => dateADia(new Date(diaADate(dia).getTime() + n * DIA_MS));
const diaMes = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;
const nombreCorto = (dia: string) => CORTO[diaADate(dia).getUTCDay()];

export function HojaGastosPage() {
  const [parametros, setParametros] = useSearchParams();
  const fecha = parametros.get('fecha') ?? hoyLocalISO();
  const { data, isLoading } = useHojaGastos(fecha);
  const ir = (f: string) => setParametros({ fecha: f });
  const lunes = data?.lunes ?? fecha;

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-8 print:p-0">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <Link to="/caja" className="text-sm text-acento hover:underline">
            ← Caja
          </Link>
          <h1 className="text-xl font-semibold">Hoja semanal de gastos</h1>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => ir(sumarDias(lunes, -7))} className="rounded-md border px-2 py-1 text-sm hover:bg-gray-50">
            ◀ semana anterior
          </button>
          <button
            onClick={() => ir(sumarDias(lunes, 7))}
            disabled={sumarDias(lunes, 7) > hoyLocalISO()}
            className="rounded-md border px-2 py-1 text-sm hover:bg-gray-50 disabled:opacity-40"
          >
            siguiente ▶
          </button>
          <BotonImprimir texto="Imprimir" archivo={`gastos-${lunes}`} tamanos={['oficio-v', 'medio-v']} />
        </div>
      </div>
      <p className="text-sm text-gray-500 print:hidden">
        Sale sola de la Caja y de las compras: para que algo aparezca acá, registralo en Caja (+ Gasto) o en Costos
        (compras). Los gastos de la casa van en categorías marcadas como <strong>familia</strong>.
      </p>

      {isLoading || !data ? <p className="text-sm text-gray-500">Cargando…</p> : <Hoja data={data} />}
    </div>
  );
}

function Hoja({ data }: { data: HojaGastosSemanaDTO }) {
  const taller = data.secciones.filter((s) => !s.familia);
  const familia = data.secciones.filter((s) => s.familia);
  const credito = taller.reduce((a, s) => a + s.credito, 0);
  return (
    <div className="hoja-gastos space-y-5 text-[13px] print:text-[11px]">
      <div className="flex items-baseline justify-between border-b-2 border-gray-800 pb-1">
        <h2 className="text-base font-semibold">Compras y gastos de la semana</h2>
        <span className="text-sm">
          del {nombreCorto(data.lunes)} {diaMes(data.lunes)} al {nombreCorto(data.hasta)} {diaMes(data.hasta)}
        </span>
      </div>

      {taller.map((s) => (
        <Seccion key={s.seccion} s={s} />
      ))}

      <div className="flex items-baseline justify-between rounded-lg border-2 border-gray-800 bg-white px-3 py-2" style={{ breakInside: 'avoid' }}>
        <span className="font-semibold">Total gastos del taller (salió de caja)</span>
        <span className="text-base font-bold tabular-nums">Bs {formatBs(data.totalTaller)}</span>
      </div>
      {credito > 0 && (
        <p className="-mt-3 text-[11px] text-gray-500">
          Además se compró a crédito por Bs {formatBs(credito)}: no salió plata esta semana, se paga después (Cuentas por pagar).
        </p>
      )}

      <div className="border-t-2 border-dashed border-gray-400 pt-4" />
      {familia.map((s) => (
        <Seccion key={s.seccion} s={s} />
      ))}
      <div className="flex items-baseline justify-between rounded-lg border-2 border-amber-700 bg-amber-50 px-3 py-2" style={{ breakInside: 'avoid' }}>
        <span className="font-semibold">Total gastos de la familia (cuenta aparte, no es costo)</span>
        <span className="text-base font-bold tabular-nums">Bs {formatBs(data.totalFamilia)}</span>
      </div>

      <table className="w-full border-collapse text-sm" style={{ breakInside: 'avoid' }}>
        <tbody>
          <tr className="border-b border-gray-200">
            <td className="py-1">Entró a la caja en la semana (cobros e ingresos)</td>
            <td className="py-1 text-right tabular-nums">Bs {formatBs(data.ingresos)}</td>
          </tr>
          <tr className="border-b border-gray-200">
            <td className="py-1">Salió: taller + familia</td>
            <td className="py-1 text-right tabular-nums">Bs {formatBs(data.totalTaller + data.totalFamilia)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Seccion({ s }: { s: SeccionGastosDTO }) {
  return (
    <section style={{ breakInside: 'avoid' }}>
      <table className="w-full border-collapse overflow-hidden rounded-lg border border-gray-200 bg-white">
        <thead>
          <tr className={s.familia ? 'bg-amber-50' : 'bg-gray-50'}>
            <th colSpan={3} className="px-2 py-1 text-left font-semibold">
              {s.titulo}
            </th>
            <th className="w-28 px-2 py-1 text-right font-semibold tabular-nums">Bs {formatBs(s.total)}</th>
          </tr>
        </thead>
        <tbody>
          {s.lineas.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-2 py-1 text-[11px] text-gray-400">
                — sin gastos —
              </td>
            </tr>
          ) : (
            s.lineas.map((l, i) => {
              const aCredito = l.caja == null;
              return (
                <tr key={i} className={`border-t border-gray-100 ${aCredito ? 'text-gray-500 italic' : ''}`}>
                  <td className="w-20 px-2 py-0.5 whitespace-nowrap tabular-nums">
                    {nombreCorto(l.fecha)} {diaMes(l.fecha)}
                  </td>
                  <td className="px-2 py-0.5">
                    {l.descripcion}
                    {l.categoria && s.seccion === 'taller' && <span className="text-[11px] text-gray-400"> · {l.categoria}</span>}
                  </td>
                  <td className="w-24 px-2 py-0.5 text-[11px] text-gray-500">{aCredito ? 'a crédito' : ETIQUETA_CAJA[l.caja!]}</td>
                  <td className="px-2 py-0.5 text-right tabular-nums">{aCredito ? `(${formatBs(l.montoBs)})` : formatBs(l.montoBs)}</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </section>
  );
}
