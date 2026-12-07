import { Fragment, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { flushSync } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  aCentavos,
  costoFicha,
  costoLinea,
  docenaEnDolares,
  formatBs,
  CM_HILO_POR_PRENDA_DEFECTO,
  medidaCierrePorDefecto,
  MERMA_HILO_DEFECTO,
  porPrendas,
  precioDeInsumo,
  redondear,
  rendimientoHilo,
  sumarFracciones,
  TITULOS_HILO,
  prendaBsDeDocenaUsd,
  type CierrePorTalla,
  type CostosFijosMesDTO,
  type Fraccion,
  type TituloHilo,
  type FichaCostoDetalleDTO,
  type FichaCostoInput,
  type InsumoDTO,
  type LineaCostoDTO,
  type LineaCostoInput,
  type LineaParaCosto,
} from '@taller/shared';
import {
  useCostosFijos,
  useEliminarFichaCosto,
  useFichaCosto,
  useGuardarFichaCosto,
  useInsumos,
} from '../../api/costos';
import { useConfiguracion } from '../../api/configuracion';
import { useModelos } from '../../api/modelos';
import { ErrorApi } from '../../api/client';
import { Modal } from '../../components/Modal';
import { BotonImprimir, imprimir, type Tamano } from '../../components/Imprimir';
import { HojaResumenCosto, type DatosResumen, type ResumenCuenta } from './HojaResumenCosto';
import { subcuentasFijas } from './FijosTab';
import { COLOR_CUENTA, COLOR_GRUPO_FIJO, items, type ColorCuenta, type CuentaFicha } from './colores';
import { detalleInsumo } from './InsumosTab';
import {
  aCentesimasPct,
  aMilesimas,
  bsUnitario,
  deMilesimas,
  ETIQUETA_TIPO_LINEA,
  numero,
  PATRON_BS,
  PATRON_DECIMAL,
  pct,
  tipoCambio,
} from './formato';

// Ficha de costo por prenda (docs/PLAN_COSTOS.md §4 etapa 2). El cálculo en
// vivo usa las mismas funciones que la API (shared/costos.ts); lo guardado lo
// vuelve a calcular el server con los precios de la última compra.
//
// Se muestra como la hoja de costos del dueño, por secciones: materia prima,
// mano de obra, insumos, avíos, servicios, logística y costos indirectos; abajo
// el costo, el margen y el precio. La sección de cada línea sale sola de su
// tipo y de la categoría de su insumo (no se guarda).

type Tipo = LineaCostoDTO['tipo'];
type Seccion = 'mp' | 'insumos' | 'avios' | 'servicios' | 'logistica';
interface Fila {
  tipo: Tipo;
  seccion: Seccion; // dónde se agregó (una línea sin insumo elegido todavía)
  concepto: string;
  insumoId: string;
  cantidad: string; // por prenda (unidades)
  largoM: string; // tizado (metros)
  prendasPorCapa: string;
  rendimiento: string; // vacío = el del insumo
  montoBs: string;
  prendas: string;
  precioBs: string;
}

const SECCIONES: {
  id: Seccion;
  titulo: string;
  columnas: [string, string, string, string]; // insumo · medida · consumo · precio
  agregar: { etiqueta: string; tipo: Tipo; concepto: string }[];
  vacia: string;
}[] = [
  {
    id: 'mp',
    titulo: 'Materia prima',
    columnas: ['Tela', 'Ancho', 'Tizado: largo ÷ prendas por capa', 'Precio'],
    agregar: [
      { etiqueta: '+ Tela', tipo: 'tela_tizado', concepto: 'Tela' },
      { etiqueta: '+ Tela por prenda', tipo: 'por_prenda', concepto: '' },
    ],
    vacia: 'Agregá la tela del tizado (y la popelina, la pretina…).',
  },
  {
    id: 'insumos',
    titulo: 'Insumos',
    columnas: ['Insumo', 'Envase', 'Consumo por prenda', 'Precio'],
    agregar: [
      { etiqueta: '+ Hilo', tipo: 'hilo', concepto: 'Hilo' },
      { etiqueta: '+ Cierre / talla', tipo: 'por_prenda', concepto: '' },
    ],
    vacia: 'Hilos, cierres y talla tejida.',
  },
  {
    id: 'avios',
    titulo: 'Avíos',
    columnas: ['Avío', 'Envase', 'Consumo por prenda', 'Precio'],
    agregar: [{ etiqueta: '+ Avío', tipo: 'por_prenda', concepto: '' }],
    vacia: 'Botón, remaches, tags, cuero, bolsa, placa…',
  },
  {
    id: 'servicios',
    titulo: 'Servicios',
    columnas: ['', '', '', 'Bs por prenda'],
    agregar: [
      { etiqueta: '+ Lavandería', tipo: 'precio_prenda', concepto: 'Lavandería' },
      { etiqueta: '+ Bordado / láser / serigrafía', tipo: 'precio_prenda', concepto: 'Bordado' },
    ],
    vacia: 'Lavandería, bordado, láser, serigrafía.',
  },
  {
    id: 'logistica',
    titulo: 'Logística',
    columnas: ['Monto repartido entre prendas', '', '', ''],
    agregar: [{ etiqueta: '+ Logística', tipo: 'prorrateo', concepto: 'Flete' }],
    vacia: 'Flete, saco, pasajes: un monto que se reparte entre las prendas.',
  },
];
const ORDEN_SECCION = Object.fromEntries(SECCIONES.map((s, i) => [s.id, i])) as Record<Seccion, number>;

/** Sección de un insumo que se cuenta por prenda. */
function seccionDeInsumo(i: InsumoDTO): Seccion {
  if (i.categoria === 'tela') return 'mp';
  if (i.categoria === 'hilo' || i.categoria === 'cierre' || i.porTalla) return 'insumos';
  return 'avios';
}

/** Sección de una línea: por su tipo y, si es por prenda, por su insumo. */
function seccionDe(f: Fila, ins: InsumoDTO | undefined): Seccion {
  switch (f.tipo) {
    case 'tela_tizado':
      return 'mp';
    case 'hilo':
      return 'insumos';
    case 'precio_prenda':
      return 'servicios';
    case 'prorrateo':
      return 'logistica';
    case 'por_prenda':
      return ins ? seccionDeInsumo(ins) : f.seccion;
  }
}

const FILA_VACIA: Omit<Fila, 'tipo' | 'seccion'> = {
  concepto: '',
  insumoId: '',
  cantidad: '1',
  largoM: '',
  prendasPorCapa: '',
  rendimiento: '',
  montoBs: '',
  prendas: '',
  precioBs: '',
};
const bs = (s: string) => aCentavos(s.trim().replace(',', '.'));
/** Lo escrito en un campo, como sale en papel: con 2 decimales (el campo guarda lo exacto). */
const enPapel = (s: string) => (PATRON_DECIMAL.test(s.trim()) ? numero(Number(s.trim().replace(',', '.'))) : s);
const entero = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN);
const claseInput =
  'w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-acento';
const claseCorto = 'mono rounded-md border border-gray-300 bg-white px-2 py-1 text-right text-sm outline-none focus:border-acento';
const mensaje = (e: unknown) => (e instanceof ErrorApi ? e.message : 'Error al guardar');

function aFila(l: LineaCostoDTO, insumos: Map<string, InsumoDTO>): Fila {
  const f: Fila = {
    tipo: l.tipo,
    seccion: 'avios',
    concepto: l.concepto,
    insumoId: l.insumo?.id ?? '',
    cantidad: l.cantidad != null ? deMilesimas(l.cantidad) : '1',
    largoM: l.largoMm != null ? deMilesimas(l.largoMm) : '',
    prendasPorCapa: l.prendasPorCapa?.toString() ?? '',
    rendimiento: l.rendimiento?.toString() ?? '',
    montoBs: l.monto != null ? (l.monto / 100).toFixed(2) : '',
    prendas: l.prendas?.toString() ?? '',
    precioBs: l.precio != null ? (l.precio / 100).toFixed(2) : '',
  };
  return { ...f, seccion: seccionDe(f, insumos.get(f.insumoId)) };
}

