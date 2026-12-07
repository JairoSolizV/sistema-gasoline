// Caja (docs/PLAN_CAJA.md): efectivo, banco y dólares (docs/PLAN_DOLARES.md).
// Lo que ya se registra (cobros, compras al contado, pagos a proveedores,
// comida, cuota del banco, anticipos, lo pagado al cerrar el mes) entra solo;
// lo demás se anota a mano. El arqueo deja la diferencia con lo contado como
// ajuste. Cada caja lleva su saldo en su moneda. NO toca ningún pago.
import type { Caja } from '@prisma/client';
import {
  CAJAS,
  dateADia,
  diaADate,
  ETIQUETA_CAJA,
  ETIQUETA_CUENTA,
  MONEDA_CAJA,
  SERVICIOS_EXTERNOS,
  bsAUsd,
  usdABs,
  type ArqueoInput,
  type CajaMesDTO,
  type CategoriaCajaDTO,
  type CategoriaCajaInput,
  type Cuenta,
  type EditarCategoriaCajaInput,
  type InicioCajaInput,
  type MovimientoCajaDTO,
  type MovimientoCajaInput,
  type OrigenCaja,
  type ResumenCajaDTO,
  type CuadernoGastosDiaDTO,
  type HojaGastosSemanaDTO,
  type LineaGastoDTO,
  type SeccionGastos,
  type SeccionGastosDTO,
} from '@taller/shared';
import { diaEnBolivia } from '../../lib/hoy.js';
import { AppError } from '../../middleware/errors.js';
import { configuracionRepository } from '../configuracion/repository.js';
import { cajaRepository } from './repository.js';

/** Día siguiente ('aaaa-mm-dd'). */
const sumarDias = (dia: string, n: number) => {
  const d = diaADate(dia);
  d.setUTCDate(d.getUTCDate() + n);
  return dateADia(d);
};
const primerDia = (anio: number, mes: number) => dateADia(new Date(Date.UTC(anio, mes - 1, 1)));
const signo = (m: MovimientoCajaDTO) => (m.tipo === 'ingreso' ? m.monto : -m.monto);
const externas = new Set<Cuenta>(SERVICIOS_EXTERNOS);

// categoría de las compras de un gasto fijo "por compras", según su grupo
const CLAVE_GRUPO: Record<string, string> = {
  personal: 'comida',
  operativos: 'transporte',
  servicios: 'servicios_basicos',
  maquinas: 'maquinas',
  impuestos: 'impuestos',
  otros: 'otros_egreso',
};

const aCategoriaDTO = (c: Awaited<ReturnType<typeof cajaRepository.categorias>>[number]): CategoriaCajaDTO => ({
  id: c.id,
  nombre: c.nombre,
  tipo: c.tipo,
  clave: c.clave,
  activo: c.activo,
  familia: c.familia,
});

