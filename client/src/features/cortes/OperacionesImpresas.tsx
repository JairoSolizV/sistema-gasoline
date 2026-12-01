import { formatBs, type CorteDetalleDTO, type CorteOperacionDTO } from '@taller/shared';
import { COLORES_GRUPO } from './CambiosOperaciones';
import { ESTILO_ESTADO_OP, etiquetaGrupo } from './estados';

// Operaciones del corte para el PAPEL (pedido del dueño): todos los grupos
// (traseros, delanteros, ensambles, cerrado, acabado, presilla…) en la 2ª hoja
// oficio, una línea por operación con quién la hizo y cuántas piezas. Arriba,
// el precio del modelo y lo que lleva acumulado cada operario; en cada
// operación, el SALDO de prendas que faltan (como la columna SALDO de su
// Excel). En pantalla no se ve: ahí están los grupos con sus selectores.

const operarios = (op: CorteOperacionDTO) =>
  op.asignaciones
    .map(
      (a) =>
        `${a.operarioNombre} ${a.cantidad}${a.esMaestroExterno ? ` (maestro +${formatBs(a.diferencial)})` : ''}`,
    )
    .join(' · ');

/** Saldo = prendas que faltan costurar de la operación; 0 = completa. */
function Saldo({ op }: { op: CorteOperacionDTO }) {
  if (op.diferencia === 0) return <span style={{ color: ESTILO_ESTADO_OP.asignada.color }}>✓</span>;
  if (op.diferencia < 0)
    return <span style={{ color: ESTILO_ESTADO_OP.parcial.color }}>sobran {-op.diferencia}</span>;
  const estilo = op.estado === 'sin_asignar' ? ESTILO_ESTADO_OP.sin_asignar : ESTILO_ESTADO_OP.parcial;
  return (
    <span className="mono" style={{ color: estilo.color }}>
      {op.diferencia}
    </span>
  );
}

export function OperacionesImpresas({
  corte,
  grupos,
}: {
  corte: CorteDetalleDTO;
  grupos: [string, CorteOperacionDTO[]][];
}) {
  const completas = corte.operaciones.filter((o) => o.estado === 'asignada').length;
  // lo que todavía no tiene dueño: prendas del saldo × su CT
  const faltaAsignar = corte.operaciones.reduce((a, o) => a + Math.max(0, o.diferencia) * o.ct, 0);
  const abierto = corte.estado === 'abierto';

  return (
    <div className="operaciones-impresas hidden print:block">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold">
          Operaciones · COD {corte.codigo} · {corte.modeloNombre}
        </span>
        <span className="text-xs text-gray-600">
          {corte.cantidadTotal} prendas · {completas}/{corte.operaciones.length} operaciones completas
        </span>
      </div>
      <div className="mb-1.5 text-xs">
        Precio por prenda (Σ CT){' '}
        <span className="mono font-semibold">Bs {formatBs(corte.costoManoObraPrenda)}</span>
        <span className="text-gray-500"> · </span>
        Total del corte <span className="mono font-semibold">Bs {formatBs(corte.costoTotalCorte)}</span>
      </div>

      <div className="acumulado mb-2 rounded border border-gray-300 px-2 py-1">
        <div className="text-[10px] font-semibold text-gray-600 uppercase">
          {abierto ? 'Acumulado en este corte' : 'Total por operario'}
          {abierto && <span className="font-normal normal-case"> · se cobra al cerrar el corte</span>}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
          {corte.totalesPorOperario.map((t) => (
            <span key={t.operarioId} className="whitespace-nowrap">
              <span className="font-semibold">{t.nombre}</span>{' '}
              <span className="mono">Bs {formatBs(t.total)}</span>
              <span className="text-gray-500"> · {t.piezas} pzs</span>
            </span>
          ))}
          {corte.totalesPorOperario.length === 0 && (
            <span className="text-gray-400">Todavía no hay asignaciones.</span>
          )}
          {faltaAsignar > 0 && (
            <span className="whitespace-nowrap" style={{ color: ESTILO_ESTADO_OP.parcial.color }}>
              Falta asignar <span className="mono font-semibold">Bs {formatBs(faltaAsignar)}</span>
            </span>
          )}
        </div>
      </div>

      <table className="w-full">
        <thead>
          <tr className="border-b border-gray-400 text-left text-gray-600">
            <th className="w-8">N</th>
            <th className="w-24">Máquina</th>
            <th>Operación</th>
            <th className="w-14 text-right">CT</th>
            <th>Operarios · piezas</th>
            <th className="w-16 text-right">Saldo</th>
            <th className="w-20 text-right">Total</th>
          </tr>
        </thead>
        {grupos.map(([grupo, ops], i) => {
          const color = COLORES_GRUPO[i % COLORES_GRUPO.length];
          const g = etiquetaGrupo(ops);
          return (
            <tbody key={grupo}>
              <tr style={{ background: color.suave, borderLeft: `4px solid ${color.fuerte}` }}>
                <td colSpan={3} className="font-bold uppercase" style={{ color: color.fuerte }}>
                  {grupo}{' '}
                  <span className="font-semibold normal-case" style={{ color: g.color }}>
                    · {g.texto} {g.ok}/{ops.length}
                  </span>
                </td>
                <td className="mono text-right text-gray-600">{formatBs(ops.reduce((a, o) => a + o.ct, 0))}</td>
                <td />
                <td />
                <td className="mono text-right font-semibold">
                  {formatBs(ops.reduce((a, o) => a + o.totalOperacion, 0))}
                </td>
              </tr>
              {ops.map((op) => (
                <tr key={op.id} className="border-b border-gray-200 align-top">
                  <td className="mono text-gray-500">{op.n ?? '—'}</td>
                  <td className="text-gray-600">{op.equipo}</td>
                  <td>
                    <span className="font-medium">{op.proceso}</span>
                    {op.pieza && <span className="text-gray-600"> · {op.pieza}</span>}
                    {op.esEmpaque && <span className="text-violet-700"> · empaque</span>}
                    {op.agregadaEnCorte ? (
                      <span className="text-[#2f8a55]"> · agregada</span>
                    ) : (
                      op.modificadaEnCorte && <span className="text-amber-700"> · modificada</span>
                    )}
                  </td>
                  <td className="mono text-right">{formatBs(op.ct)}</td>
                  <td>{operarios(op) || <span className="text-gray-400">—</span>}</td>
                  <td className="text-right font-semibold">
                    <Saldo op={op} />
                  </td>
                  <td className="mono text-right font-semibold">{formatBs(op.totalOperacion)}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
        <tfoot>
          <tr className="border-t-2 border-gray-500 font-semibold">
            <td colSpan={6} className="text-right">
              Total asignado <span className="font-normal text-gray-600">(de Bs {formatBs(corte.costoTotalCorte)})</span>
            </td>
            <td className="mono text-right">
              Bs {formatBs(corte.operaciones.reduce((a, o) => a + o.totalOperacion, 0))}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
