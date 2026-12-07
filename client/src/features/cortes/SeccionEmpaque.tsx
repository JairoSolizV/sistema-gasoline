import type { ReactNode } from 'react';
import { formatBs, type CorteDetalleDTO } from '@taller/shared';

// Empaque del corte (pedido del dueño 2026-12-03): es un SERVICIO como
// lavandería o bordado, y se hace cuando las prendas vuelven de lavandería. Por
// eso va después de los envíos, no frena el cierre del corte y cada empacador
// lo gana en la fecha en que lo hizo (cuenta Empaque).
export function SeccionEmpaque({ corte, children }: { corte: CorteDetalleDTO; children: ReactNode }) {
  const enLavanderia = corte.envios
    .filter((e) => e.servicio === 'lavanderia' && e.fechaDevolucion == null)
    .reduce((a, e) => a + e.cantidad, 0);

  // lo que lleva cada empacador en este corte
  const porOperario = new Map<string, { nombre: string; total: number }>();
  for (const op of corte.operaciones.filter((o) => o.esEmpaque)) {
    for (const a of op.asignaciones) {
      const p = porOperario.get(a.operarioId) ?? { nombre: a.operarioNombre, total: 0 };
      p.total += a.total;
      porOperario.set(a.operarioId, p);
    }
  }
  const empacadores = [...porOperario.values()].sort((a, b) => b.total - a.total);
  const asignado = empacadores.reduce((a, p) => a + p.total, 0);

  return (
    <section className="space-y-3 print:hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">
          Empaque{' '}
          <span className="text-sm font-normal text-gray-500">
            · servicio después de lavandería · se paga en la fecha de cada empaque
          </span>
        </h2>
        <span className="text-xs text-gray-500">
          asignado <span className="mono font-semibold">Bs {formatBs(asignado)}</span> de{' '}
          <span className="mono font-semibold">Bs {formatBs(corte.costoEmpaqueCorte)}</span>
        </span>
      </div>
      {enLavanderia > 0 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Hay <strong>{enLavanderia} prendas en lavandería</strong> sin devolver. El empaque se hace
          cuando vuelven: revisá que lo que cargás ya haya vuelto.
        </p>
      )}
      {empacadores.length > 0 && (
        <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm">
          {empacadores.map((p) => (
            <span key={p.nombre}>
              <span className="font-medium">{p.nombre}</span>{' '}
              <span className="mono">Bs {formatBs(p.total)}</span>
            </span>
          ))}
        </div>
      )}
      {children}
    </section>
  );
}