/** Todos los movimientos de las cajas con fecha en [desde, hasta). */
export async function movimientos(desde: string, hasta: string): Promise<MovimientoCajaDTO[]> {
  const rango = { gte: diaADate(desde), lt: diaADate(hasta) };
  // instantes (anticipos, cierre de mes): un día de margen y se filtra por día de Bolivia
  const amplio = { gte: diaADate(sumarDias(desde, -1)), lt: diaADate(sumarDias(hasta, 1)) };
  const enRango = (dia: string) => dia >= desde && dia < hasta;
  const [config, categorias, cobros, pagos, compras, comprasGasto, cuotas, anticipos, cierres, manuales, arqueos] =
    await Promise.all([
      configuracionRepository.obtener(),
      cajaRepository.categorias(),
      cajaRepository.cobros(rango),
      cajaRepository.pagosProveedor(rango),
      cajaRepository.comprasContado(rango),
      cajaRepository.comprasGasto(rango),
      cajaRepository.pagosPrestamo(rango),
      cajaRepository.anticipos(amplio),
      cajaRepository.pagosCierre(amplio),
      cajaRepository.manuales(rango),
      cajaRepository.arqueos(rango),
    ]);
  const cat = (clave: string) => {
    const c = categorias.find((x) => x.clave === clave);
    return c ? { id: c.id, nombre: c.nombre } : null;
  };
  const deCuenta = (cuenta: Cuenta) => cat(externas.has(cuenta) ? 'servicios_externos' : 'operarios');
  // lo de la caja de dólares se suma por categoría en Bs: con su propio
  // equivalente si lo tiene, si no al último tipo de cambio
  const enBs = (caja: Caja, monto: number) => (caja === 'dolares' ? usdABs(monto, config.tasaCambioUsd) : monto);
  const auto = (
    origen: OrigenCaja,
    r: { id: string; caja: Caja },
    fecha: string,
    tipo: 'ingreso' | 'egreso',
    clave: string | null,
    descripcion: string,
    monto: number,
    extra: { categoria?: { id: string; nombre: string } | null; montoBs?: number } = {},
  ): MovimientoCajaDTO => ({
    id: `${origen}:${r.id}`,
    origen,
    origenId: r.id,
    caja: r.caja,
    fecha,
    tipo,
    categoria: extra.categoria !== undefined ? extra.categoria : clave ? cat(clave) : null,
    descripcion,
    monto,
    montoBs: extra.montoBs ?? enBs(r.caja, monto),
  });

  const lista: MovimientoCajaDTO[] = [
    // un cobro guarda su equivalente en las dos monedas: entra en la de su caja
    ...cobros.map((c) =>
      auto('cobro', c, dateADia(c.fecha), 'ingreso', 'cobros', `Cobro a ${c.cliente.nombre}${c.nota ? ` · ${c.nota}` : ''}`, c.caja === 'dolares' ? c.usd : c.bs, { montoBs: c.bs }),
    ),
    ...pagos.map((p) => auto('pago_proveedor', p, dateADia(p.fecha), 'egreso', 'insumos', `Pago a ${p.proveedor}${p.nota ? ` · ${p.nota}` : ''}`, p.monto)),
    ...compras.map((c) =>
      auto(
        'compra',
        c,
        dateADia(c.fecha),
        'egreso',
        'insumos',
        `${c.insumo.nombre} · ${c.tienda}${c.codigoCorte ? ` · COD ${c.codigoCorte}` : ''}`,
        c.caja === 'dolares' ? (c.montoUsd ?? 0) : c.precioTotal,
        { montoBs: c.precioTotal },
      ),
    ),
    ...comprasGasto.map((c) =>
      auto('compra_gasto', c, dateADia(c.fecha), 'egreso', CLAVE_GRUPO[c.gasto.grupo] ?? 'otros_egreso', `${c.gasto.nombre}${c.nota ? ` · ${c.nota}` : ''}`, c.monto),
    ),
    ...cuotas.map((p) => auto('pago_prestamo', p, dateADia(p.fecha), 'egreso', 'banco', `Cuota ${p.prestamo.banco} ${p.mes}/${p.anio}`, p.monto)),
    ...anticipos
      .filter((a) => enRango(diaEnBolivia(a.fecha)))
      .map((a) =>
        auto('anticipo', a, diaEnBolivia(a.fecha), 'egreso', null, `Anticipo a ${a.operario.nombre} (${ETIQUETA_CUENTA[a.cuenta].toLowerCase()})`, a.monto, { categoria: deCuenta(a.cuenta) }),
      ),
  ];

  // lo pagado al cerrar cada mes, del efectivo: un renglón por mes y por categoría
  const porCierre = new Map<string, MovimientoCajaDTO>();
  for (const l of cierres) {
    const dia = diaEnBolivia(l.periodo.fechaCierre!);
    if (!enRango(dia)) continue;
    const externo = externas.has(l.cuenta);
    const k = `${l.periodo.id}:${externo ? 'ext' : 'int'}`;
    const m = porCierre.get(k) ?? {
      id: `liquidacion:${k}`,
      origen: 'liquidacion' as const,
      origenId: l.periodo.id,
      caja: 'efectivo' as const,
      fecha: dia,
      tipo: 'egreso' as const,
      categoria: deCuenta(l.cuenta),
      descripcion: `Pago del cierre de ${l.periodo.mes}/${l.periodo.anio} · ${externo ? 'servicios externos' : 'operarios'}`,
      monto: 0,
      montoBs: 0,
    };
    m.monto += l.pagado;
    m.montoBs += l.pagado;
    porCierre.set(k, m);
  }
  lista.push(...porCierre.values());

  for (const m of manuales) {
    const fecha = dateADia(m.fecha);
    if (m.tipo === 'transferencia') {
      // cambio de dólares: sale en una moneda y entra en la otra (montoDestino)
      const entra = m.montoDestino ?? m.monto;
      const montoBs = m.caja === 'dolares' ? entra : m.monto;
      const base = { origen: 'transferencia' as const, origenId: m.id, fecha, categoria: null, montoBs };
      lista.push(
        { ...base, id: `transferencia:${m.id}:sale`, caja: m.caja, tipo: 'egreso', monto: m.monto, descripcion: `${m.descripcion} (a ${ETIQUETA_CAJA[m.cajaDestino!].toLowerCase()})` },
        { ...base, id: `transferencia:${m.id}:entra`, caja: m.cajaDestino!, tipo: 'ingreso', monto: entra, descripcion: `${m.descripcion} (de ${ETIQUETA_CAJA[m.caja].toLowerCase()})` },
      );
    } else {
      lista.push({
        id: `manual:${m.id}`,
        origen: 'manual',
        origenId: m.id,
        caja: m.caja,
        fecha,
        tipo: m.tipo,
        categoria: m.categoria,
        descripcion: m.descripcion,
        monto: m.monto,
        montoBs: enBs(m.caja, m.monto),
      });
    }
  }
  for (const a of arqueos) {
    if (a.diferencia === 0) continue;
    lista.push({
      id: `arqueo:${a.id}`,
      origen: 'arqueo',
      origenId: a.id,
      caja: a.caja,
      fecha: dateADia(a.fecha),
      tipo: a.diferencia > 0 ? 'ingreso' : 'egreso',
      categoria: null,
      descripcion: `Arqueo: ${a.diferencia > 0 ? 'sobrante' : 'faltante'}${a.nota ? ` · ${a.nota}` : ''}`,
      monto: Math.abs(a.diferencia),
      montoBs: enBs(a.caja, Math.abs(a.diferencia)),
    });
  }
  return lista.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id));
}