/** Línea para la API, o un mensaje si le falta algo. */
function aLineaInput(f: Fila, nombre: string): LineaCostoInput | string {
  const n = nombre;
  const concepto = f.concepto.trim() || ETIQUETA_TIPO_LINEA[f.tipo];
  switch (f.tipo) {
    case 'tela_tizado':
      if (!f.insumoId) return `${n}: elegí la tela`;
      if (!PATRON_DECIMAL.test(f.largoM.trim()) || !(entero(f.prendasPorCapa) > 0)) {
        return `${n}: indicá el largo del tizado (m) y las prendas por capa`;
      }
      return {
        tipo: 'tela_tizado',
        concepto,
        insumoId: f.insumoId,
        largoMm: aMilesimas(f.largoM),
        prendasPorCapa: entero(f.prendasPorCapa),
      };
    case 'hilo':
      if (!f.insumoId) return `${n}: elegí el hilo`;
      if (f.rendimiento.trim() && !(entero(f.rendimiento) > 0)) return `${n}: rendimiento inválido`;
      return {
        tipo: 'hilo',
        concepto,
        insumoId: f.insumoId,
        rendimiento: f.rendimiento.trim() ? entero(f.rendimiento) : null,
      };
    case 'por_prenda':
      if (!f.insumoId) return `${n}: elegí el insumo`;
      if (!PATRON_DECIMAL.test(f.cantidad.trim()) || aMilesimas(f.cantidad) < 1) return `${n}: cantidad inválida`;
      return { tipo: 'por_prenda', concepto, insumoId: f.insumoId, cantidad: aMilesimas(f.cantidad) };
    case 'precio_prenda':
      if (!PATRON_BS.test(f.precioBs.trim())) return `${n}: indicá el precio por prenda`;
      return { tipo: 'precio_prenda', concepto, precio: bs(f.precioBs) };
    case 'prorrateo':
      if (!PATRON_BS.test(f.montoBs.trim()) || !(entero(f.prendas) > 0)) {
        return `${n}: indicá el monto y entre cuántas prendas se reparte`;
      }
      return { tipo: 'prorrateo', concepto, monto: bs(f.montoBs), prendas: entero(f.prendas) };
  }
}

/** Metros por prenda y merma de la ficha, para el hilo por metros. */
interface HiloFicha {
  cm: Record<TituloHilo, number>;
  merma: number;
}

/** Prendas por cono de una fila de hilo (por metros si se puede; si no, el "rinde"). */
function rindeDeFila(f: Fila, ins: InsumoDTO | undefined, hilo: HiloFicha) {
  return rendimientoHilo({
    titulo: ins?.titulo ?? null,
    yardasPorCono: ins?.yardasPorCono ?? null,
    cmPorPrenda: hilo.cm,
    mermaPct: hilo.merma,
    // un "rinde" a mano inválido (NaN) no cuenta: queda el del insumo
    rendimiento: (Number.isInteger(entero(f.rendimiento)) && entero(f.rendimiento) > 0 ? entero(f.rendimiento) : null) ?? ins?.rendimiento ?? null,
  });
}

/** Precio del insumo: última compra o, sin compras, el de referencia del envase. */
const precioDe = (ins: InsumoDTO | undefined) =>
  ins ? precioDeInsumo(ins) : { precio: null, referencia: false };

/** Costo en vivo de una fila (null = no calculable todavía). */
function aLineaCalculo(f: Fila, insumos: Map<string, InsumoDTO>, hilo: HiloFicha): LineaParaCosto | null {
  const ins = insumos.get(f.insumoId);
  const { precio } = precioDe(ins);
  const l = aLineaInput(f, '');
  if (typeof l === 'string') return null;
  switch (l.tipo) {
    case 'tela_tizado':
      return { tipo: 'tela_tizado', largoMm: l.largoMm, prendasPorCapa: l.prendasPorCapa, precio };
    case 'hilo': {
      const r = rindeDeFila(f, ins, hilo).rendimiento;
      return { tipo: 'hilo', rendimiento: r ?? { num: 1n, den: 1n }, precio: r ? precio : null };
    }
    case 'por_prenda':
      return { tipo: 'por_prenda', cantidad: l.cantidad, precio };
    case 'precio_prenda':
      return { tipo: 'precio_prenda', precio: l.precio };
    case 'prorrateo':
      return { tipo: 'prorrateo', monto: l.monto, prendas: l.prendas };
  }
}

const SIN_PRECIO: LineaParaCosto = { tipo: 'por_prenda', cantidad: 0, precio: null };

export function FichaCostoPage() {
  const { fichaId } = useParams();
  const esNueva = fichaId === 'nueva';
  const { data: ficha, isLoading } = useFichaCosto(esNueva ? undefined : fichaId);
  const { data: insumos } = useInsumos();
  // las secciones de las líneas salen de sus insumos: se espera a tenerlos
  if ((!esNueva && (isLoading || !ficha)) || !insumos) return <div className="p-8 text-sm text-gray-500">Cargando…</div>;
  return <Editor key={ficha?.id ?? 'nueva'} ficha={esNueva ? null : ficha!} insumos={insumos} />;
}

