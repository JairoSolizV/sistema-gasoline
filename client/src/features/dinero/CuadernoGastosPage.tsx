import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  aCentavos,
  dateADia,
  diaADate,
  formatBs,
  type CuadernoGastosDiaDTO,
  type LineaGastoDTO,
  type SeccionGastos,
} from '@taller/shared';
import { useGastosDia, useMutacionCaja } from '../../api/caja';
import { ErrorApi } from '../../api/client';
import { useEliminarCompra } from '../../api/costos';
import { ModalCompra } from '../costos/ComprasTab';
import { hoyLocalISO } from '../../lib/fechas';

// Cuaderno diario de gastos (docs/PLAN_CUADERNO_DIARIO.md §3b): como el
// cuaderno de papel. Elegís el día, tocás qué fue (compra, gasto del taller,
// luz/agua, máquinas, comida, familia), escribís el detalle y el monto, y
// listo: queda en la Caja y en la hoja semanal. Las compras de tela e insumos
// abren el mismo formulario de Compras (entran al inventario).

const DIA_MS = 86_400_000;
const LARGO = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const sumarDias = (dia: string, n: number) => dateADia(new Date(diaADate(dia).getTime() + n * DIA_MS));
const PATRON_BS = /^\d+([.,]\d{1,2})?$/;
const mensaje = (e: unknown) => (e instanceof ErrorApi ? e.message : 'No se pudo guardar');

type Tipo = { seccion: SeccionGastos; icono: string; texto: string; ayuda: string };
const TIPOS: Tipo[] = [
  { seccion: 'compras', icono: '🧵', texto: 'Tela o insumos', ayuda: 'Entra al inventario' },
  { seccion: 'taller', icono: '🏭', texto: 'Gasto del taller', ayuda: 'Transporte, impuestos, otros' },
  { seccion: 'servicios_basicos', icono: '💡', texto: 'Servicios básicos', ayuda: 'Luz, agua, gas, internet' },
  { seccion: 'maquinas', icono: '🔧', texto: 'Máquinas', ayuda: 'Repuestos, arreglos, aceite' },
  { seccion: 'alimentacion', icono: '🍲', texto: 'Comida del taller', ayuda: 'Almuerzos, refrigerios' },
  { seccion: 'familia', icono: '🏠', texto: 'Familia', ayuda: 'Gastos de la casa, aparte' },
];

const ORIGEN: Partial<Record<LineaGastoDTO['origen'], string>> = {
  anticipo: 'anticipo',
  compra_gasto: 'costos fijos',
  pago_proveedor: 'pago a proveedor',
  pago_prestamo: 'préstamo',
  liquidacion: 'cierre de mes',
};