// ── Hoja semanal de gastos (docs/PLAN_CUADERNO_DIARIO.md §3) ──────────────────

const SECCIONES_GASTOS: { seccion: SeccionGastos; titulo: string; claves: string[] }[] = [
  { seccion: 'compras', titulo: 'Compras de tela e insumos', claves: ['insumos'] },
  {
    seccion: 'taller',
    titulo: 'Gastos y costos del taller',
    claves: ['transporte', 'impuestos', 'banco', 'servicios_externos', 'otros_egreso'],
  },
  { seccion: 'servicios_basicos', titulo: 'Servicios básicos', claves: ['servicios_basicos'] },
  { seccion: 'maquinas', titulo: 'Mantenimiento de máquinas', claves: ['maquinas'] },
  { seccion: 'alimentacion', titulo: 'Alimentación del taller', claves: ['comida'] },
  { seccion: 'operarios', titulo: 'Adelantos y pagos a operarios', claves: ['operarios'] },
  { seccion: 'familia', titulo: 'Familia (gastos de la casa)', claves: [] },
];

/** Lunes de la semana del día (el domingo es de la semana que empezó el lunes anterior). */
function lunesDe(dia: string): string {
  const d = diaADate(dia);
  return sumarDias(dia, -((d.getUTCDay() + 6) % 7));
}

/** Sección de la hoja de una categoría: la familia primero; si no, por su clave
 *  (las categorías propias del dueño van a «Gastos del taller»). */
function seccionDeCategoria(c: { clave: string | null; familia: boolean } | undefined): SeccionGastos {
  if (c?.familia) return 'familia';
  return SECCIONES_GASTOS.find((s) => c?.clave && s.claves.includes(c.clave))?.seccion ?? 'taller';
}

/** Gastos de [desde, hasta) por sección: egresos de la caja (sin transferencias
 *  ni arqueos) y, en Compras, las compras a crédito (anotadas, sin sumar). */
