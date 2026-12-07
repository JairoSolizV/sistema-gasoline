import { curvaTallas, formatBs, type CorteDetalleDTO, type CorteOperacionDTO } from '@taller/shared';
import { COLORES_GRUPO } from './CambiosOperaciones';
import { ESTILO_ESTADO_OP, etiquetaGrupo } from './estados';

// Operaciones del corte para el PAPEL (pedido del dueño): todos los grupos
// (traseros, delanteros, ensambles, cerrado, acabado, presilla…) en la 2ª hoja
// oficio, UNA línea por operación aunque la hagan 4 operarios: cada uno en su
// columna (Operario 1…4) con sus piezas, como las columnas obra/cant de su
// Excel. Arriba, el precio del modelo y lo que lleva acumulado cada operario;
// en cada operación, el SALDO de prendas que faltan. En pantalla no se ve: ahí
// están los grupos con sus selectores.

// hasta 4 operarios por operación (CA-3.5)
const COLUMNAS_OPERARIO = [0, 1, 2, 3];

/** Nombre que entra en la columna: los cortos van enteros; los largos, primer
 *  nombre + inicial ("CARLOS TECNICO COSTURA" → "CARLOS T.") o solo el
 *  primer nombre si aun así no entra ("FERNANDO VELASCO" → "FERNANDO"). El nombre
 *  completo está en el acumulado de arriba. */
function nombreCorto(nombre: string): string {
  // con la letra de ~8.5 pt entran ~10 letras junto a las piezas
  const LETRAS = 10;
  const palabras = nombre.trim().split(/\s+/);
  if (nombre.length <= LETRAS || palabras.length < 2) return nombre;
  const conInicial = `${palabras[0]} ${palabras[1][0]}.`;
  return conInicial.length <= LETRAS ? conInicial : palabras[0];
}

/** Un operario en su columna: nombre (cortado con "…" si aun así no entra) y
 *  piezas; "m" = maestro externo (cobra CT + diferencial). */
function CeldaOperario({ a }: { a: CorteOperacionDTO['asignaciones'][number] | undefined }) {
  if (!a) return <td className="border-l border-gray-200" />;
  return (
    <td title={a.operarioNombre} className="border-l border-gray-200">
      <div className="flex items-baseline justify-between gap-1">
        <span className="min-w-0 truncate">{nombreCorto(a.operarioNombre)}</span>
        <span className="mono flex-none font-semibold">
          {a.cantidad}
          {a.esMaestroExterno && <sup className="text-acento">m</sup>}
        </span>
      </div>
    </td>
  );
}

/** Una columna por operario: lo anotado en varios días del cuaderno diario (o
 *  de día y de noche) se suma en su columna (máximo 4 operarios distintos). */
function porOperario(op: CorteOperacionDTO): CorteOperacionDTO['asignaciones'] {
  const m = new Map<string, CorteOperacionDTO['asignaciones'][number]>();
  for (const a of op.asignaciones) {
    const previo = m.get(a.operarioId);
    m.set(
      a.operarioId,
      previo
        ? {
            ...previo,
            cantidad: previo.cantidad + a.cantidad,
            total: previo.total + a.total,
            esMaestroExterno: previo.esMaestroExterno || a.esMaestroExterno,
          }
        : a,
    );
  }
  return [...m.values()].sort((x, y) => y.cantidad - x.cantidad);
}