export function CuadernoGastosPage() {
  const [parametros, setParametros] = useSearchParams();
  const hoy = hoyLocalISO();
  const fecha = parametros.get('fecha') ?? hoy;
  const ir = (f: string) => setParametros(f === hoy ? {} : { fecha: f });
  const { data, isLoading } = useGastosDia(fecha);
  const [tipo, setTipo] = useState<SeccionGastos | null>(null);
  const [compra, setCompra] = useState(false);

  const elegir = (s: SeccionGastos) => {
    if (s === 'compras') return setCompra(true);
    setTipo(tipo === s ? null : s);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Cuaderno de gastos</h1>
          <p className="text-sm text-gray-500">Lo que se compró y gastó cada día. Queda solo en la Caja y en la hoja semanal.</p>
        </div>
        <Link to={`/caja/semana?fecha=${fecha}`} className="text-sm font-medium text-acento hover:underline">
          🧾 Hoja semanal para imprimir →
        </Link>
      </div>

      {/* el día */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3">
        <button onClick={() => ir(sumarDias(fecha, -1))} className="rounded-md border px-2.5 py-1 hover:bg-gray-50" aria-label="Día anterior">
          ◀
        </button>
        <input
          type="date"
          value={fecha}
          max={hoy}
          onChange={(e) => e.target.value && ir(e.target.value)}
          className="rounded-md border border-gray-300 px-2 py-1 text-sm"
        />
        <button
          onClick={() => ir(sumarDias(fecha, 1))}
          disabled={fecha >= hoy}
          className="rounded-md border px-2.5 py-1 hover:bg-gray-50 disabled:opacity-40"
          aria-label="Día siguiente"
        >
          ▶
        </button>
        <span className="text-sm font-medium capitalize">{LARGO[diaADate(fecha).getUTCDay()]}</span>
        {fecha !== hoy && (
          <button onClick={() => ir(hoy)} className="text-sm text-acento hover:underline">
            ir a hoy
          </button>
        )}
        {data && (
          <span className="ml-auto flex gap-4 text-sm">
            <span>
              Taller <strong className="tabular-nums">Bs {formatBs(data.totalTaller)}</strong>
            </span>
            <span className="text-amber-800">
              Familia <strong className="tabular-nums">Bs {formatBs(data.totalFamilia)}</strong>
            </span>
          </span>
        )}
      </div>

      {/* qué fue */}
      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="mb-2 text-sm font-semibold">¿Qué anotás?</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {TIPOS.map((t) => (
            <button
              key={t.seccion}
              onClick={() => elegir(t.seccion)}
              className={`flex flex-col items-center gap-0.5 rounded-xl border-2 px-2 py-3 text-center transition-colors ${
                tipo === t.seccion
                  ? t.seccion === 'familia'
                    ? 'border-amber-600 bg-amber-50'
                    : 'border-acento bg-acento/10'
                  : 'border-gray-200 hover:border-gray-400'
              }`}
            >
              <span className="text-2xl">{t.icono}</span>
              <span className="text-sm font-semibold">{t.texto}</span>
              <span className="text-[11px] leading-tight text-gray-500">{t.ayuda}</span>
            </button>
          ))}
        </div>
        {tipo && data && <FormGasto key={tipo} fecha={fecha} seccion={tipo} categorias={data.categorias} />}
      </div>

      {/* lo del día */}
      {isLoading || !data ? <p className="text-sm text-gray-500">Cargando…</p> : <ListaDia data={data} />}

      {compra && <ModalCompra insumoInicial="" fechaInicial={fecha} onCerrar={() => setCompra(false)} />}
    </div>
  );
}

function FormGasto({
  fecha,
  seccion,
  categorias,
}: {
  fecha: string;
  seccion: SeccionGastos;
  categorias: CuadernoGastosDiaDTO['categorias'];
}) {
  const opciones = categorias.filter((c) => c.seccion === seccion);
  const mutar = useMutacionCaja();
  const [categoriaId, setCategoriaId] = useState(opciones[0]?.id ?? '');
  const [detalle, setDetalle] = useState('');
  const [monto, setMonto] = useState('');
  const [caja, setCaja] = useState<'efectivo' | 'banco'>('efectivo');
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const refDetalle = useRef<HTMLInputElement>(null);
  const tipo = TIPOS.find((t) => t.seccion === seccion)!;

  if (opciones.length === 0) {
    return (
      <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
        No hay categorías para «{tipo.texto}». Creala en Caja → Categorías.
      </p>
    );
  }

  const anotar = () => {
    setError(null);
    setHecho(null);
    if (!PATRON_BS.test(monto.trim()) || aCentavos(monto.trim().replace(',', '.')) <= 0) return setError('Escribí el monto (ej. 25 o 12.50)');
    const nombreCat = opciones.find((c) => c.id === categoriaId)?.nombre ?? tipo.texto;
    const descripcion = detalle.trim() || nombreCat;
    const centavos = aCentavos(monto.trim().replace(',', '.'));
    mutar.mutate(
      { tipo: 'movimiento', input: { tipo: 'egreso', caja, fecha, monto: centavos, categoriaId, descripcion } },
      {
        onSuccess: () => {
          setHecho(`✓ Anotado: ${descripcion} · Bs ${formatBs(centavos)}`);
          setDetalle('');
          setMonto('');
          refDetalle.current?.focus();
        },
        onError: (e) => setError(mensaje(e)),
      },
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        anotar();
      }}
      className="mt-4 space-y-2"
    >
      <div className="flex flex-wrap items-end gap-2">
        {opciones.length > 1 && (
          <label className="text-xs text-gray-500">
            Qué
            <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} className="mt-0.5 block rounded-lg border border-gray-300 px-2 py-2 text-sm text-gray-900">
              {opciones.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="min-w-48 flex-1 text-xs text-gray-500">
          Detalle
          <input
            ref={refDetalle}
            autoFocus
            value={detalle}
            onChange={(e) => setDetalle(e.target.value)}
            maxLength={120}
            placeholder={seccion === 'familia' ? 'ej. Mercado, colegio' : seccion === 'servicios_basicos' ? 'ej. Luz CRE de noviembre' : 'ej. Micro a la tienda'}
            className="mt-0.5 block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900"
          />
        </label>
        <label className="w-28 text-xs text-gray-500">
          Monto Bs
          <input
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            className="mt-0.5 block w-full rounded-lg border border-gray-300 px-3 py-2 text-right text-sm text-gray-900 tabular-nums"
          />
        </label>
        <div className="text-xs text-gray-500">
          Pagado con
          <div className="mt-0.5 flex overflow-hidden rounded-lg border border-gray-300 text-sm">
            {(['efectivo', 'banco'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCaja(c)}
                className={`px-3 py-2 ${caja === c ? 'bg-gray-800 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
              >
                {c === 'efectivo' ? 'Efectivo' : 'Banco/QR'}
              </button>
            ))}
          </div>
        </div>
        <button type="submit" disabled={mutar.isPending} className="rounded-lg bg-acento px-5 py-2 text-sm font-semibold text-white hover:bg-[#265dc2] disabled:opacity-50">
          Anotar
        </button>
      </div>
      {error && <p className="rounded-lg bg-error-suave px-3 py-2 text-sm text-error">{error}</p>}
      {hecho && <p className="text-sm text-ok">{hecho}</p>}
    </form>
  );
}

function ListaDia({ data }: { data: CuadernoGastosDiaDTO }) {
  const conLineas = data.secciones.filter((s) => s.lineas.length > 0);
  if (conLineas.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-6 text-center text-sm text-gray-500">
        Nada anotado este día todavía.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {conLineas.map((s) => (
        <div key={s.seccion} className={`overflow-hidden rounded-xl border bg-white ${s.familia ? 'border-amber-300' : 'border-gray-200'}`}>
          <div className={`flex items-baseline justify-between px-4 py-2 text-sm font-semibold ${s.familia ? 'bg-amber-50' : 'bg-gray-50'}`}>
            <span>
              {TIPOS.find((t) => t.seccion === s.seccion)?.icono ?? '👷'} {s.titulo}
            </span>
            <span className="tabular-nums">Bs {formatBs(s.total)}</span>
          </div>
          {s.lineas.map((l) => (
            <FilaGasto key={`${l.origen}:${l.origenId}`} l={l} />
          ))}
        </div>
      ))}
    </div>
  );
}

function FilaGasto({ l }: { l: LineaGastoDTO }) {
  const mutar = useMutacionCaja();
  const quitarCompra = useEliminarCompra();
  const [seguro, setSeguro] = useState(false);
  const aCredito = l.caja == null;
  const borrable = l.origen === 'manual' || l.origen === 'compra';
  const borrar = () =>
    l.origen === 'compra' ? quitarCompra.mutate(l.origenId) : mutar.mutate({ tipo: 'quitarMovimiento', id: l.origenId });
  const error = mutar.error ?? quitarCompra.error;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-gray-100 px-4 py-2 text-sm ${aCredito ? 'text-gray-500 italic' : ''}`}>
      <span className="min-w-0 flex-1">
        {l.descripcion}
        {l.categoria && <span className="text-xs text-gray-400"> · {l.categoria}</span>}
        {ORIGEN[l.origen] && <span className="ml-1 rounded bg-gray-100 px-1 text-[10px] text-gray-500">{ORIGEN[l.origen]}</span>}
      </span>
      <span className="w-20 text-xs text-gray-500">{aCredito ? 'a crédito' : l.caja === 'banco' ? 'Banco/QR' : l.caja === 'dolares' ? 'Dólares' : 'Efectivo'}</span>
      <span className="w-24 text-right font-medium tabular-nums">{aCredito ? `(${formatBs(l.montoBs)})` : formatBs(l.montoBs)}</span>
      <span className="w-28 text-right text-xs">
        {borrable &&
          (seguro ? (
            <>
              <button onClick={borrar} className="font-semibold text-error hover:underline">
                Sí, borrar
              </button>{' '}
              <button onClick={() => setSeguro(false)} className="text-gray-500 hover:underline">
                no
              </button>
            </>
          ) : (
            <button onClick={() => setSeguro(true)} className="text-gray-500 hover:text-error hover:underline">
              Borrar
            </button>
          ))}
      </span>
      {error != null && <span className="w-full text-xs text-error">{mensaje(error)}</span>}
    </div>
  );
}