async function gastosEntre(desde: string, hasta: string) {
  const [movs, categorias, credito] = await Promise.all([
    movimientos(desde, hasta),
    cajaRepository.categorias(),
    cajaRepository.comprasCredito({ gte: diaADate(desde), lt: diaADate(hasta) }),
  ]);
  const categoria = new Map(categorias.map((c) => [c.id, c]));
  const seccionDe = (m: MovimientoCajaDTO) => seccionDeCategoria(m.categoria ? categoria.get(m.categoria.id) : undefined);
  const egresos = movs.filter((m) => m.tipo === 'egreso' && m.origen !== 'transferencia' && m.origen !== 'arqueo');
  const secciones: SeccionGastosDTO[] = SECCIONES_GASTOS.map(({ seccion, titulo }) => {
    const lineas: LineaGastoDTO[] = egresos
      .filter((m) => seccionDe(m) === seccion)
      .map((m) => ({
        fecha: m.fecha,
        descripcion: m.descripcion,
        categoria: m.categoria?.nombre ?? null,
        caja: m.caja,
        origen: m.origen,
        origenId: m.origenId,
        montoBs: m.montoBs,
      }));
    const total = lineas.reduce((s, l) => s + l.montoBs, 0);
    if (seccion === 'compras') {
      for (const c of credito) {
        lineas.push({
          fecha: dateADia(c.fecha),
          descripcion: `${c.insumo.nombre} · ${c.tienda}${c.codigoCorte ? ` · COD ${c.codigoCorte}` : ''} (a crédito)`,
          categoria: null,
          caja: null,
          origen: 'compra',
          origenId: c.id,
          montoBs: c.precioTotal,
        });
      }
    }
    lineas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.descripcion.localeCompare(b.descripcion, 'es'));
    return {
      seccion,
      titulo,
      familia: seccion === 'familia',
      lineas,
      total,
      credito: lineas.filter((l) => l.caja == null).reduce((s, l) => s + l.montoBs, 0),
    };
  });
  return {
    secciones,
    categorias,
    totalTaller: secciones.filter((s) => !s.familia).reduce((a, s) => a + s.total, 0),
    totalFamilia: secciones.filter((s) => s.familia).reduce((a, s) => a + s.total, 0),
    ingresos: movs
      .filter((m) => m.tipo === 'ingreso' && m.origen !== 'transferencia' && m.origen !== 'arqueo')
      .reduce((a, m) => a + m.montoBs, 0),
  };
}

async function hojaSemanal(fecha: string): Promise<HojaGastosSemanaDTO> {
  const lunes = lunesDe(fecha);
  const { secciones, totalTaller, totalFamilia, ingresos } = await gastosEntre(lunes, sumarDias(lunes, 7));
  const domingo = sumarDias(lunes, 6);
  const conDomingo = secciones.some((s) => s.lineas.some((l) => l.fecha === domingo));
  return { lunes, hasta: conDomingo ? domingo : sumarDias(lunes, 5), secciones, totalTaller, totalFamilia, ingresos };
}

/** Cuaderno diario de gastos: lo de un día y las categorías para anotar a mano
 *  (sin las de compras de insumos ni operarios: esas se anotan en su pantalla). */
async function cuadernoDia(fecha: string): Promise<CuadernoGastosDiaDTO> {
  const { secciones, categorias, totalTaller, totalFamilia } = await gastosEntre(fecha, sumarDias(fecha, 1));
  return {
    fecha,
    secciones,
    totalTaller,
    totalFamilia,
    // la primera de cada sección es la que viene elegida: los retiros, al final
    categorias: categorias
      .filter((c) => c.tipo === 'egreso' && c.activo)
      .sort((a, b) => Number(a.clave === 'retiros') - Number(b.clave === 'retiros'))
      .map((c) => ({ id: c.id, nombre: c.nombre, seccion: seccionDeCategoria(c) }))
      .filter((c) => c.seccion !== 'compras' && c.seccion !== 'operarios'),
  };
}

async function inicioDe(caja: Caja) {
  return (await cajaRepository.inicios()).find((i) => i.caja === caja) ?? null;
}

/** Saldo de una caja al final del día indicado (incluye arqueos anteriores). */
async function saldoAl(caja: Caja, dia: string): Promise<number> {
  const inicio = await inicioDe(caja);
  if (!inicio) throw new AppError('CAJA_SIN_INICIO', `Configurá primero el inicio de la caja ${ETIQUETA_CAJA[caja].toLowerCase()}`, 409);
  const desde = dateADia(inicio.desde);
  if (dia < desde) throw new AppError('VALIDACION', `La caja empieza el ${desde.split('-').reverse().join('/')}`, 400);
  const movs = await movimientos(desde, sumarDias(dia, 1));
  return inicio.saldoInicial + movs.filter((m) => m.caja === caja).reduce((a, m) => a + signo(m), 0);
}

