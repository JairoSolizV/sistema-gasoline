import { formatBs, type GrupoGastoFijo } from '@taller/shared';
import { HojaOficio } from '../../components/HojaOficio';
import { COLOR_CUENTA, COLOR_GRUPO_FIJO, type CuentaFicha } from './colores';
import { pct, tipoCambio } from './formato';

// Resumen de la ficha de costo en su propia hoja, medio oficio vertical
// (pedido del dueño): cada cuenta con sus ítems, su monto por prenda y su parte
// del costo; abajo la docena, la venta y lo que deja. Solo se monta mientras se
// imprime (FichaCostoPage), y entonces la ficha no sale.

export interface ResumenCuenta {
  cuenta: CuentaFicha;
  titulo: string;
  monto: number;
  cantidad: number;
}

/** Subcuenta de los costos indirectos (Alimentación, Operativos…). */
export interface SubcuentaResumen {
  grupo: GrupoGastoFijo | 'prestamos';
  titulo: string;
  cantidad: number;
  mensual: number; // centavos al mes
}

export interface DatosResumen {
  resumen: ResumenCuenta[];
  subcuentas: SubcuentaResumen[];
  total: number;
  venta: number;
  margen: number;
  precioFijo: { docena: number; tasa: number } | null;
  docenaBs: number;
  docenaUsd: number | null;
  tasa: number | null;
  aviso: string | null;
}

/** Reparte `total` centavos según `pesos` por el mayor resto: cada parte sale
 *  redondeada y la suma da exacto el total (como el sueldo por semana). */
export function repartirMayorResto(total: number, pesos: number[]): number[] {
  const suma = pesos.reduce((a, p) => a + p, 0);
  if (suma <= 0 || total <= 0) return pesos.map(() => 0);
  const partes = pesos.map((p) => Math.floor((total * p) / suma));
  const restos = pesos.map((p, i) => ({ i, resto: (total * p) % suma }));
  let falta = total - partes.reduce((a, p) => a + p, 0);
  for (const { i } of restos.sort((a, b) => b.resto - a.resto || a.i - b.i)) {
    if (falta <= 0) break;
    partes[i] += 1;
    falta -= 1;
  }
  return partes;
}

/** Parte de cada cuenta en el costo, con 2 decimales (solo para mirar). */
const parte = (monto: number, total: number) =>
  total > 0 ? `${(Math.round((monto * 10_000) / total) / 100).toFixed(2)} %` : '—';

export function HojaResumenCosto({
  codigo,
  nombre,
  resumen,
  subcuentas,
  total,
  venta,
  margen,
  precioFijo,
  docenaBs,
  docenaUsd,
  tasa,
  aviso,
}: DatosResumen & { codigo: string; nombre: string }) {
  const items = resumen.reduce((n, r) => n + r.cantidad, 0);
  const directas = resumen.filter((r) => r.cuenta !== 'indirectos');
  const indirectos = resumen.find((r) => r.cuenta === 'indirectos');
  const montoIndirectos = indirectos?.monto ?? 0;
  // directos = costo − indirectos: los dos recuadros suman exacto el costo por prenda
  const montoDirectos = total - montoIndirectos;
  const porPrendaSub = repartirMayorResto(montoIndirectos, subcuentas.map((s) => s.mensual));
  const fila = (clave: string, color: string, titulo: string, cantidad: number, monto: number) => (
    <tr key={clave} className="cuenta">
      <td>
        <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle ${color}`} />
        {titulo}
      </td>
      <td className="num">{cantidad}</td>
      <td className="num">{formatBs(monto)}</td>
      <td className="num tenue">{parte(monto, total)}</td>
    </tr>
  );
  const bloque = (titulo: string, cuentas: number, cantidad: number, monto: number) => (
    <tr key={titulo} className="bloque">
      <td>
        {titulo} <span style={{ fontWeight: 400, fontSize: '9pt' }}>· {cuentas} {cuentas === 1 ? 'cuenta' : 'cuentas'}</span>
      </td>
      <td className="num">{cantidad}</td>
      <td className="num">{formatBs(monto)}</td>
      <td className="num">{parte(monto, total)}</td>
    </tr>
  );
  return (
    <HojaOficio
      titulo="Resumen de costo"
      detalle={[codigo.trim() && `COD ${codigo.trim()}`, nombre.trim()].filter(Boolean).join(' · ')}
      resumen={`Bs ${formatBs(total)} por prenda`}
      tamanoLetra="12pt"
    >
      {/* hoja pensada para medio oficio: va a tamaño real (sin el 72 % que
          achica las páginas enteras en medio oficio) */}
      <style>{`@media print { body { zoom: 1 !important; } }
.hoja-oficio tr.bloque td { font-weight: 700; background: #eef0f3; border-top: 1.5pt solid #000; border-bottom: 1.5pt solid #000; padding-top: 3pt; padding-bottom: 3pt; }
.hoja-oficio tr.bloque td:first-child { border-left: 1.5pt solid #000; }
.hoja-oficio tr.bloque td:last-child { border-right: 1.5pt solid #000; }
.hoja-oficio tr.cuenta td:first-child { padding-left: 16pt; }`}</style>
      <table>
        <thead>
          <tr>
            <th>Cuenta</th>
            <th className="num">Ítems</th>
            <th className="num">Bs por prenda</th>
            <th className="num">Parte</th>
          </tr>
        </thead>
        <tbody>
          {bloque('Costos directos', directas.length, directas.reduce((n, r) => n + r.cantidad, 0), montoDirectos)}
          {directas.map((r) => fila(`directo-${r.cuenta}`, COLOR_CUENTA[r.cuenta].punto, r.titulo, r.cantidad, r.monto))}
          {bloque('Costos indirectos', subcuentas.length, indirectos?.cantidad ?? 0, montoIndirectos)}
          {subcuentas.map((s, i) => fila(`indirecto-${s.grupo}`, COLOR_GRUPO_FIJO[s.grupo].punto, s.titulo, s.cantidad, porPrendaSub[i]))}
        </tbody>
        <tfoot>
          <tr>
            <td>Costo por prenda</td>
            <td className="num">{items}</td>
            <td className="num">{formatBs(total)}</td>
            <td className="num">100.00 %</td>
          </tr>
        </tfoot>
      </table>

      <table style={{ marginTop: '14pt' }}>
        <tbody>
          <tr>
            <td>Costo de la docena</td>
            <td className="num">
              Bs {formatBs(docenaBs)}
              {docenaUsd != null && ` · $us ${formatBs(docenaUsd)}`}
            </td>
          </tr>
          <tr>
            <td>
              {precioFijo
                ? `Venta por prenda ($us ${formatBs(precioFijo.docena)} la docena)`
                : `Venta por prenda (+${pct(margen)})`}
            </td>
            <td className="num" style={{ fontWeight: 700 }}>
              Bs {formatBs(venta)}
            </td>
          </tr>
          <tr>
            <td>Deja por prenda</td>
            <td className="num">Bs {formatBs(venta - total)}</td>
          </tr>
          {tasa != null && (
            <tr>
              <td className="tenue">Tipo de cambio</td>
              <td className="num tenue">{tipoCambio(tasa)}</td>
            </tr>
          )}
        </tbody>
      </table>
      {aviso && <p style={{ marginTop: '10pt', fontSize: '9pt', maxWidth: '12cm' }}>{aviso}</p>}
    </HojaOficio>
  );
}
