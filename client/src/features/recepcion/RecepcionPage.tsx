import { useState } from 'react';
import { CATEGORIAS_INSUMO, type RecepcionDTO } from '@taller/shared';
import { useCrearRecepcion, useEliminarRecepcion, useInsumosRecepcion, useRecepciones } from '../../api/recepciones';
import { puede, useSesion } from '../../api/auth';
import { ErrorApi } from '../../api/client';
import { Modal } from '../../components/Modal';
import { TABLA } from '../../components/tabla';
import { hoyLocalISO } from '../../lib/fechas';
import { aMilesimas, deMilesimas, ETIQUETA_CATEGORIA, fechaCorta, PATRON_DECIMAL } from '../costos/formato';

const claseInput =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-acento';
const mensaje = (e: unknown) => (e instanceof ErrorApi ? e.message : 'Error al guardar');

/** Recepción de insumos y telas sin precio (docs/PLAN_USUARIOS.md §4): quien
 *  recibe la mercadería anota qué llegó, cuánto y de quién. No ve precios; el
 *  precio lo completa después quien compra, desde Compras. */
export function RecepcionPage() {
  const { data: insumos } = useInsumosRecepcion();
  const { data: recepciones, isLoading } = useRecepciones();
  const crear = useCrearRecepcion();
  const { data: sesion } = useSesion();
  const puedeEditar = (['recepcion', 'inventario', 'compras'] as const).some((s) => puede(sesion, s, 'editar'));
  const [v, setV] = useState({ insumoId: '', fecha: hoyLocalISO(), cantidad: '', proveedor: '', codigoCorte: '', notas: '' });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [quitar, setQuitar] = useState<RecepcionDTO | null>(null);
  const cambiar = (k: keyof typeof v, valor: string) => setV((x) => ({ ...x, [k]: valor }));
  const insumo = insumos?.find((i) => i.id === v.insumoId);

  const onGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOk(null);
    if (!v.insumoId) return setError('Elegí el insumo o la tela');
    if (!PATRON_DECIMAL.test(v.cantidad.trim()) || aMilesimas(v.cantidad) <= 0) {
      return setError('Cantidad inválida (ej. 120 o 45.5)');
    }
    if (!v.proveedor.trim()) return setError('Indicá de quién llegó');
    try {
      await crear.mutateAsync({
        insumoId: v.insumoId,
        fecha: v.fecha,
        cantidad: aMilesimas(v.cantidad),
        proveedor: v.proveedor,
        codigoCorte: v.codigoCorte.trim() || undefined,
        notas: v.notas.trim() || undefined,
      });
      setOk(`Registrado: ${v.cantidad} ${insumo?.unidad ?? ''} de ${insumo?.nombre ?? ''}.`);
      setV((x) => ({ ...x, insumoId: '', cantidad: '', codigoCorte: '', notas: '' }));
    } catch (err) {
      setError(mensaje(err));
    }
  };

  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold">Recepción de insumos y telas</h1>
      <p className="mt-1 max-w-2xl text-sm text-gray-500">
        Anotá lo que llegó al taller: qué es, cuánto y de quién. Suma al inventario en el momento. El precio lo pone
        después quien hizo la compra.
      </p>

      {puedeEditar && (
        <form onSubmit={onGuardar} className="mt-5 max-w-2xl rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium">Insumo o tela</label>
              <select value={v.insumoId} onChange={(e) => cambiar('insumoId', e.target.value)} className={claseInput}>
                <option value="">Elegir…</option>
                {CATEGORIAS_INSUMO.map((c) => {
                  const deCat = insumos?.filter((i) => i.categoria === c) ?? [];
                  return deCat.length === 0 ? null : (
                    <optgroup key={c} label={ETIQUETA_CATEGORIA[c]}>
                      {deCat.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.nombre}
                          {i.color && !i.nombre.toLowerCase().includes(i.color.toLowerCase()) ? ` · ${i.color}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              {insumo && (
                <p className="mt-1 text-xs text-gray-500">
                  Hay {deMilesimas(insumo.stock)} {insumo.unidad} según el sistema. Si no está en la lista, avisale al
                  administrador para que lo cree.
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Cantidad recibida {insumo ? `(${insumo.unidad})` : ''}</label>
              <input
                value={v.cantidad}
                onChange={(e) => cambiar('cantidad', e.target.value)}
                inputMode="decimal"
                placeholder="ej. 120"
                className={`${claseInput} mono`}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Fecha en que llegó</label>
              <input type="date" value={v.fecha} onChange={(e) => cambiar('fecha', e.target.value)} className={claseInput} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">De quién llegó</label>
              <input
                value={v.proveedor}
                onChange={(e) => cambiar('proveedor', e.target.value)}
                placeholder="proveedor o tienda"
                className={claseInput}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Para el corte (opcional)</label>
              <input
                value={v.codigoCorte}
                onChange={(e) => cambiar('codigoCorte', e.target.value)}
                placeholder="ej. 28-1"
                className={`${claseInput} mono`}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-sm font-medium">Notas (opcional)</label>
              <input
                value={v.notas}
                onChange={(e) => cambiar('notas', e.target.value)}
                placeholder="ej. 4 rollos, falta 1 que llega el lunes"
                className={claseInput}
              />
            </div>
          </div>
          {error && <p className="mt-3 rounded-lg bg-error-suave px-3 py-2 text-xs text-error">{error}</p>}
          {ok && <p className="mt-3 rounded-lg bg-ok-suave px-3 py-2 text-xs text-ok">{ok}</p>}
          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={crear.isPending}
              className="rounded-lg bg-acento px-4 py-2 text-sm font-semibold text-white hover:bg-[#265dc2] disabled:opacity-60"
            >
              {crear.isPending ? 'Guardando…' : 'Registrar recepción'}
            </button>
          </div>
        </form>
      )}

      <h2 className="mt-8 mb-2 text-base font-semibold">Recibido, esperando precio</h2>
      <div className={TABLA.contenedor}>
        <table className="text-sm">
          <thead className={TABLA.cabecera}>
            <tr className={TABLA.filaCabecera}>
              <th className="px-3 py-2.5">Fecha</th>
              <th className="px-3 py-2.5">Insumo</th>
              <th className="px-3 py-2.5 text-right">Cantidad</th>
              <th className="px-3 py-2.5">De quién</th>
              <th className="px-3 py-2.5">Corte</th>
              <th className="px-3 py-2.5">Recibió</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-gray-500">
                  Cargando…
                </td>
              </tr>
            )}
            {recepciones?.map((r) => (
              <tr key={r.id} className={TABLA.fila}>
                <td className="px-3 py-2 whitespace-nowrap text-gray-500">{fechaCorta(r.fecha)}</td>
                <td className="max-w-[220px] px-3 py-2 font-medium">
                  {r.insumo.nombre}
                  {r.notas && <div className="text-xs font-normal text-gray-500">{r.notas}</div>}
                </td>
                <td className="mono px-3 py-2 text-right whitespace-nowrap">
                  {deMilesimas(r.cantidad)} {r.insumo.unidad}
                </td>
                <td className="px-3 py-2 text-xs text-gray-600">{r.proveedor}</td>
                <td className="mono px-3 py-2 whitespace-nowrap">{r.codigoCorte ? `COD ${r.codigoCorte}` : '—'}</td>
                <td className="px-3 py-2 text-xs text-gray-600">{r.registradoPor}</td>
                <td className="px-3 py-2 text-right text-[13px] font-medium">
                  {puedeEditar && (
                    <button onClick={() => setQuitar(r)} className="text-error hover:underline">
                      Quitar
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {recepciones?.length === 0 && (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-gray-500">
                  No hay nada esperando precio.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {quitar && <ModalQuitar recepcion={quitar} onCerrar={() => setQuitar(null)} />}
    </div>
  );
}

function ModalQuitar({ recepcion, onCerrar }: { recepcion: RecepcionDTO; onCerrar: () => void }) {
  const eliminar = useEliminarRecepcion();
  return (
    <Modal onCerrar={onCerrar}>
      <h2 className="text-lg font-semibold">Quitar recepción</h2>
      <p className="mt-2 text-sm text-gray-600">
        Se quita lo recibido de {recepcion.insumo.nombre} ({deMilesimas(recepcion.cantidad)} {recepcion.insumo.unidad}) del{' '}
        {fechaCorta(recepcion.fecha)}. Deja de sumar al inventario. Usalo solo si se cargó por error.
      </p>
      {eliminar.error != null && (
        <p className="mt-3 rounded-lg bg-error-suave px-3 py-2 text-xs text-error">{mensaje(eliminar.error)}</p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button onClick={onCerrar} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">
          Cancelar
        </button>
        <button
          onClick={() => eliminar.mutate(recepcion.id, { onSuccess: onCerrar })}
          className="rounded-lg bg-error px-4 py-2 text-sm font-semibold text-white"
        >
          Quitar
        </button>
      </div>
    </Modal>
  );
}