export const cajaService = {
  semana: hojaSemanal,
  dia: cuadernoDia,

  async mes(anio: number, mes: number): Promise<CajaMesDTO> {
    const inicioMes = primerDia(anio, mes);
    const finMes = mes === 12 ? primerDia(anio + 1, 1) : primerDia(anio, mes + 1);
    const [inicios, categorias] = await Promise.all([cajaRepository.inicios(), cajaRepository.categorias()]);
    const desdeMin = inicios.map((i) => dateADia(i.desde)).sort()[0] ?? inicioMes;
    const todos = await movimientos(desdeMin < inicioMes ? desdeMin : inicioMes, finMes);

    const cajas: ResumenCajaDTO[] = [];
    const delMes: MovimientoCajaDTO[] = [];
    for (const caja of CAJAS) {
      const inicio = inicios.find((i) => i.caja === caja);
      if (!inicio) {
        cajas.push({ caja, configurada: false, desde: null, saldoInicial: 0, saldoInicioMes: 0, ingresos: 0, egresos: 0, ajustes: 0, saldoFinal: 0, ultimoArqueo: null });
        continue;
      }
      const desde = dateADia(inicio.desde);
      const propios = todos.filter((m) => m.caja === caja && m.fecha >= desde);
      const desdeMes = desde > inicioMes ? desde : inicioMes;
      const antes = propios.filter((m) => m.fecha < desdeMes);
      const enMes = propios.filter((m) => m.fecha >= desdeMes && m.fecha < finMes);
      delMes.push(...enMes);
      const saldoInicioMes = desde >= finMes ? 0 : inicio.saldoInicial + antes.reduce((a, m) => a + signo(m), 0);
      const normales = enMes.filter((m) => m.origen !== 'arqueo');
      const ingresos = normales.filter((m) => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0);
      const egresos = normales.filter((m) => m.tipo === 'egreso').reduce((a, m) => a + m.monto, 0);
      const ajustes = enMes.filter((m) => m.origen === 'arqueo').reduce((a, m) => a + signo(m), 0);
      const arqueo = await cajaRepository.ultimoArqueo(caja, diaADate(finMes));
      cajas.push({
        caja,
        configurada: true,
        desde,
        saldoInicial: inicio.saldoInicial,
        saldoInicioMes,
        ingresos,
        egresos,
        ajustes,
        saldoFinal: saldoInicioMes + ingresos - egresos + ajustes,
        ultimoArqueo: arqueo && { fecha: dateADia(arqueo.fecha), contado: arqueo.contado, diferencia: arqueo.diferencia },
      });
    }

    // por categoría, en Bs: sin transferencias ni arqueos (no son gastos ni ingresos)
    const porCategoria = new Map<string, CajaMesDTO['porCategoria'][number]>();
    for (const m of delMes) {
      if (!m.categoria) continue;
      const k = `${m.tipo}:${m.categoria.id}`;
      const x = porCategoria.get(k) ?? { categoria: m.categoria, tipo: m.tipo, monto: 0 };
      x.monto += m.montoBs;
      porCategoria.set(k, x);
    }
    return {
      anio,
      mes,
      cajas,
      porCategoria: [...porCategoria.values()].sort((a, b) => b.monto - a.monto),
      movimientos: delMes.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id)),
      categorias: categorias.map(aCategoriaDTO),
    };
  },

  async guardarInicio(caja: Caja, input: InicioCajaInput): Promise<void> {
    await cajaRepository.guardarInicio(caja, diaADate(input.desde), input.saldoInicial);
  },

  async crearMovimiento(input: MovimientoCajaInput): Promise<void> {
    const inicio = await inicioDe(input.caja);
    if (!inicio) throw new AppError('CAJA_SIN_INICIO', 'Configurá primero el inicio de la caja', 409);
    if (input.fecha < dateADia(inicio.desde)) {
      throw new AppError('VALIDACION', 'La fecha es anterior al inicio de la caja', 400);
    }
    if (input.tipo !== 'transferencia') {
      const c = await cajaRepository.obtenerCategoria(input.categoriaId!);
      if (!c || !c.activo) throw new AppError('NO_ENCONTRADO', 'Categoría no encontrada', 404);
      if (c.tipo !== input.tipo) {
        throw new AppError('VALIDACION', `"${c.nombre}" es una categoría de ${c.tipo === 'ingreso' ? 'ingresos' : 'gastos'}`, 400);
      }
    }
    // cambiar dólares: lo que entra en la otra moneda, a la tasa del día (un redondeo)
    const destino = input.tipo === 'transferencia' ? input.cajaDestino! : null;
    const cambio = destino != null && MONEDA_CAJA[destino] !== MONEDA_CAJA[input.caja] ? input.tasaCambio! : null;
    if (destino && !(await inicioDe(destino))) {
      throw new AppError('CAJA_SIN_INICIO', `Configurá primero el inicio de la caja ${ETIQUETA_CAJA[destino].toLowerCase()}`, 409);
    }
    await cajaRepository.crearMovimiento({
      tipo: input.tipo,
      caja: input.caja,
      cajaDestino: destino,
      fecha: diaADate(input.fecha),
      monto: input.monto,
      montoDestino:
        cambio == null ? null : input.caja === 'dolares' ? usdABs(input.monto, cambio) : bsAUsd(input.monto, cambio),
      tasaCambio: cambio,
      categoriaId: input.tipo === 'transferencia' ? null : input.categoriaId!,
      descripcion: input.descripcion,
    });
    if (cambio != null) await configuracionRepository.recordarTasa(cambio);
  },

  async eliminarMovimiento(id: string): Promise<void> {
    if (!(await cajaRepository.obtenerMovimiento(id))) throw new AppError('NO_ENCONTRADO', 'Movimiento no encontrado', 404);
    await cajaRepository.eliminarMovimiento(id);
  },

  /** Lo que está solo en $us va en la caja de dólares; lo que está solo en Bs,
   *  en efectivo o banco. Cobros y compras en $us pueden ir en cualquiera. */
  async cambiarCaja(origen: OrigenCaja, id: string, caja: Caja): Promise<void> {
    const moneda = await cajaRepository.monedaDe(origen, id);
    if (moneda == null) throw new AppError('NO_ENCONTRADO', 'Registro no encontrado', 404);
    if (moneda !== 'ambas' && moneda !== MONEDA_CAJA[caja]) {
      throw new AppError(
        'VALIDACION',
        moneda === 'USD' ? 'Es un pago en dólares: va en la caja de dólares' : 'Es en bolivianos: va en efectivo o banco',
        400,
      );
    }
    if (!(await cajaRepository.cambiarCaja(origen, id, caja))) {
      throw new AppError('NO_ENCONTRADO', 'Registro no encontrado', 404);
    }
  },

  /** Guarda lo contado, lo que decía el sistema y la diferencia. */
  async crearArqueo(input: ArqueoInput): Promise<{ sistema: number; diferencia: number }> {
    const sistema = await saldoAl(input.caja, input.fecha);
    const diferencia = input.contado - sistema;
    await cajaRepository.crearArqueo({
      caja: input.caja,
      fecha: diaADate(input.fecha),
      contado: input.contado,
      sistema,
      diferencia,
      nota: input.nota ?? null,
    });
    return { sistema, diferencia };
  },

  async eliminarArqueo(id: string): Promise<void> {
    if (!(await cajaRepository.obtenerArqueo(id))) throw new AppError('NO_ENCONTRADO', 'Arqueo no encontrado', 404);
    await cajaRepository.eliminarArqueo(id);
  },

  async crearCategoria(input: CategoriaCajaInput): Promise<CategoriaCajaDTO> {
    if (await cajaRepository.categoriaPorNombre(input.nombre)) {
      throw new AppError('NOMBRE_REPETIDO', `Ya hay una categoría "${input.nombre}"`, 409);
    }
    return aCategoriaDTO(await cajaRepository.crearCategoria({ nombre: input.nombre, tipo: input.tipo, familia: input.familia, orden: 50 }));
  },

  /** Las que usa el sistema (con clave) se renombran pero no se desactivan. */
  async editarCategoria(id: string, input: EditarCategoriaCajaInput): Promise<CategoriaCajaDTO> {
    const c = await cajaRepository.obtenerCategoria(id);
    if (!c) throw new AppError('NO_ENCONTRADO', 'Categoría no encontrada', 404);
    if (input.activo === false && c.clave) {
      throw new AppError('EN_USO', `"${c.nombre}" la usa el sistema para lo que entra solo: se puede renombrar, no desactivar`, 409);
    }
    if (input.nombre) {
      const otra = await cajaRepository.categoriaPorNombre(input.nombre);
      if (otra && otra.id !== id) throw new AppError('NOMBRE_REPETIDO', `Ya hay una categoría "${input.nombre}"`, 409);
    }
    return aCategoriaDTO(await cajaRepository.actualizarCategoria(id, input));
  },
};