/** Saldo = prendas que faltan costurar de la operación; 0 = completa. */
function Saldo({ op }: { op: CorteOperacionDTO }) {
  if (op.diferencia === 0) return <span style={{ color: ESTILO_ESTADO_OP.asignada.color }}>✓</span>;
  if (op.diferencia < 0)
    // columna angosta: "+28" = sobran 28 (va en la leyenda de abajo)
    return <span style={{ color: ESTILO_ESTADO_OP.parcial.color }}>+{-op.diferencia}</span>;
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
  // solo COSTURA: el empaque es un servicio aparte (después de lavandería)
  const opsCostura = corte.operaciones.filter((o) => !o.esEmpaque);
  const precioPrenda = opsCostura.reduce((a, o) => a + o.ct, 0);
  const totalCostura = corte.costoTotalCorte - corte.costoEmpaqueCorte;
  const completas = opsCostura.filter((o) => o.estado === 'asignada').length;
  // lo que todavía no tiene dueño: prendas del saldo × su CT
  const faltaAsignar = opsCostura.reduce((a, o) => a + Math.max(0, o.diferencia) * o.ct, 0);
  const abierto = corte.estado === 'abierto';
  const curva = curvaTallas(corte);

  return (
    <div className="operaciones-impresas hidden print:block">
      <div className="mb-1.5 flex items-start justify-between gap-4">
        <div>
          <div className="text-sm font-semibold">
            Operaciones · COD {corte.codigo} · {corte.modeloNombre}
          </div>
          <div className="text-xs">
            Precio por prenda (Σ CT){' '}
            <span className="mono font-semibold">Bs {formatBs(precioPrenda)}</span>
            <span className="text-gray-500"> · </span>
            Total de costura <span className="mono font-semibold">Bs {formatBs(totalCostura)}</span>
          </div>
        </div>
        <div className="flex-none text-right">
          <div className="text-xs whitespace-nowrap text-gray-600">
            {corte.cantidadTotal} prendas · {completas}/{opsCostura.length} operaciones completas
          </div>
          {/* curva de tallas (corte + plus), debajo de las prendas */}
          <table className="curva-tallas mt-0.5 ml-auto">
            <tbody>
              <tr>
                <th className="pr-1 text-left">Talla</th>
                {curva.map((t) => (
                  <th key={t.talla} className="mono text-right">
                    {t.talla}
                  </th>
                ))}
              </tr>
              <tr>
                <td className="pr-1 text-left text-gray-600">Prendas</td>
                {curva.map((t) => (
                  <td key={t.talla} className="mono text-right">
                    {t.prendas}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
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

      {/* anchos fijos (table-layout: fixed): la hoja oficio vertical da ~720 px
          a tamaño real (letra ~8.5 pt); la operación se lleva lo que sobra y
          puede partirse en dos renglones */}
      <table className="w-full">
        <colgroup>
          <col style={{ width: 18 }} />
          <col style={{ width: 62 }} />
          <col />
          <col style={{ width: 30 }} />
          {COLUMNAS_OPERARIO.map((k) => (
            <col key={k} style={{ width: 100 }} />
          ))}
          <col style={{ width: 34 }} />
          <col style={{ width: 50 }} />
        </colgroup>
        <thead>
          <tr className="border-b border-gray-400 text-left text-gray-600">
            <th>N</th>
            <th>Máquina</th>
            <th>Operación</th>
            <th className="text-right">CT</th>
            {COLUMNAS_OPERARIO.map((k) => (
              <th key={k} className="border-l border-gray-300">
                Operario {k + 1}
              </th>
            ))}
            <th className="border-l border-gray-300 text-right">Saldo</th>
            <th className="text-right">Total</th>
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
                <td colSpan={COLUMNAS_OPERARIO.length + 1} />
                <td className="mono text-right font-semibold">
                  {formatBs(ops.reduce((a, o) => a + o.totalOperacion, 0))}
                </td>
              </tr>
              {ops.map((op) => (
                <tr key={op.id} className="border-b border-gray-200 align-top">
                  <td className="mono text-gray-500">{op.n ?? '—'}</td>
                  <td className="truncate text-gray-600" title={op.equipo}>
                    {op.equipo}
                  </td>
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
                  {COLUMNAS_OPERARIO.map((k) => (
                    <CeldaOperario key={k} a={porOperario(op)[k]} />
                  ))}
                  <td className="border-l border-gray-200 text-right font-semibold">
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
            <td colSpan={4 + COLUMNAS_OPERARIO.length} className="text-right">
              Total asignado <span className="font-normal text-gray-600">(de Bs {formatBs(totalCostura)})</span>
            </td>
            {/* el total ocupa saldo + total: "Bs 4 239.36" no entra en una sola */}
            <td colSpan={2} className="mono text-right">
              Bs {formatBs(opsCostura.reduce((a, o) => a + o.totalOperacion, 0))}
            </td>
          </tr>
          <tr>
            <td colSpan={6 + COLUMNAS_OPERARIO.length} className="text-left text-[10px] text-gray-500">
              Saldo: prendas que faltan · ✓ completa · +N sobran
              {opsCostura.some((o) => o.asignaciones.some((a) => a.esMaestroExterno)) &&
                ' · m = maestro externo (CT + diferencial)'}
              {' · nombre completo de cada operario en el acumulado de arriba'}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
