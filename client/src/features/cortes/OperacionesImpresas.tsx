import { formatBs, type CorteDetalleDTO, type CorteOperacionDTO } from '@taller/shared';
import { COLORES_GRUPO } from './CambiosOperaciones';
import { etiquetaGrupo, etiquetaOperacion } from './estados';

// Operaciones del corte para el PAPEL (pedido del dueño): todos los grupos
// (traseros, delanteros, ensambles, cerrado, acabado, presilla…) en la 2ª hoja
// oficio, una línea por operación con quién la hizo y cuántas piezas. En
// pantalla no se ve: ahí están los grupos con sus selectores (GrupoCorte).

const operarios = (op: CorteOperacionDTO) =>
  op.asignaciones
    .map(
      (a) =>
        `${a.operarioNombre} ${a.cantidad}${a.esMaestroExterno ? ` (maestro +${formatBs(a.diferencial)})` : ''}`,
    )
    .join(' · ');

export function OperacionesImpresas({
  corte,
  grupos,
}: {
  corte: CorteDetalleDTO;
  grupos: [string, CorteOperacionDTO[]][];
}) {
  return (
    <div className="operaciones-impresas hidden print:block">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-sm font-semibold">
          Operaciones · COD {corte.codigo} · {corte.modeloNombre}
        </span>
        <span className="text-xs text-gray-600">
          {corte.cantidadTotal} prendas · {corte.operaciones.filter((o) => o.estado === 'asignada').length}/
          {corte.operaciones.length} operaciones cuadran
        </span>
      </div>
      <table className="w-full">
        <thead>
          <tr className="border-b border-gray-400 text-left text-gray-600">
            <th className="w-8">N</th>
            <th className="w-24">Máquina</th>
            <th>Operación</th>
            <th className="w-14 text-right">CT</th>
            <th>Operarios · piezas</th>
            <th className="w-20 text-right">Estado</th>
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
              {ops.map((op) => {
                const e = etiquetaOperacion(op);
                // en papel el estado va corto: "✓" si cuadra, si no "Faltan 20"
                const estado = op.estado === 'asignada' ? '✓' : e.texto;
                return (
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
                    <td className="text-right font-semibold" style={{ color: e.color }}>
                      {estado}
                    </td>
                    <td className="mono text-right font-semibold">{formatBs(op.totalOperacion)}</td>
                  </tr>
                );
              })}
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