function Editor({ ficha, insumos }: { ficha: FichaCostoDetalleDTO | null; insumos: InsumoDTO[] }) {
  const navigate = useNavigate();
  const { data: modelos } = useModelos();
  const { data: config } = useConfiguracion();
  const ahora = new Date();
  const { data: fijos } = useCostosFijos(ahora.getFullYear(), ahora.getMonth() + 1);
  const guardar = useGuardarFichaCosto();
  const eliminar = useEliminarFichaCosto();
  const porId = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);

  const [codigo, setCodigo] = useState(ficha?.codigo ?? '');
  const [nombre, setNombre] = useState(ficha?.nombre ?? '');
  const [modeloId, setModeloId] = useState(ficha?.modelo?.id ?? '');
  const [manoBs, setManoBs] = useState(ficha?.manoDeObraManual != null ? (ficha.manoDeObraManual / 100).toFixed(2) : '');
  const [empaqueBs, setEmpaqueBs] = useState(ficha?.empaqueManual != null ? (ficha.empaqueManual / 100).toFixed(2) : '');
  const [servicio, setServicio] = useState(ficha?.servicioCorteInterno ?? true);
  const [margenPct, setMargenPct] = useState(ficha?.margenPropio != null ? String(ficha.margenPropio / 100) : '');
  // precio fijo de la docena en $us (docs/PLAN_DOLARES.md); vacío = costo + margen
  const [docenaUsd, setDocenaUsd] = useState(ficha?.precioDocenaFijo ? (ficha.ventaDocenaUsd / 100).toFixed(2) : '');
  const [notas, setNotas] = useState(ficha?.notas ?? '');
  const [filas, setFilas] = useState<Fila[]>(() => ficha?.lineas.map((l) => aFila(l, porId)) ?? []);
  // requerimiento de insumos: medida del cierre de cada talla ([] = regla por defecto)
  const [cierres, setCierres] = useState<CierrePorTalla[]>(ficha?.cierresPorTalla ?? []);
  // requerimiento: metros de cada hilo por prenda (vacíos = los de la hoja)
  const [mermaHilo, setMermaHilo] = useState(ficha?.mermaHilo != null ? String(ficha.mermaHilo) : '');
  const [metrosHilo, setMetrosHilo] = useState<Record<TituloHilo, string>>(() =>
    Object.fromEntries(
      TITULOS_HILO.map((t) => [t, ficha?.cmHiloPorPrenda ? String(ficha.cmHiloPorPrenda[t] / 100) : '']),
    ) as Record<TituloHilo, string>,
  );
  const [error, setError] = useState<string | null>(null);
  const [sucio, setSucio] = useState(false);
  const [confirmarBorrar, setConfirmarBorrar] = useState(false);
  // mientras se imprime el resumen en su hoja (medio oficio), la ficha no sale
  const [hojaResumen, setHojaResumen] = useState(false);
  const imprimirResumen = (tamano: Tamano) => {
    flushSync(() => setHojaResumen(true));
    const terminar = () => {
      setHojaResumen(false);
      window.removeEventListener('afterprint', terminar);
    };
    window.addEventListener('afterprint', terminar);
    imprimir(tamano);
  };
  useEffect(() => setSucio(true), [codigo, nombre, modeloId, manoBs, empaqueBs, servicio, margenPct, docenaUsd, notas, filas, cierres, metrosHilo, mermaHilo]);
  useEffect(() => setSucio(false), []); // recién cargada: sin cambios

  const cambiarFila = (i: number, cambio: Partial<Fila>) =>
    setFilas((fs) => fs.map((f, k) => (k === i ? { ...f, ...cambio } : f)));
  const agregar = (seccion: Seccion, tipo: Tipo, concepto: string) =>
    setFilas((fs) => [...fs, { ...FILA_VACIA, tipo, seccion, concepto }]);

  // hilo por metros: los de la ficha (vacíos = los de la hoja) y la merma
  const hiloFicha: HiloFicha = {
    cm: Object.fromEntries(
      TITULOS_HILO.map((t) => {
        const v = metrosHilo[t].trim().replace(',', '.');
        return [t, v !== '' && PATRON_DECIMAL.test(v) ? Math.round(Number(v) * 100) : CM_HILO_POR_PRENDA_DEFECTO[t]];
      }),
    ) as Record<TituloHilo, number>,
    merma: /^\d+$/.test(mermaHilo.trim()) ? Number(mermaHilo.trim()) : MERMA_HILO_DEFECTO,
  };

  // ── cálculo en vivo (mismas funciones que la API) ──
  const vinculado = Boolean(modeloId);
  const mismoModelo = ficha?.modelo?.id === modeloId;
  const manoDeObra = vinculado ? (mismoModelo ? ficha!.manoDeObra : null) : PATRON_BS.test(manoBs.trim()) ? bs(manoBs) : 0;
  const empaque = vinculado ? (mismoModelo ? ficha!.empaque : null) : PATRON_BS.test(empaqueBs.trim()) ? bs(empaqueBs) : 0;
  const servicioCorte =
    servicio && config
      ? config.tarifaBusqueda +
        config.tarifaTrazado +
        config.tarifaDobladoHoja +
        config.tarifaCorteRespaldo +
        config.tarifaClasificacionRespaldo
      : 0;
  const margen = margenPct.trim() ? aCentesimasPct(margenPct) : (config?.margenVenta ?? 0);
  // costos fijos del taller ÷ prendas de referencia (vista previa; lo guardado lo
  // calcula el server con el presupuesto exacto)
  const costoFijo: Fraccion | undefined = fijos
    ? { num: BigInt(fijos.presupuestoMensual), den: BigInt(fijos.prendasReferencia) }
    : undefined;
  const lineasCalculo = filas.map((f) => aLineaCalculo(f, porId, hiloFicha) ?? SIN_PRECIO);
  const calculo = costoFicha({
    lineas: lineasCalculo,
    manoDeObra: manoDeObra ?? 0,
    empaque: empaque ?? 0,
    servicioCorte,
    costoFijo,
    margen,
  });
  const exactas = lineasCalculo.map(costoLinea);
  const seccionDeFila = filas.map((f) => seccionDe(f, porId.get(f.insumoId)));
  /** Subtotal de una sección: suma exacta de sus líneas, redondeada una vez. */
  const subtotal = (s: Seccion) => redondear(sumarFracciones(exactas.filter((_, i) => seccionDeFila[i] === s)));
  const totalExacto = sumarFracciones([...exactas, { num: BigInt((manoDeObra ?? 0) + (empaque ?? 0) + servicioCorte), den: 1n }, costoFijo ?? null]);
  const docenaFija = docenaUsd.trim() && PATRON_BS.test(docenaUsd.trim()) ? bs(docenaUsd) : null;
  const precioFijo = docenaFija != null && config ? { docena: docenaFija, tasa: config.tasaCambioUsd } : null;
  const venta = precioFijo ? prendaBsDeDocenaUsd(precioFijo.docena, precioFijo.tasa) : calculo.precioVenta;

  const onGuardar = async () => {
    setError(null);
    if (!nombre.trim()) return setError('Falta el nombre de la ficha');
    // se guardan en el orden de las secciones (y dentro de cada una, como están)
    const ordenadas = filas
      .map((f, i) => ({ f, i, s: ORDEN_SECCION[seccionDeFila[i]] }))
      .sort((a, b) => a.s - b.s || a.i - b.i);
    const lineas: LineaCostoInput[] = [];
    for (const { f, s } of ordenadas) {
      const sec = SECCIONES[s];
      const l = aLineaInput(f, `${sec.titulo} · ${f.concepto.trim() || 'línea sin nombre'}`);
      if (typeof l === 'string') return setError(l);
      lineas.push(l);
    }
    if (!vinculado && manoBs.trim() && !PATRON_BS.test(manoBs.trim())) return setError('Mano de obra inválida');
    if (margenPct.trim() && !PATRON_DECIMAL.test(margenPct.trim())) return setError('Margen inválido (ej. 30)');
    if (docenaUsd.trim() && docenaFija == null) return setError('Precio de la docena inválido (ej. 85.50)');
    if (cierres.some((c) => !Number.isInteger(c.talla))) return setError('Talla inválida en los cierres');
    if (new Set(cierres.map((c) => c.talla)).size !== cierres.length) return setError('Hay una talla repetida en los cierres');
    const conMetros = TITULOS_HILO.some((t) => metrosHilo[t].trim() !== '');
    if (mermaHilo.trim() && !(/^\d+$/.test(mermaHilo.trim()) && Number(mermaHilo) <= 100)) {
      return setError('Merma del hilo inválida (un % entero, ej. 10)');
    }
    if (TITULOS_HILO.some((t) => metrosHilo[t].trim() !== '' && !PATRON_DECIMAL.test(metrosHilo[t].trim()))) {
      return setError('Metros de hilo por prenda inválidos (ej. 12 o 12.5)');
    }
    const input: FichaCostoInput = {
      codigo,
      nombre,
      modeloId: modeloId || null,
      manoDeObra: !vinculado && manoBs.trim() ? bs(manoBs) : null,
      empaque: !vinculado && empaqueBs.trim() ? bs(empaqueBs) : null,
      servicioCorteInterno: servicio,
      margen: margenPct.trim() ? aCentesimasPct(margenPct) : null,
      precioDocenaUsd: docenaFija,
      notas,
      cierresPorTalla: cierres.length ? [...cierres].sort((a, b) => a.talla - b.talla) : null,
      // los títulos vacíos toman el valor de la hoja
      cmHiloPorPrenda: conMetros
        ? (Object.fromEntries(
            TITULOS_HILO.map((t) => [
              t,
              metrosHilo[t].trim() === ''
                ? CM_HILO_POR_PRENDA_DEFECTO[t]
                : Math.round(Number(metrosHilo[t].trim().replace(',', '.')) * 100),
            ]),
          ) as Record<TituloHilo, number>)
        : null,
      mermaHilo: mermaHilo.trim() ? Number(mermaHilo.trim()) : null,
      lineas,
    };
    const guardada = await guardar.mutateAsync({ id: ficha?.id ?? null, input });
    setFilas(ordenadas.map((o) => o.f));
    setSucio(false);
    if (!ficha) navigate(`/costos/fichas/${guardada.id}`, { replace: true });
  };

  /** Insumos que se pueden elegir en una fila (activos o ya usados en la ficha). */
  const opcionesInsumo = (f: Fila) =>
    insumos.filter(
      (i) =>
        (i.activo || filas.some((x) => x.insumoId === i.id)) &&
        (f.tipo === 'tela_tizado'
          ? i.categoria === 'tela'
          : f.tipo === 'hilo'
            ? i.categoria === 'hilo'
            : i.categoria !== 'hilo' && seccionDeInsumo(i) === f.seccion),
    );

  // cuántos ítems tiene cada cuenta (para dimensionarla de un vistazo)
  const cuantas = (s: Seccion) => seccionDeFila.filter((x) => x === s).length;
  // el EMPAQUE es un servicio (como lavandería o bordado; pedido del dueño
  // 2026-12-03): va en la cuenta Servicios, no en Mano de obra
  const itemsMano = [manoDeObra, servicioCorte].filter((m) => (m ?? 0) > 0).length;
  const itemsEmpaque = (empaque ?? 0) > 0 ? 1 : 0;
  const itemsFijos = fijos?.presupuestoDetalle.length ?? 0;
  const resumen: ResumenCuenta[] = [
    { cuenta: 'mp', titulo: 'Materia prima', monto: subtotal('mp'), cantidad: cuantas('mp') },
    { cuenta: 'mano', titulo: 'Mano de obra', monto: (manoDeObra ?? 0) + servicioCorte, cantidad: itemsMano },
    { cuenta: 'insumos', titulo: 'Insumos', monto: subtotal('insumos'), cantidad: cuantas('insumos') },
    { cuenta: 'avios', titulo: 'Avíos', monto: subtotal('avios'), cantidad: cuantas('avios') },
    {
      cuenta: 'servicios',
      titulo: 'Servicios',
      monto: subtotal('servicios') + (empaque ?? 0),
      cantidad: cuantas('servicios') + itemsEmpaque,
    },
    ...(cuantas('logistica') > 0
      ? [{ cuenta: 'logistica' as const, titulo: 'Logística', monto: subtotal('logistica'), cantidad: cuantas('logistica') }]
      : []),
    { cuenta: 'indirectos', titulo: 'Costos indirectos', monto: calculo.costoFijo, cantidad: itemsFijos },
  ];

  const titulo = [codigo, nombre].filter((x) => x.trim()).join(' ') || 'nueva';
  const directas = resumen.filter((r) => r.cuenta !== 'indirectos');
  const datosResumen: DatosResumen = {
    resumen,
    total: calculo.total,
    venta,
    margen,
    precioFijo,
    docenaBs: redondear(porPrendas(totalExacto, 12)),
    docenaUsd: config ? docenaEnDolares(calculo.total, config.tasaCambioUsd) : null,
    tasa: config?.tasaCambioUsd ?? null,
    subcuentas: subcuentasFijas(fijos).map((s) => ({
      grupo: s.grupo,
      titulo: s.titulo,
      cantidad: s.lineas.length,
      mensual: s.mensual,
    })),
    aviso: calculo.incompleto
      ? 'Hay insumos sin precio (registrá una compra o el precio del envase): el costo es parcial.'
      : manoDeObra == null
        ? 'La mano de obra del modelo se calcula al guardar.'
        : null,
  };

  return (
    <>
    {hojaResumen && <HojaResumenCosto codigo={codigo} nombre={nombre} {...datosResumen} />}
    <div
      className={`ficha-impresa p-8 print:p-0 ${hojaResumen ? 'print:hidden' : ''}`}
      data-una-hoja
      data-pdf-nombre={`Ficha de costo ${titulo}`}
    >
      <div className="text-xs text-gray-500 print:hidden">
        <Link to="/costos" className="hover:underline">
          Costos
        </Link>{' '}
        / {ficha?.nombre ?? 'Nueva ficha'}
      </div>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div className="grid min-w-80 flex-1 grid-cols-[6rem_1fr] gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">Código</label>
            <input value={codigo} onChange={(e) => setCodigo(e.target.value)} className={claseInput} placeholder="31" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-500">Modelo</label>
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className={`${claseInput} text-base font-semibold`}
              placeholder="ej. CLASICO GSLN FRONT"
            />
          </div>
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-medium text-gray-500">
              Vinculada a un modelo de Taller · Pagos (de ahí salen la costura y el empaque)
            </label>
            <select value={modeloId} onChange={(e) => setModeloId(e.target.value)} className={claseInput}>
              <option value="">Sin vincular (costura y empaque a mano)</option>
              {modelos?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </div>
        </div>
        {/* el resumen va en su propia hoja (medio oficio vertical), no en la de la ficha */}
        <div className="flex flex-col items-end gap-2 print:hidden">
          <ResumenCosto {...datosResumen} />
          <BotonImprimir
            texto="Imprimir resumen"
            tamanos={['medio-v']}
            alElegir={imprimirResumen}
            archivo={`Resumen de costo ${titulo}`}
          />
        </div>
      </div>

      {/* en papel: sin ancho mínimo y las columnas al ancho de lo que tienen
          (index.css, .ficha-impresa), para que la ficha entre en una hoja oficio */}
      <div className="mt-5 overflow-x-auto rounded-xl border border-gray-300 bg-white shadow-sm print:mt-2 print:overflow-visible print:shadow-none">
        <table className="w-full min-w-[980px] text-sm print:min-w-0">
          <colgroup>
            <col className="w-48" />
            <col />
            <col className="w-40" />
            <col className="w-64" />
            <col className="w-36" />
            <col className="w-28" />
            <col className="w-10" />
          </colgroup>
          {/* costos directos: materia prima, mano de obra, insumos, avíos, servicios
              (y logística). Su total = costo por prenda − indirectos, así las dos
              partes suman exacto el costo (cada una ya viene redondeada) */}
          <tbody>
            <BandaCostos
              titulo="Costos directos"
              detalle={`${cuentas(directas.length)} · ${items(directas.reduce((n, r) => n + r.cantidad, 0))}`}
              monto={calculo.total - calculo.costoFijo}
            />
          </tbody>
          {/* materia prima */}
          <SeccionLineas
            sec={SECCIONES[0]}
            filas={filas}
            seccionDeFila={seccionDeFila}
            subtotal={subtotal('mp')}
            ctx={{ porId, hiloFicha, calculo, opcionesInsumo, cambiarFila, setFilas, agregar }}
          />

          {/* mano de obra: costura del modelo (CT) o a mano y servicio de corte;
              el empaque va en Servicios */}
          <tbody className={`border-l-4 ${COLOR_CUENTA.mano.franja}`}>
            <EncabezadoSeccion
              titulo="Mano de obra"
              color={COLOR_CUENTA.mano}
              cantidad={itemsMano}
              columnas={[vinculado ? 'Del modelo vinculado' : 'Escrita a mano', '', '', '']}
              subtotal={(manoDeObra ?? 0) + servicioCorte}
            />
            <FilaFija
              concepto="Costura"
              detalle={
                vinculado ? (
                  <span className="text-xs text-gray-500">Σ CT de las operaciones de costura (última versión)</span>
                ) : (
                  <span className="flex items-center gap-1.5 text-xs text-gray-500">
                    Bs
                    <input value={manoBs} onChange={(e) => setManoBs(e.target.value)} inputMode="decimal" className={`${claseCorto} w-24`} />
                    por prenda
                  </span>
                )
              }
              monto={manoDeObra}
            />
            <FilaFija
              concepto="Corte"
              detalle={
                <label className="flex items-center gap-2 text-xs text-gray-600">
                  <input type="checkbox" checked={servicio} onChange={(e) => setServicio(e.target.checked)} />
                  {servicio
                    ? 'Corte interno: búsqueda, trazado, doblado, corte y clasificación (tarifas de Configuración)'
                    : 'Corte externo: no suma'}
                </label>
              }
              monto={servicioCorte}
            />
          </tbody>

          {SECCIONES.slice(1).map((sec) =>
            sec.id === 'logistica' && !filas.some((_, i) => seccionDeFila[i] === 'logistica') ? null : (
              <SeccionLineas
                key={sec.id}
                sec={sec}
                filas={filas}
                seccionDeFila={seccionDeFila}
                subtotal={subtotal(sec.id) + (sec.id === 'servicios' ? (empaque ?? 0) : 0)}
                ctx={{ porId, hiloFicha, calculo, opcionesInsumo, cambiarFila, setFilas, agregar }}
                // el empaque es un servicio más (después de lavandería)
                fijas={
                  sec.id === 'servicios'
                    ? {
                        cantidad: itemsEmpaque,
                        filas: (
                          <FilaFija
                            concepto="Empaque"
                            detalle={
                              vinculado ? (
                                <span className="text-xs text-gray-500">Σ CT de las operaciones de empaque del modelo</span>
                              ) : (
                                <span className="flex items-center gap-1.5 text-xs text-gray-500">
                                  Bs
                                  <input value={empaqueBs} onChange={(e) => setEmpaqueBs(e.target.value)} inputMode="decimal" className={`${claseCorto} w-24`} />
                                  por prenda
                                </span>
                              )
                            }
                            monto={empaque}
                          />
                        ),
                      }
                    : undefined
                }
              />
            ),
          )}

          <CostosIndirectos fijos={fijos} costoFijo={calculo.costoFijo} />

          {/* costo, margen y precio, como el pie de la hoja */}
          <tbody className="border-t-2 border-gray-400">
            <tr className="bg-gray-50">
              <td colSpan={5} className="px-4 py-2 text-right text-sm font-semibold uppercase tracking-wide">
                Costo por prenda
              </td>
              <td className="mono px-2 py-2 text-right text-base font-bold">{formatBs(calculo.total)}</td>
              <td />
            </tr>
            <tr>
              <td colSpan={5} className="px-4 py-2 text-right">
                {precioFijo ? (
                  <span className="text-sm text-gray-600">
                    Precio fijo: $us {formatBs(precioFijo.docena)} la docena al T/C {tipoCambio(precioFijo.tasa)} · te deja
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 text-sm text-gray-600">
                    Margen
                    <input
                      value={margenPct}
                      onChange={(e) => setMargenPct(e.target.value)}
                      inputMode="decimal"
                      placeholder={config ? String(config.margenVenta / 100) : ''}
                      title="Vacío = el margen general de Configuración"
                      className={`${claseCorto} w-16`}
                    />
                    %
                  </span>
                )}
              </td>
              <td className={`mono px-2 py-2 text-right font-semibold ${venta - calculo.total < 0 ? 'text-error' : 'text-ok'}`}>
                {formatBs(venta - calculo.total)}
              </td>
              <td />
            </tr>
            <tr className="bg-ok-suave">
              <td colSpan={5} className="px-4 py-2 text-right text-sm font-semibold uppercase tracking-wide">
                Precio de venta por prenda
              </td>
              <td className="mono px-2 py-2 text-right text-base font-bold text-ok">{formatBs(venta)}</td>
              <td />
            </tr>
            <tr>
              <td colSpan={7} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2 text-sm">
                  <span className="text-gray-600">
                    Docena:{' '}
                    <span className="mono font-semibold">
                      costo Bs {formatBs(redondear(porPrendas(totalExacto, 12)))}
                      {config ? ` · $us ${formatBs(docenaEnDolares(calculo.total, config.tasaCambioUsd))}` : ''}
                    </span>
                  </span>
                  <label className="inline-flex items-center gap-2 text-gray-600">
                    Precio fijo de la docena $us
                    <input
                      value={docenaUsd}
                      onChange={(e) => setDocenaUsd(e.target.value)}
                      inputMode="decimal"
                      placeholder={config ? formatBs(docenaEnDolares(calculo.precioVenta, config.tasaCambioUsd)) : ''}
                      title="Vacío = costo + margen"
                      className={`${claseCorto} w-24`}
                    />
                  </label>
                  {config && <span className="text-gray-500">T/C {tipoCambio(config.tasaCambioUsd)}</span>}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="metros-hilo mt-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm print:mt-2 print:flex print:items-center print:gap-4 print:px-3 print:py-1 print:shadow-none">
        <div className="text-sm font-semibold">Metros de hilo por prenda</div>
        <div className="text-xs text-gray-500 print:hidden">
          Para el requerimiento: conos que consume un corte = prendas × metros ÷ metros del cono (sus
          yardas). Se compra el mayor entre esto y la carga de las máquinas. Vacío = el de la hoja.
        </div>
        <div className="mt-3 flex flex-wrap gap-4 print:mt-0">
          {TITULOS_HILO.map((t) => (
            <label key={t} className="text-xs">
              <span className="mb-1 block font-medium text-gray-600">Hilo {t}</span>
              <span className="flex items-center gap-1.5">
                <input
                  value={metrosHilo[t]}
                  onChange={(e) => setMetrosHilo({ ...metrosHilo, [t]: e.target.value })}
                  inputMode="decimal"
                  placeholder={String(CM_HILO_POR_PRENDA_DEFECTO[t] / 100)}
                  className="mono w-20 rounded-md border border-gray-300 px-2 py-1 text-right text-sm outline-none focus:border-acento"
                />
                <span className="text-gray-500">m</span>
              </span>
            </label>
          ))}
          <label className="text-xs">
            <span className="mb-1 block font-medium text-gray-600">Merma</span>
            <span className="flex items-center gap-1.5">
              <input
                value={mermaHilo}
                onChange={(e) => setMermaHilo(e.target.value)}
                inputMode="numeric"
                placeholder={String(MERMA_HILO_DEFECTO)}
                className="mono w-16 rounded-md border border-gray-300 px-2 py-1 text-right text-sm outline-none focus:border-acento"
              />
              <span className="text-gray-500">%</span>
            </span>
          </label>
        </div>
        <p className="mt-2 text-xs text-gray-500 print:hidden">
          El costo del hilo de esta ficha también sale de acá: precio del cono × metros por prenda (con la
          merma) ÷ metros del cono. Los hilos sin yardas cargadas usan el "rinde" escrito a mano.
        </p>
        <MedirHilo
          insumos={insumos}
          onUsar={(metros) => {
            setMetrosHilo({ ...metrosHilo, ...metros });
            setMermaHilo('0');
          }}
        />
      </div>

      <CierresPorTalla
        cierres={cierres}
        setCierres={setCierres}
        medidas={[
          ...new Set(insumos.filter((i) => i.categoria === 'cierre' && i.medidaCm).map((i) => i.medidaCm!)),
        ].sort((a, b) => a - b)}
      />

      <div className={`mt-4 print:mt-2 ${notas.trim() ? '' : 'print:hidden'}`}>
        <label className="mb-1 block text-sm font-medium print:mb-0 print:text-[11px]">Notas</label>
        <textarea value={notas} onChange={(e) => setNotas(e.target.value)} rows={2} className={`${claseInput} print:text-[11px]`} />
      </div>

      {(error || guardar.error != null) && (
        <p className="mt-3 rounded-lg bg-error-suave px-3 py-2 text-sm text-error">{error ?? mensaje(guardar.error)}</p>
      )}
      <div className="mt-4 flex items-center justify-between gap-3 print:hidden">
        {ficha ? (
          <button onClick={() => setConfirmarBorrar(true)} className="text-sm font-medium text-error hover:underline">
            Eliminar ficha
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-3">
          {ficha && !sucio && <span className="text-sm text-gray-500 print:hidden">Guardada</span>}
          <button
            onClick={() => void onGuardar().catch(() => undefined)}
            disabled={guardar.isPending}
            className="rounded-lg bg-acento px-5 py-2 text-sm font-semibold text-white hover:bg-[#265dc2] disabled:opacity-60"
          >
            {ficha ? 'Guardar cambios' : 'Crear ficha'}
          </button>
        </div>
      </div>

      {confirmarBorrar && ficha && (
        <Modal onCerrar={() => setConfirmarBorrar(false)}>
          <h2 className="text-lg font-semibold">Eliminar ficha de costo</h2>
          <p className="mt-2 text-sm text-gray-600">
            Se elimina la ficha de <strong>{ficha.nombre}</strong>. Los insumos y compras quedan.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button onClick={() => setConfirmarBorrar(false)} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50">
              Cancelar
            </button>
            <button
              onClick={() => eliminar.mutate(ficha.id, { onSuccess: () => navigate('/costos') })}
              className="rounded-lg bg-error px-4 py-2 text-sm font-semibold text-white"
            >
              Eliminar
            </button>
          </div>
        </Modal>
      )}
    </div>
    </>
  );
}

/** Resumen arriba a la derecha: cada sección, el costo y el precio. En la
 *  hoja de la ficha no sale: se imprime aparte en medio oficio (HojaResumenCosto). */
function ResumenCosto({ resumen, total, venta, margen, precioFijo, docenaBs, docenaUsd, tasa, aviso }: DatosResumen) {
  return (
    <div className="min-w-72 rounded-xl border border-gray-300 bg-white p-4 text-sm shadow-sm">
      {resumen.map((r) => (
        <div key={r.titulo} className="flex items-center justify-between gap-6">
          <span className="flex items-center gap-2 text-gray-600">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${COLOR_CUENTA[r.cuenta].punto}`} />
            {r.titulo}
            <span className="text-[11px] text-gray-400">{r.cantidad}</span>
          </span>
          <span className="mono">{formatBs(r.monto)}</span>
        </div>
      ))}
      <div className="mt-2 flex justify-between gap-6 border-t border-gray-200 pt-2">
        <span className="font-semibold">Costo por prenda</span>
        <span className="mono text-lg font-semibold">Bs {formatBs(total)}</span>
      </div>
      <div className="flex justify-between gap-6 text-xs text-gray-500">
        <span>Docena</span>
        <span className="mono">
          Bs {formatBs(docenaBs)}
          {docenaUsd != null && ` · $us ${formatBs(docenaUsd)}`}
        </span>
      </div>
      <div className="mt-1 flex justify-between gap-6">
        <span className="text-gray-500">
          {precioFijo ? `Venta ($us ${formatBs(precioFijo.docena)} la docena)` : `Venta (+${pct(margen)})`}
        </span>
        <span className="mono font-semibold text-ok">Bs {formatBs(venta)}</span>
      </div>
      {tasa != null && <div className="text-right text-[11px] text-gray-400">T/C {tipoCambio(tasa)}</div>}
      {aviso && <p className="mt-2 max-w-72 text-xs text-amber-700">{aviso}</p>}
    </div>
  );
}

/** Fila gris de título de sección, con sus columnas y su subtotal. */
function EncabezadoSeccion({
  titulo,
  color,
  cantidad,
  columnas,
  subtotal,
  acciones,
}: {
  titulo: string;
  color: ColorCuenta;
  cantidad: number;
  columnas: [string, string, string, string];
  subtotal: number;
  acciones?: ReactNode;
}) {
  return (
    <tr className={`border-y border-gray-300 ${color.fondo} text-[11px] font-semibold uppercase tracking-wide text-gray-600`}>
      <td className={`whitespace-nowrap px-4 py-2 text-[13px] ${color.texto}`}>
        {titulo}
        <span className="ml-2 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal text-gray-600">
          {items(cantidad)}
        </span>
      </td>
      <td className="px-2 py-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{columnas[0]}</span>
          {acciones && <span className="flex flex-wrap gap-3 text-[12px] normal-case tracking-normal text-acento">{acciones}</span>}
        </div>
      </td>
      <td className="px-2 py-1.5">{columnas[1]}</td>
      <td className="px-2 py-1.5">{columnas[2]}</td>
      <td className="px-2 py-1.5 text-right">{columnas[3]}</td>
      <td className={`mono px-2 py-1.5 text-right text-[13px] ${color.texto}`}>{formatBs(subtotal)}</td>
      <td />
    </tr>
  );
}

const cuentas = (n: number) => `${n} ${n === 1 ? 'cuenta' : 'cuentas'}`;

/** Recuadro en negrita que separa los costos directos de los indirectos, con
 *  su total. Con `columnas`, también los títulos de "Al mes" / "Por prenda". */
function BandaCostos({
  titulo,
  detalle,
  monto,
  columnas,
}: {
  titulo: string;
  detalle: string;
  monto: number;
  columnas?: [string, string];
}) {
  return (
    <tr className="border-2 border-gray-900 bg-gray-100">
      <td colSpan={columnas ? 3 : 5} className="px-4 py-2">
        <span className="text-[13px] font-bold uppercase tracking-wide text-gray-900">{titulo}</span>
        <span className="ml-2 text-xs font-medium text-gray-600">{detalle}</span>
      </td>
      {columnas && (
        <>
          <td className="px-2 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-gray-600">{columnas[0]}</td>
          <td className="px-2 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-gray-600">{columnas[1]}</td>
        </>
      )}
      <td className="mono px-2 py-2 text-right text-sm font-bold text-gray-900">{formatBs(monto)}</td>
      <td />
    </tr>
  );
}

/** Fila que no es una línea de la ficha (mano de obra). */
function FilaFija({ concepto, detalle, monto }: { concepto: string; detalle: ReactNode; monto: number | null }) {
  return (
    <tr className="border-b border-gray-200/70 last:border-0">
      <td className="px-4 py-2 font-medium">{concepto}</td>
      <td colSpan={4} className="px-2 py-2">
        {detalle}
      </td>
      <td className="mono px-2 py-2 text-right font-semibold">{monto != null ? formatBs(monto) : '—'}</td>
      <td />
    </tr>
  );
}

interface ContextoFilas {
  porId: Map<string, InsumoDTO>;
  hiloFicha: HiloFicha;
  calculo: ReturnType<typeof costoFicha>;
  opcionesInsumo: (f: Fila) => InsumoDTO[];
  cambiarFila: (i: number, c: Partial<Fila>) => void;
  setFilas: Dispatch<SetStateAction<Fila[]>>;
  agregar: (seccion: Seccion, tipo: Tipo, concepto: string) => void;
}

/** Una sección de líneas editables (materia prima, insumos, avíos…). */
function SeccionLineas({
  sec,
  filas,
  seccionDeFila,
  subtotal,
  ctx,
  fijas,
}: {
  sec: (typeof SECCIONES)[number];
  filas: Fila[];
  seccionDeFila: Seccion[];
  subtotal: number;
  ctx: ContextoFilas;
  // filas que no son líneas de insumo (ej. el empaque en Servicios)
  fijas?: { filas: ReactNode; cantidad: number };
}) {
  const indices = filas.map((_, i) => i).filter((i) => seccionDeFila[i] === sec.id);
  return (
    <tbody className={`border-l-4 ${COLOR_CUENTA[sec.id].franja}`}>
      <EncabezadoSeccion
        titulo={sec.titulo}
        color={COLOR_CUENTA[sec.id]}
        cantidad={indices.length + (fijas?.cantidad ?? 0)}
        columnas={sec.columnas}
        subtotal={subtotal}
        acciones={sec.agregar.map((a) => (
          <button key={a.etiqueta} onClick={() => ctx.agregar(sec.id, a.tipo, a.concepto)} className="hover:underline">
            {a.etiqueta}
          </button>
        ))}
      />
      {fijas?.filas}
      {indices.map((i) => {
        const f = filas[i];
        const ins = ctx.porId.get(f.insumoId);
        const rinde = f.tipo === 'hilo' ? rindeDeFila(f, ins, ctx.hiloFicha) : null;
        return (
          <FilaEditor
            key={i}
            f={f}
            insumo={ins}
            rindePorMetros={
              rinde?.porMetros && rinde.rendimiento ? Number(rinde.rendimiento.num) / Number(rinde.rendimiento.den) : null
            }
            opciones={ctx.opcionesInsumo(f)}
            costo={ctx.calculo.lineas[i]}
            onCambiar={(c) => ctx.cambiarFila(i, c)}
            onQuitar={() => ctx.setFilas((fs) => fs.filter((_, k) => k !== i))}
          />
        );
      })}
      {indices.length === 0 && !fijas && (
        <tr className="print:hidden">
          <td colSpan={7} className="px-4 py-2 text-xs text-gray-400">
            {sec.vacia}
          </td>
        </tr>
      )}
    </tbody>
  );
}

/** Costos fijos del taller repartidos por prenda, por grupo (como "CTO IND"). */
function CostosIndirectos({ fijos, costoFijo }: { fijos: CostosFijosMesDTO | undefined; costoFijo: number }) {
  const grupos = subcuentasFijas(fijos);
  const total = grupos.reduce((n, g) => n + g.lineas.length, 0);
  return (
    <tbody className={`border-l-4 ${COLOR_CUENTA.indirectos.franja}`}>
      <BandaCostos
        titulo="Costos indirectos"
        detalle={`${cuentas(grupos.length)} · ${items(total)}`}
        monto={costoFijo}
        columnas={['Al mes', 'Por prenda']}
      />
      {grupos.map(({ grupo, titulo, lineas, mensual }) => {
        const c = COLOR_GRUPO_FIJO[grupo];
        return (
        <Fragment key={grupo}>
          {/* subtítulo de la subcuenta: franja de su color, cuántos ítems y su total del mes */}
          <tr className={`border-t border-gray-200 ${c.fondo}`}>
            <td colSpan={3} className={`border-l-4 ${c.franja} px-4 py-1.5`}>
              <span className={`text-[11px] font-semibold uppercase tracking-wide ${c.texto}`}>
                {titulo}
              </span>
              <span className="ml-2 rounded-full bg-white/80 px-2 py-0.5 text-[10px] text-gray-600">{items(lineas.length)}</span>
            </td>
            <td className={`mono px-2 py-1.5 text-right text-xs font-semibold ${c.texto}`}>
              {formatBs(mensual)}
            </td>
            <td colSpan={3} />
          </tr>
          {lineas.map((d) => (
            <tr key={d.nombre} className="text-gray-700">
              <td colSpan={3} className={`border-l-4 ${c.franja} py-0.5 pr-2 pl-7`}>
                {d.nombre}
              </td>
              <td className="mono px-2 py-0.5 text-right text-gray-500">{formatBs(d.mensual)}</td>
              <td className="mono px-2 py-0.5 text-right">{formatBs(d.porPrenda)}</td>
              <td />
              <td />
            </tr>
          ))}
        </Fragment>
        );
      })}
      <tr>
        <td colSpan={7} className="px-4 pt-1 pb-3 text-xs text-gray-500">
          {fijos
            ? `Bs ${formatBs(fijos.presupuestoMensual)} al mes ÷ ${numero(fijos.prendasReferencia)} prendas de referencia. `
            : ''}
          Gastos fijos del taller: se cargan en Costos → Costos fijos; el subtotal sale de la suma exacta.
        </td>
      </tr>
    </tbody>
  );
}

function FilaEditor({
  f,
  insumo,
  rindePorMetros,
  opciones,
  costo,
  onCambiar,
  onQuitar,
}: {
  f: Fila;
  insumo: InsumoDTO | undefined;
  rindePorMetros: number | null; // hilo: prendas por cono calculadas por metros
  opciones: InsumoDTO[];
  costo: number | null;
  onCambiar: (c: Partial<Fila>) => void;
  onQuitar: () => void;
}) {
  const conInsumo = f.tipo === 'tela_tizado' || f.tipo === 'hilo' || f.tipo === 'por_prenda';
  const consumo =
    f.tipo === 'tela_tizado' && PATRON_DECIMAL.test(f.largoM.trim()) && entero(f.prendasPorCapa) > 0
      ? Number(f.largoM.replace(',', '.')) / entero(f.prendasPorCapa)
      : null;
  const { precio, referencia } = precioDe(insumo);
  const compra = insumo?.ultimaCompra ?? null;
  // tela comprada en dólares: el precio del metro en $us, como en la hoja
  const usdPorUnidad = compra?.montoUsd != null ? compra.montoUsd / 100 / (compra.cantidad / 1000) : null;
  const envase = (() => {
    if (!insumo) return null;
    if (f.tipo === 'tela_tizado' || insumo.categoria === 'tela') {
      return insumo.anchoCm ? `${numero(insumo.anchoCm / 100)} m` : null;
    }
    if (f.tipo === 'hilo') {
      return insumo.yardasPorCono ? `cono ${numero(insumo.yardasPorCono)} yd` : `por ${insumo.unidad}`;
    }
    if (insumo.unidadesPorEnvase) {
      const p = insumo.precioEnvase != null ? ` · Bs ${formatBs(insumo.precioEnvase)}` : '';
      return `${numero(insumo.unidadesPorEnvase)} ${insumo.unidad}${p}`;
    }
    return `por ${insumo.unidad}`;
  })();
  return (
    <tr className="border-b border-gray-200/70 align-top last:border-0 hover:bg-slate-50">
      <td className="px-4 py-2">
        <input value={f.concepto} onChange={(e) => onCambiar({ concepto: e.target.value })} className={claseInput} />
      </td>
      <td className="px-2 py-2">
        {conInsumo ? (
          <>
            <select
              value={f.insumoId}
              onChange={(e) => {
                const ins = opciones.find((o) => o.id === e.target.value);
                onCambiar({ insumoId: e.target.value, ...(ins && f.tipo === 'por_prenda' ? { concepto: ins.nombre } : {}) });
              }}
              className={claseInput}
            >
              <option value="">Elegir…</option>
              {opciones.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nombre}
                </option>
              ))}
            </select>
            {insumo && detalleInsumo(insumo) && (
              <div className="mt-0.5 truncate text-[11px] text-gray-400 print:hidden" title={detalleInsumo(insumo)}>
                {detalleInsumo(insumo)}
              </div>
            )}
          </>
        ) : f.tipo === 'prorrateo' ? (
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            Bs
            <input value={f.montoBs} onChange={(e) => onCambiar({ montoBs: e.target.value })} inputMode="decimal" className={`${claseCorto} w-24`} />
            entre
            <input value={f.prendas} onChange={(e) => onCambiar({ prendas: e.target.value })} inputMode="numeric" className={`${claseCorto} w-20`} />
            prendas
          </div>
        ) : (
          <span className="text-xs text-gray-400 print:hidden">{ETIQUETA_TIPO_LINEA[f.tipo]}</span>
        )}
      </td>
      <td className="px-2 py-2 pt-3 text-xs text-gray-600">{envase}</td>
      <td className="px-2 py-2">
        {f.tipo === 'tela_tizado' && (
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <input value={f.largoM} onChange={(e) => onCambiar({ largoM: e.target.value })} placeholder="largo m" inputMode="decimal" className={`${claseCorto} w-20 print:hidden`} />
            <span className="mono hidden print:inline">{enPapel(f.largoM)}</span>
            ÷
            <input value={f.prendasPorCapa} onChange={(e) => onCambiar({ prendasPorCapa: e.target.value })} placeholder="prendas" inputMode="numeric" className={`${claseCorto} w-16`} />
            {consumo != null && <span className="mono whitespace-nowrap">= {numero(consumo)} m</span>}
          </div>
        )}
        {f.tipo === 'hilo' && rindePorMetros != null && (
          <div className="pt-1 text-xs text-gray-500" title="Yardas del cono ÷ metros por prenda (con la merma) de esta ficha">
            rinde <span className="mono font-semibold text-gray-700">{Math.round(rindePorMetros)}</span> prendas/cono
            <span className="text-gray-400 print:hidden"> · por metros</span>
          </div>
        )}
        {f.tipo === 'hilo' && rindePorMetros == null && (
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            rinde
            <input
              value={f.rendimiento}
              onChange={(e) => onCambiar({ rendimiento: e.target.value })}
              placeholder={insumo?.rendimiento?.toString() ?? '—'}
              inputMode="numeric"
              className={`${claseCorto} w-20`}
            />
            prendas/cono
          </div>
        )}
        {f.tipo === 'por_prenda' && (
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <input value={f.cantidad} onChange={(e) => onCambiar({ cantidad: e.target.value })} inputMode="decimal" className={`${claseCorto} w-20 print:hidden`} />
            <span className="mono hidden print:inline">{enPapel(f.cantidad)}</span>
            {insumo?.unidad ?? 'u.'} por prenda
          </div>
        )}
      </td>
      <td className="px-2 py-2 text-right text-xs">
        {f.tipo === 'precio_prenda' ? (
          <input
            value={f.precioBs}
            onChange={(e) => onCambiar({ precioBs: e.target.value })}
            inputMode="decimal"
            placeholder="0.00"
            className={`${claseCorto} w-24`}
          />
        ) : conInsumo && insumo ? (
          precio ? (
            <div className="pt-1">
              <div className="mono text-gray-700">
                {bsUnitario(Number(precio.num) / Number(precio.den) / 100)}/{insumo.unidad}
              </div>
              {usdPorUnidad != null && (
                <div className="mono text-[11px] text-gray-400">
                  $us {numero(usdPorUnidad)}
                  {compra?.tasaCambio ? ` × ${tipoCambio(compra.tasaCambio)}` : ''}
                </div>
              )}
              {referencia && (
                <div className="text-[11px] text-amber-700 print:hidden" title="Sin compras: precio del envase ÷ unidades">
                  ref. del envase
                </div>
              )}
            </div>
          ) : (
            <span className="text-amber-700">sin compras</span>
          )
        ) : null}
      </td>
      <td className="mono px-2 py-2 pt-3 text-right font-semibold">
        {costo != null ? formatBs(costo) : <span className="text-xs font-normal text-amber-700">sin precio</span>}
      </td>
      <td className="px-2 py-2 pt-3 text-center print:hidden">
        <button onClick={onQuitar} title="Quitar línea" className="text-gray-400 hover:text-error">
          ✕
        </button>
      </td>
    </tr>
  );
}


/** Requerimiento de insumos: qué cierre lleva cada talla de este modelo
 *  (docs/PLAN_REQUERIMIENTO.md). Sin filas, se usa la regla por defecto. */
function CierresPorTalla({
  cierres,
  setCierres,
  medidas,
}: {
  cierres: CierrePorTalla[];
  setCierres: (c: CierrePorTalla[]) => void;
  medidas: number[];
}) {
  const opciones = medidas.length ? medidas : [12, 15, 18];
  const cambiar = (i: number, c: Partial<CierrePorTalla>) =>
    setCierres(cierres.map((x, k) => (k === i ? { ...x, ...c } : x)));
  const siguiente = () => {
    const ultima = cierres.length ? Math.max(...cierres.map((c) => c.talla)) + 2 : 40;
    setCierres([...cierres, { talla: ultima, medidaCm: medidaCierrePorDefecto(ultima) }]);
  };
  const porDefecto = () =>
    setCierres([40, 42, 44, 46, 48, 50, 52, 54].map((talla) => ({ talla, medidaCm: medidaCierrePorDefecto(talla) })));

  return (
    <div
      className={`mt-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm print:mt-2 print:p-2 print:shadow-none ${cierres.length === 0 ? 'print:hidden' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">Cierre por talla</div>
          <div className="text-xs text-gray-500 print:hidden">
            Para el requerimiento de insumos de los cortes de este modelo.
            {cierres.length === 0 && ' Sin filas usa la regla general: hasta la 44 → 12 cm, 46–48 → 15 cm, desde la 50 → 18 cm.'}
          </div>
        </div>
        <div className="flex gap-3 text-[13px] font-medium text-acento">
          {cierres.length === 0 && (
            <button onClick={porDefecto} className="hover:underline">
              Cargar 40 a 54 con la regla general
            </button>
          )}
          <button onClick={siguiente} className="hover:underline">
            + Talla
          </button>
        </div>
      </div>
      {cierres.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {cierres.map((c, i) => (
            <span key={i} className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2 py-1 text-sm">
              <input
                value={Number.isNaN(c.talla) ? '' : c.talla}
                onChange={(e) => cambiar(i, { talla: parseInt(e.target.value, 10) })}
                inputMode="numeric"
                className="mono w-12 rounded border border-gray-300 px-1 py-0.5 text-center outline-none focus:border-acento"
              />
              <span className="text-gray-400">→</span>
              <select
                value={c.medidaCm}
                onChange={(e) => cambiar(i, { medidaCm: Number(e.target.value) })}
                className="rounded border border-gray-300 px-1 py-0.5 outline-none focus:border-acento"
              >
                {[...new Set([...opciones, c.medidaCm])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m} cm
                  </option>
                ))}
              </select>
              <button
                onClick={() => setCierres(cierres.filter((_, k) => k !== i))}
                title="Quitar talla"
                className="text-gray-400 hover:text-error"
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Calculadora: metros reales de hilo por prenda medidos en un corte (conos
 *  gastados entre dos conteos). Lo medido ya trae la merma: al usarlo, la merma
 *  queda en 0 %. */
function MedirHilo({
  insumos,
  onUsar,
}: {
  insumos: InsumoDTO[];
  onUsar: (metros: Partial<Record<TituloHilo, string>>) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [prendas, setPrendas] = useState('');
  const [conos, setConos] = useState<Record<TituloHilo, string>>({ '20/3': '', '20/2': '', '40/2': '', Over: '' });
  // yardas del cono de cada título: las del primer hilo de ese título que las tenga
  const yardas = (t: TituloHilo) =>
    insumos.find((i) => i.categoria === 'hilo' && i.titulo?.toLowerCase() === t.toLowerCase() && i.yardasPorCono)
      ?.yardasPorCono ?? null;
  const n = Number(prendas);
  const metros = Object.fromEntries(
    TITULOS_HILO.map((t) => {
      const c = Number(conos[t].replace(',', '.'));
      const y = yardas(t);
      return [t, n > 0 && c > 0 && y ? (c * y * 0.9144) / n : null];
    }),
  ) as Record<TituloHilo, number | null>;
  const hayResultado = TITULOS_HILO.some((t) => metros[t] != null);

  if (!abierto) {
    return (
      <button onClick={() => setAbierto(true)} className="mt-2 text-[13px] font-medium text-acento hover:underline">
        Medir con un corte real…
      </button>
    );
  }
  return (
    <div className="mt-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-3">
      <div className="text-xs text-gray-600">
        Contá los conos antes y después de un corte (Costos → Insumos → Contar) y anotá cuántos se gastaron
        de cada hilo. Puede ser con decimales (ej. 2.5 conos).
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <label className="text-xs">
          <span className="mb-1 block font-medium text-gray-600">Prendas del corte</span>
          <input
            value={prendas}
            onChange={(e) => setPrendas(e.target.value.replace(/\D/g, ''))}
            inputMode="numeric"
            className="mono w-24 rounded-md border border-gray-300 px-2 py-1 text-right text-sm outline-none focus:border-acento"
          />
        </label>
        {TITULOS_HILO.map((t) => (
          <label key={t} className="text-xs">
            <span className="mb-1 block font-medium text-gray-600">
              Conos {t}
              {yardas(t) == null && <span className="text-amber-700"> (sin yardas)</span>}
            </span>
            <input
              value={conos[t]}
              onChange={(e) => setConos({ ...conos, [t]: e.target.value })}
              inputMode="decimal"
              className="mono w-20 rounded-md border border-gray-300 px-2 py-1 text-right text-sm outline-none focus:border-acento"
            />
            {metros[t] != null && (
              <span className="mono mt-1 block text-gray-700">= {numero(metros[t]!)} m/prenda</span>
            )}
          </label>
        ))}
      </div>
      <div className="mt-3 flex gap-3">
        <button
          onClick={() => {
            onUsar(
              Object.fromEntries(
                TITULOS_HILO.filter((t) => metros[t] != null).map((t) => [t, metros[t]!.toFixed(2)]),
              ),
            );
            setAbierto(false);
          }}
          disabled={!hayResultado}
          className="rounded-lg bg-acento px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#265dc2] disabled:opacity-50"
        >
          Usar estos metros (merma 0 %: lo medido ya la incluye)
        </button>
        <button onClick={() => setAbierto(false)} className="text-xs text-gray-500 hover:underline">
          Cancelar
        </button>
      </div>
    </div>
  );
}
