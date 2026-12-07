// Corazón de la Rebanada 4. Reglas que este service hace cumplir:
//  - snapshot inmutable al abrir (CA-1.4), PLUS pagado (CA-2.2)
//  - suma exacta / máx. 3 / operario activo y con rol costurero en cada mutación (CA-3.x)
//  - diferencial de maestro copiado del config a la asignación (CA-4.x)
//  - cierre solo con todo asignada (CA-8.3); cerrado = inmutable
import type {
  AsignarGrupoInput,
  CerrarCorteInput,
  CorteDetalleDTO,
  CorteOperacionDTO,
  CorteResumenDTO,
  CrearEnvioInput,
  EditarEnvioInput,
  EstimadoDuracionDTO,
  CrearCorteInput,
  EditarCodigoInput,
  EditarOperacionInput,
  EditarRollosInput,
  EditarServicioInput,
  EditarTendidoInput,
  OperacionInput,
  ProcesoCorte,
  ReemplazarAsignacionesInput,
  RegistrarProcesoInput,
  ReordenarOperacionesInput,
  TotalPorOperarioDTO,
} from '@taller/shared';
import {
  dateADia,
  diaADate,
  ETIQUETA_PROCESO,
  tallasEspecialesPorDefecto,
  textoCodigoCorte,
} from '@taller/shared';
import { Prisma } from '@prisma/client';
import { cantidadTotal, sumaCt, tarifaEfectiva, totalAsignacion } from '../../domain/calculo.js';
import {
  esReordenValido,
  puedeCerrarCorte,
  MAX_OPERARIOS_POR_OPERACION,
  validarMaximoOperarios,
  validarSumaExacta,
  validarTallasAsignadas,
} from '../../domain/validaciones.js';
import { AppError } from '../../middleware/errors.js';
import { hoyEnBolivia } from '../../lib/hoy.js';
import { exigirFechaSinLiquidar, predicadoLiquidado } from '../liquidacion/guards.js';
import { exigirOperariosHabilitados } from '../operarios/habilitados.js';
import { tiemposDeOperaciones } from '../catalogo/tiempos.js';
import { estimarDuracion } from '../../domain/estimado.js';
import { curvaTallas, ROLES_COSTURA } from '@taller/shared';
import {
  cortesRepository,
  type CorteConDetalle,
  type DatosOperacionCorte,
} from './repository.js';
import { aServicioDTO, faltantesServicio, prepararTrabajos, tarifasDeConfig } from './servicio.js';
import {
  aEnviosDTO,
  costoExternos,
  exigirCantidadDisponible,
  exigirProveedor,
  precioDelEnvio,
} from './envios.js';
import {
  aCambiosDTO,
  camposCambiados,
  cambioAgregarOQuitar,
  cambioEditar,
  cambiosReorden,
  etiquetaOperacion,
  marcasDeOperacion,
} from './cambios.js';

/** Duración estimada (solo informativa): el operario más cargado manda. */
function aEstimadoDTO(operaciones: CorteOperacionDTO[]): EstimadoDuracionDTO {
  const e = estimarDuracion(
    operaciones.map((o) => ({
      etiqueta: etiquetaOperacion(o),
      tiempoSeg: o.tiempoSeg,
      estado: o.estado,
      asignaciones: o.asignaciones,
    })),
  );
  const nombre = operaciones
    .flatMap((o) => o.asignaciones)
    .find((a) => a.operarioId === e.operarioMasCargadoId)?.operarioNombre;
  return {
    duracionSeg: e.duracionSeg,
    operarioMasCargado:
      e.operarioMasCargadoId && nombre ? { id: e.operarioMasCargadoId, nombre } : null,
    operacionesSinTiempo: e.operacionesSinTiempo,
    operacionesSinAsignar: e.operacionesSinAsignar,
  };
}

function aDetalleDTO(
  corte: CorteConDetalle,
  liquidado: (fecha: Date) => boolean,
): CorteDetalleDTO {
  const operaciones: CorteOperacionDTO[] = corte.operaciones.map((op) => {
    // mayor cantidad primero (como el mockup); nombre como desempate estable
    const ordenadas = [...op.asignaciones].sort(
      (a, b) => b.cantidad - a.cantidad || a.operario.nombre.localeCompare(b.operario.nombre),
    );
    const resultado = validarSumaExacta(
      ordenadas.map((a) => a.cantidad),
      op.cantidadObjetivo,
    );
    const asignaciones = ordenadas.map((a) => ({
      id: a.id,
      operarioId: a.operarioId,
      operarioNombre: a.operario.nombre,
      cantidad: a.cantidad,
      esMaestroExterno: a.esMaestroExterno,
      diferencial: a.diferencial,
      tarifaEfectiva: a.tarifaEfectiva,
      total: a.total,
      tallas: a.tallas,
      fecha: a.fecha ? dateADia(a.fecha) : null,
      turno: a.turno,
    }));
    return {
      id: op.id,
      orden: op.orden,
      grupo: op.grupo,
      n: op.n,
      equipo: op.equipo,
      proceso: op.proceso,
      pieza: op.pieza,
      ct: op.ct,
      esEmpaque: op.esEmpaque,
      cantidadObjetivo: op.cantidadObjetivo,
      tiempoSeg: op.tiempoSeg,
      estado: op.estado,
      asignado: resultado.asignado,
      diferencia: resultado.diferencia,
      totalOperacion: asignaciones.reduce((acc, a) => acc + a.total, 0),
      asignaciones,
      ...marcasDeOperacion(corte, op),
    };
  });

  // lo que cobra cada uno por la COSTURA de este corte (al cerrarlo); el
  // empaque se gana aparte, en su fecha (2026-12-03)
  const porOperario = new Map<string, TotalPorOperarioDTO>();
  for (const op of operaciones.filter((o) => !o.esEmpaque)) {
    for (const a of op.asignaciones) {
      const previo = porOperario.get(a.operarioId) ?? {
        operarioId: a.operarioId,
        nombre: a.operarioNombre,
        incluyeMaestro: false,
        piezas: 0,
        total: 0,
      };
      previo.piezas += a.cantidad;
      previo.total += a.total;
      previo.incluyeMaestro = previo.incluyeMaestro || a.esMaestroExterno;
      porOperario.set(a.operarioId, previo);
    }
  }

  const costoManoObraPrenda = sumaCt(corte.operaciones);
  // costos separados (PLAN_SERVICIO_CORTE §2.11 y PLAN_AYUDANTES §2.10):
  // costura (incluye empaque, que además se informa aparte) · servicio · total
  const costoCostura = corte.cantidadTotal * costoManoObraPrenda;
  const costoEmpaqueCorte =
    corte.cantidadTotal * sumaCt(corte.operaciones.filter((o) => o.esEmpaque));
  const servicio = aServicioDTO(corte);
  const costoServicioCorte = servicio?.total ?? 0;
  const externos = costoExternos(corte);
  return {
    id: corte.id,
    codigo: textoCodigoCorte(corte.codigo, corte.subcodigo),
    codigoNumero: corte.codigo,
    subcodigo: corte.subcodigo,
    historico: corte.historico,
    modeloVersionId: corte.modeloVersionId,
    modeloNombre: corte.version.modelo.nombre,
    numeroVersion: corte.version.numeroVersion,
    tallas: corte.tallas as number[],
    cortePorTalla: corte.cortePorTalla as number[],
    plusPorTalla: corte.plusPorTalla as number[],
    cantidadTotal: corte.cantidadTotal,
    tela: corte.tela,
    anchoCm: corte.anchoCm,
    trazadoCm: corte.trazadoCm,
    prendasPorCapa: corte.prendasPorCapa,
    rollos:
      corte.rollosCm != null
        ? {
            rollosCm: corte.rollosCm as number[],
            traslapeCm: corte.traslapeCm ?? 0,
            retazoMinimoCm: corte.retazoMinimoCm ?? 0,
          }
        : null,
    esInterno: corte.esInterno,
    servicio,
    estado: corte.estado,
    paso: corte.paso,
    pasoDesde: corte.pasoDesde.toISOString(),
    fechaInicio: corte.fechaInicio.toISOString(),
    fechaCierre: corte.fechaCierre ? corte.fechaCierre.toISOString() : null,
    costoManoObraPrenda,
    costoTotalCorte: costoCostura,
    costoEmpaqueCorte,
    costoServicioCorte,
    costoExternos: externos,
    costoTotal:
      costoCostura + costoServicioCorte + Object.values(externos).reduce((a, v) => a + v, 0),
    envios: aEnviosDTO(corte, liquidado),
    surtidoColores: (corte.surtidoColores as string[] | null) ?? [],
    tallasEspeciales:
      (corte.tallasEspeciales as number[] | null) ??
      tallasEspecialesPorDefecto(corte.tallas as number[]),
    operaciones,
    totalesPorOperario: [...porOperario.values()].sort((a, b) => b.total - a.total),
    cambios: aCambiosDTO(corte),
    estimado: aEstimadoDTO(operaciones),
  };
}

async function detalle(corteId: string): Promise<CorteDetalleDTO> {
  const corte = await cortesRepository.obtenerDetalle(corteId);
  if (!corte) throw new AppError('NO_ENCONTRADO', 'Corte no encontrado', 404);
  return aDetalleDTO(corte, await predicadoLiquidado());
}

/** Tallas del corte (en BD son Json) para la curva de tallas. */
function tallasDelCorte(corte: CorteConDetalle) {
  return {
    tallas: corte.tallas as number[],
    cortePorTalla: corte.cortePorTalla as number[],
    plusPorTalla: corte.plusPorTalla as number[],
  };
}

async function corteAbiertoOError(corteId: string): Promise<CorteConDetalle> {
  const corte = await cortesRepository.obtenerDetalle(corteId);
  if (!corte) throw new AppError('NO_ENCONTRADO', 'Corte no encontrado', 404);
  if (corte.estado === 'borrador') {
    throw new AppError('ESTADO_INVALIDO', 'El corte está en borrador; abrilo primero', 409);
  }
  if (corte.estado === 'cerrado') {
    throw new AppError('ESTADO_INVALIDO', 'El corte ya está cerrado y no se puede editar', 409);
  }
  return corte;
}

/** Corte donde se pueden cargar operarios: abierto; o, para el EMPAQUE, también
 *  cerrado (se hace después de lavandería). Nunca en borrador ni histórico. */
async function corteParaAsignar(corteId: string, esEmpaque: boolean): Promise<CorteConDetalle> {
  if (!esEmpaque) return corteAbiertoOError(corteId);
  const corte = await cortesRepository.obtenerDetalle(corteId);
  if (!corte) throw new AppError('NO_ENCONTRADO', 'Corte no encontrado', 404);
  if (corte.estado === 'borrador') {
    throw new AppError('ESTADO_INVALIDO', 'El corte está en borrador; abrilo primero', 409);
  }
  exigirNoHistorico(corte);
  return corte;
}

/** El empaque se gana en su fecha: lo de un mes ya liquidado no se toca (debe
 *  quedar igual) y lo nuevo o cambiado no puede caer en un mes liquidado. */
async function exigirEmpaqueSinMesLiquidado(
  anteriores: { operarioId: string; cantidad: number; esMaestroExterno: boolean; diferencial: number; tallas: number[]; fecha: Date | null }[],
  nuevas: { operarioId?: string; cantidad?: number; esMaestroExterno?: boolean; diferencial?: number; tallas?: number[]; fecha: Date | null }[],
): Promise<void> {
  const liquidado = await predicadoLiquidado();
  const clave = (a: (typeof nuevas)[number]) =>
    JSON.stringify([a.operarioId, a.cantidad, a.esMaestroExterno, a.diferencial, a.tallas, a.fecha && dateADia(a.fecha)]);
  const claveNuevas = new Set(nuevas.map(clave));
  const claveAnteriores = new Set(anteriores.map(clave));
  for (const a of anteriores) {
    if (a.fecha && liquidado(a.fecha) && !claveNuevas.has(clave(a))) {
      throw new AppError(
        'MES_LIQUIDADO',
        `No se puede cambiar el empaque del ${dateADia(a.fecha)}: ese mes ya se liquidó`,
        409,
      );
    }
  }
  for (const n of nuevas) {
    if (n.fecha && !claveAnteriores.has(clave(n))) await exigirFechaSinLiquidar(n.fecha, 'registrar empaque');
  }
}

async function corteNoCerradoOError(corteId: string): Promise<CorteConDetalle> {
  const corte = await cortesRepository.obtenerDetalle(corteId);
  if (!corte) throw new AppError('NO_ENCONTRADO', 'Corte no encontrado', 404);
  if (corte.estado === 'cerrado') {
    throw new AppError('ESTADO_INVALIDO', 'El corte ya está cerrado y no se puede editar', 409);
  }
  return corte;
}

function exigirInterno(corte: CorteConDetalle) {
  if (!corte.esInterno) {
    throw new AppError(
      'CORTE_EXTERNO',
      'Es un corte externo (llegó cortado de afuera): no lleva procesos del servicio de corte',
      409,
    );
  }
}

// ── Código (numeración) del corte: único, automático o elegido a mano ──

function errorCodigoRepetido(codigo: number, subcodigo: number, modeloNombre?: string) {
  const de = modeloNombre ? ` (${modeloNombre})` : '';
  return new AppError(
    'CODIGO_REPETIDO',
    `Ya existe el corte COD ${textoCodigoCorte(codigo, subcodigo)}${de}: elegí otro código`,
    409,
  );
}

/** Rechaza un código que ya usa OTRO corte. El índice único de la BD es la
 *  garantía final; esto solo da un mensaje claro antes de intentar guardar. */
async function exigirCodigoLibre(codigo: number, subcodigo: number, corteId?: string) {
  const otro = await cortesRepository.buscarPorCodigo(codigo, subcodigo);
  if (otro && otro.id !== corteId) {
    throw errorCodigoRepetido(codigo, subcodigo, otro.version.modelo.nombre);
  }
}

/** Dos guardados simultáneos con el mismo código: el índice único rechaza el
 *  segundo (P2002) y lo devolvemos como 409 en vez de error interno. */
function traducirCodigoRepetido(codigo: number, subcodigo: number) {
  return (e: unknown): never => {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw errorCodigoRepetido(codigo, subcodigo);
    }
    throw e;
  };
}

async function diferencialDeConfig(): Promise<number> {
  const config = await cortesRepository.obtenerConfiguracion();
  return config?.diferencialMaestroExterno ?? 10;
}

export const cortesService = {
  async listar(filtro: {
    estado?: 'borrador' | 'abierto' | 'cerrado';
    modeloId?: string;
  }): Promise<CorteResumenDTO[]> {
    const cortes = await cortesRepository.listar(filtro);
    return cortes.map((c) => ({
      id: c.id,
      codigo: textoCodigoCorte(c.codigo, c.subcodigo),
      modeloNombre: c.version.modelo.nombre,
      numeroVersion: c.version.numeroVersion,
      cantidadTotal: c.cantidadTotal,
      estado: c.estado,
      historico: c.historico,
      paso: c.paso,
      pasoDesde: c.pasoDesde.toISOString(),
      fechaInicio: c.fechaInicio.toISOString(),
      fechaCierre: c.fechaCierre ? c.fechaCierre.toISOString() : null,
      operacionesTotal: c.operaciones.length,
      operacionesAsignadas: c.operaciones.filter((o) => o.estado === 'asignada').length,
    }));
  },

  obtener(corteId: string): Promise<CorteDetalleDTO> {
    return detalle(corteId);
  },

  async crear(input: CrearCorteInput): Promise<CorteDetalleDTO> {
    const version = await cortesRepository.obtenerVersionConOperaciones(input.modeloVersionId);
    if (!version) throw new AppError('NO_ENCONTRADO', 'Versión de modelo no encontrada', 404);

    const cantidad = cantidadTotal(input.cortePorTalla, input.plusPorTalla);
    if (cantidad < 1) {
      throw new AppError('VALIDACION', 'El corte debe tener al menos una prenda', 400);
    }
    // sin código → el siguiente de la numeración (mayor + 1)
    if (input.codigo != null) await exigirCodigoLibre(input.codigo, input.subcodigo);
    const codigo = input.codigo ?? (await cortesRepository.maximoCodigo()) + 1;
    const subcodigo = input.codigo != null ? input.subcodigo : 0;
    // snapshot: cambiar Configuración después no altera este corte
    const tarifas = input.esInterno ? await tarifasDeConfig() : null;
    const corte = await cortesRepository
      .crearBorrador({
        modeloVersionId: input.modeloVersionId,
        codigo,
        subcodigo,
        tallas: input.tallas,
        cortePorTalla: input.cortePorTalla,
        plusPorTalla: input.plusPorTalla,
        cantidadTotal: cantidad,
        tela: input.tela,
        anchoCm: input.anchoCm,
        trazadoCm: input.trazadoCm,
        prendasPorCapa: input.prendasPorCapa ?? null,
        esInterno: input.esInterno,
        tarifas,
      })
      .catch(traducirCodigoRepetido(codigo, subcodigo));
    return detalle(corte.id);
  },

  /** Código que se asignaría automáticamente al próximo corte. */
  async siguienteCodigo(): Promise<{ codigo: number }> {
    return { codigo: (await cortesRepository.maximoCodigo()) + 1 };
  },

  /** Corregir la numeración. Es solo una etiqueta (no toca pagos), por eso se
   *  permite en cualquier estado, también con el corte cerrado. */
  async editarCodigo(corteId: string, input: EditarCodigoInput): Promise<CorteDetalleDTO> {
    const corte = await cortesRepository.obtenerDetalle(corteId);
    if (!corte) throw new AppError('NO_ENCONTRADO', 'Corte no encontrado', 404);
    if (corte.codigo !== input.codigo || corte.subcodigo !== input.subcodigo) {
      await exigirCodigoLibre(input.codigo, input.subcodigo, corteId);
      await cortesRepository
        .actualizarCodigo(corteId, input.codigo, input.subcodigo)
        .catch(traducirCodigoRepetido(input.codigo, input.subcodigo));
    }
    return detalle(corteId);
  },

  // Completar/corregir el tendido (informativo: no toca pagos). Cerrado = inmutable.
  async editarTendido(corteId: string, input: EditarTendidoInput): Promise<CorteDetalleDTO> {
    const corte = await corteNoCerradoOError(corteId);
    await cortesRepository.actualizarTendido(corte.id, {
      tela: input.tela,
      anchoCm: input.anchoCm,
      trazadoCm: input.trazadoCm,
      prendasPorCapa: input.prendasPorCapa ?? null,
    });
    return detalle(corteId);
  },

  /** Rollos de tela para la calculadora de tendido (informativo, no toca pagos).
   *  Como el tendido: se puede cargar o corregir mientras el corte no esté cerrado. */
  async editarRollos(corteId: string, input: EditarRollosInput): Promise<CorteDetalleDTO> {
    const corte = await corteNoCerradoOError(corteId);
    await cortesRepository.actualizarRollos(corte.id, input);
    return detalle(corteId);
  },

  /** Interno ↔ externo. Para pasar a externo no puede tener procesos pagados;
   *  al pasar a interno se copian las tarifas de Configuración si no las tenía. */
  async editarServicio(corteId: string, input: EditarServicioInput): Promise<CorteDetalleDTO> {
    const corte = await corteNoCerradoOError(corteId);
    if (!input.esInterno && corte.trabajos.length > 0) {
      throw new AppError(
        'SERVICIO_CON_TRABAJOS',
        'Este corte ya tiene procesos del servicio registrados: quitalos antes de marcarlo como externo',
        409,
      );
    }
    const tarifas =
      input.esInterno && corte.tarifaBusqueda == null ? await tarifasDeConfig() : undefined;
    await cortesRepository.actualizarServicio(corteId, { esInterno: input.esInterno, tarifas });
    return detalle(corteId);
  },

  /** Registra o reemplaza un proceso del servicio de corte (todas sus personas).
   *  Se paga en `fecha`: ni la nueva ni la de lo ya registrado pueden caer en
   *  un mes liquidado. */
  async registrarProceso(
    corteId: string,
    proceso: ProcesoCorte,
    input: RegistrarProcesoInput,
  ): Promise<CorteDetalleDTO> {
    const corte = await corteNoCerradoOError(corteId);
    exigirInterno(corte);
    const previos = corte.trabajos.filter((t) => t.proceso === proceso);
    if (previos.length > 0) {
      await exigirFechaSinLiquidar(previos[0].fecha, `modificar ${ETIQUETA_PROCESO[proceso].toLowerCase()}`);
    }
    await exigirFechaSinLiquidar(input.fecha, `registrar ${ETIQUETA_PROCESO[proceso].toLowerCase()}`);
    const { filas, modalidad, extra } = await prepararTrabajos(corte, proceso, input);
    await cortesRepository.reemplazarTrabajos(corteId, proceso, filas, { modalidad, extra });
    return detalle(corteId);
  },

  async quitarProceso(corteId: string, proceso: ProcesoCorte): Promise<CorteDetalleDTO> {
    const corte = await corteNoCerradoOError(corteId);
    const previos = corte.trabajos.filter((t) => t.proceso === proceso);
    if (previos.length === 0) {
      throw new AppError('NO_ENCONTRADO', 'Ese proceso no está registrado en el corte', 404);
    }
    await exigirFechaSinLiquidar(previos[0].fecha, `quitar ${ETIQUETA_PROCESO[proceso].toLowerCase()}`);
    await cortesRepository.eliminarTrabajos(corteId, proceso);
    return detalle(corteId);
  },

  async abrir(corteId: string): Promise<CorteDetalleDTO> {
    const corte = await cortesRepository.obtenerDetalle(corteId);
    if (!corte) throw new AppError('NO_ENCONTRADO', 'Corte no encontrado', 404);
    if (corte.estado !== 'borrador') {
      throw new AppError('ESTADO_INVALIDO', 'El corte ya fue abierto', 409);
    }

    const version = await cortesRepository.obtenerVersionConOperaciones(corte.modeloVersionId);
    if (!version || version.operaciones.length === 0) {
      throw new AppError('SIN_OPERACIONES', 'La versión no tiene operaciones que asignar', 409);
    }

    // snapshot: ct y tiempo del catálogo congelados + cantidad objetivo = cantidad
    // del corte (PLUS incluido)
    const tiempos = await tiemposDeOperaciones(version.operaciones);
    await cortesRepository.abrir(
      corteId,
      version.operaciones.map((o, i) => ({
        tiempoSeg: tiempos[i],
        operacionOrigenId: o.id,
        orden: o.orden,
        grupo: o.grupo,
        n: o.n,
        equipo: o.equipo,
        proceso: o.proceso,
        pieza: o.pieza,
        ct: o.ct,
        esEmpaque: o.esEmpaque,
        cantidadObjetivo: corte.cantidadTotal,
      })),
    );
    return detalle(corteId);
  },

  async reemplazarAsignaciones(
    corteId: string,
    corteOperacionId: string,
    input: ReemplazarAsignacionesInput,
  ): Promise<CorteDetalleDTO> {
    const operacion = await cortesRepository.obtenerCorteOperacion(corteOperacionId);
    if (!operacion || operacion.corteId !== corteId) {
      throw new AppError('NO_ENCONTRADO', 'Operación del corte no encontrada', 404);
    }
    // el empaque se carga también con el corte cerrado (va después de lavandería)
    const corte = await corteParaAsignar(corteId, operacion.esEmpaque);
    const todas = corte.operaciones.find((o) => o.id === corteOperacionId)?.asignaciones ?? [];
    // las anotaciones del CUADERNO DIARIO no se tocan desde el corte (se corrigen
    // en el cuaderno); acá se reemplazan solo las filas cargadas en el corte
    const delCuaderno = todas.filter((a) => a.turno != null);
    const anteriores = todas.filter((a) => a.turno == null);
    // tallas que hizo cada uno (opcionales): del corte, sin repetirse, y la
    // cantidad = prendas de esas tallas
    const errorTallas = validarTallasAsignadas(
      [...delCuaderno, ...input.asignaciones],
      new Map(curvaTallas(tallasDelCorte(corte)).map((t) => [t.talla, t.prendas])),
    );
    if (errorTallas) throw new AppError('VALIDACION', errorTallas, 400);
    const ids = input.asignaciones.map((a) => a.operarioId);
    if (!validarMaximoOperarios(new Set([...delCuaderno.map((a) => a.operarioId), ...ids]).size)) {
      throw new AppError('VALIDACION', `Máximo ${MAX_OPERARIOS_POR_OPERACION} operarios por operación`, 400);
    }
    if (new Set(ids).size !== ids.length) {
      throw new AppError('VALIDACION', 'No se puede repetir un operario en la misma operación', 400);
    }
    await exigirOperariosHabilitados(ids, ROLES_COSTURA, 'recibir asignaciones de costura');

    const diferencialConfig = await diferencialDeConfig();
    const filas = input.asignaciones.map((a) => {
      const diferencial = a.esMaestroExterno ? (a.diferencial ?? diferencialConfig) : 0;
      const tarifa = tarifaEfectiva(operacion.ct, diferencial);
      return {
        operarioId: a.operarioId,
        cantidad: a.cantidad,
        esMaestroExterno: a.esMaestroExterno,
        diferencial,
        tarifaEfectiva: tarifa,
        total: totalAsignacion(a.cantidad, tarifa),
        tallas: [...a.tallas].sort((x, y) => x - y),
        // empaque: se gana el día que se hizo (hoy si no viene); costura: al cerrar
        fecha: operacion.esEmpaque ? diaADate(a.fecha ?? hoyEnBolivia()) : null,
      };
    });
    if (operacion.esEmpaque) await exigirEmpaqueSinMesLiquidado(anteriores, filas);

    const { estado } = validarSumaExacta(
      [...delCuaderno, ...filas].map((f) => f.cantidad),
      operacion.cantidadObjetivo,
    );
    await cortesRepository.reemplazarAsignaciones(corteOperacionId, filas, estado);
    return detalle(corteId);
  },

  async asignarGrupo(corteId: string, input: AsignarGrupoInput): Promise<CorteDetalleDTO> {
    const operaciones = await cortesRepository.listarOperacionesDeGrupo(corteId, input.grupo);
    if (operaciones.length === 0) {
      throw new AppError('NO_ENCONTRADO', `El corte no tiene grupo "${input.grupo}"`, 404);
    }
    // un grupo todo de empaque se asigna también con el corte cerrado
    const deEmpaque = operaciones.every((o) => o.esEmpaque);
    const corte = await corteParaAsignar(corteId, deEmpaque);
    // asignar el grupo entero reemplaza a todos: no se pisa lo anotado en el cuaderno
    const conCuaderno = corte.operaciones.find(
      (o) => o.grupo === input.grupo && o.asignaciones.some((a) => a.turno != null),
    );
    if (conCuaderno) {
      throw new AppError(
        'VALIDACION',
        `El grupo ya tiene anotaciones del cuaderno diario (${etiquetaOperacion(conCuaderno)}): seguí cargándolo desde el cuaderno`,
        409,
      );
    }
    // hace el grupo entero: todas las tallas del corte son suyas
    const tallas = curvaTallas(tallasDelCorte(corte)).map((t) => t.talla);
    const hoy = diaADate(hoyEnBolivia());
    for (const op of operaciones.filter((o) => o.esEmpaque)) {
      const anteriores = corte.operaciones.find((o) => o.id === op.id)?.asignaciones ?? [];
      await exigirEmpaqueSinMesLiquidado(anteriores, [{ fecha: hoy }]);
    }
    await exigirOperariosHabilitados(
      [input.operarioId],
      ROLES_COSTURA,
      'recibir asignaciones de costura',
    );

    const diferencialConfig = await diferencialDeConfig();
    const diferencial = input.esMaestroExterno ? diferencialConfig : 0;

    await cortesRepository.asignarGrupoCompleto(
      operaciones.map((op) => {
        const tarifa = tarifaEfectiva(op.ct, diferencial);
        return {
          id: op.id,
          asignacion: {
            operarioId: input.operarioId,
            cantidad: op.cantidadObjetivo,
            esMaestroExterno: input.esMaestroExterno,
            diferencial,
            tarifaEfectiva: tarifa,
            total: totalAsignacion(op.cantidadObjetivo, tarifa),
            tallas,
            fecha: op.esEmpaque ? hoy : null,
          },
        };
      }),
    );
    return detalle(corteId);
  },

  async cerrar(corteId: string, input: CerrarCorteInput): Promise<CorteDetalleDTO> {
    const corte = await corteAbiertoOError(corteId);
    // solo la COSTURA: el empaque se hace después de lavandería y se gana en su
    // propia fecha, así que no frena el cierre (pedido del dueño 2026-12-03)
    const estados = corte.operaciones.filter((o) => !o.esEmpaque).map((o) => o.estado);
    if (!puedeCerrarCorte(estados)) {
      const sinAsignar = estados.filter((e) => e === 'sin_asignar').length;
      const parciales = estados.filter((e) => e === 'parcial').length;
      throw new AppError(
        'CORTE_INCOMPLETO',
        `No se puede cerrar: ${sinAsignar} operaciones de costura sin asignar y ${parciales} con descuadre`,
        409,
      );
    }
    // corte interno: todos los procesos del servicio registrados (PLAN §2.7)
    const faltan = faltantesServicio(corte);
    if (faltan.length > 0) {
      throw new AppError(
        'SERVICIO_INCOMPLETO',
        `No se puede cerrar: falta registrar ${faltan.map((p) => ETIQUETA_PROCESO[p].toLowerCase()).join(', ')} del servicio de corte`,
        409,
      );
    }
    const fechaCierre = input.fechaCierre ?? new Date();
    await exigirFechaSinLiquidar(fechaCierre, 'cerrar el corte');
    await cortesRepository.cerrar(corteId, fechaCierre);
    return detalle(corteId);
  },

  // ── Cambios de último momento a las operaciones (solo este corte, nunca el
  //    modelo). Solo con el corte abierto; cada uno queda en el historial. ──

  /** Nuevo orden (arrastrar). No cambia ningún pago. */
  async reordenarOperaciones(
    corteId: string,
    input: ReordenarOperacionesInput,
  ): Promise<CorteDetalleDTO> {
    const corte = await corteAbiertoOError(corteId);
    const actuales = corte.operaciones; // ya vienen por orden
    if (!esReordenValido(actuales.map((o) => o.id), input.operacionIds)) {
      throw new AppError(
        'ORDEN_INVALIDO',
        'El nuevo orden no coincide con las operaciones del corte; recargá la página',
        409,
      );
    }
    const porId = new Map(actuales.map((o) => [o.id, o]));
    const nuevas = input.operacionIds.map((id) => porId.get(id)!);
    if (nuevas.every((o, i) => o.id === actuales[i].id)) return detalle(corteId); // sin cambios
    await cortesRepository.reordenarOperaciones(
      corteId,
      input.operacionIds,
      cambiosReorden(actuales, nuevas),
    );
    return detalle(corteId);
  },

  /** Cambiar máquina, proceso, pieza, N, grupo o CT de una operación del corte.
   *  Si cambia el CT se recalculan tarifa y total de sus asignaciones (el
   *  diferencial de maestro se conserva); la suma de piezas no cambia. */
  async editarOperacion(
    corteId: string,
    corteOperacionId: string,
    input: EditarOperacionInput,
  ): Promise<CorteDetalleDTO> {
    const corte = await corteAbiertoOError(corteId);
    const op = corte.operaciones.find((o) => o.id === corteOperacionId);
    if (!op) throw new AppError('NO_ENCONTRADO', 'Operación del corte no encontrada', 404);
    const campos = camposCambiados(op, input);
    if (campos.length === 0) return detalle(corteId);
    // costura y empaque se ganan en fechas distintas: pasar de una a otra con
    // operarios cargados movería plata de un mes a otro
    if (campos.some((c) => c.campo === 'esEmpaque') && op.asignaciones.length > 0) {
      throw new AppError(
        'VALIDACION',
        'Para pasar la operación de costura a empaque (o al revés) quitá primero sus operarios',
        400,
      );
    }

    const ct = input.ct ?? op.ct;
    if (ct !== op.ct) {
      // lo que se gana por fecha (empaque y turno noche) de un mes ya liquidado
      // no cambia de precio
      const liquidado = await predicadoLiquidado();
      const cerrada = op.asignaciones.find(
        (a) => a.fecha && (op.esEmpaque || a.turno === 'noche') && liquidado(a.fecha),
      );
      if (cerrada) {
        throw new AppError(
          'MES_LIQUIDADO',
          `No se puede cambiar el CT: hay ${op.esEmpaque ? 'empaque' : 'turno noche'} del ${dateADia(cerrada.fecha!)}, en un mes ya liquidado`,
          409,
        );
      }
    }
    const asignaciones =
      ct === op.ct
        ? []
        : op.asignaciones.map((a) => {
            const tarifa = tarifaEfectiva(ct, a.diferencial);
            return { id: a.id, tarifaEfectiva: tarifa, total: totalAsignacion(a.cantidad, tarifa) };
          });
    const data = Object.fromEntries(campos.map((c) => [c.campo, c.despues])) as Partial<
      DatosOperacionCorte
    > & { tiempoSeg?: number | null };
    // otra máquina/proceso/pieza = otra operación: se toma su tiempo del catálogo
    if (campos.some((c) => c.campo === 'equipo' || c.campo === 'proceso' || c.campo === 'pieza')) {
      [data.tiempoSeg] = await tiemposDeOperaciones([{ ...op, ...data }]);
    }
    await cortesRepository.editarOperacion(
      corteId,
      corteOperacionId,
      data,
      asignaciones,
      cambioEditar(op, campos),
    );
    return detalle(corteId);
  },

  /** Operación extra solo para este corte: empieza sin asignar. Si es de
   *  costura hay que asignarla (suma exacta) antes de poder cerrar; el empaque
   *  no frena el cierre (se hace después de lavandería). */
  async agregarOperacion(corteId: string, input: OperacionInput): Promise<CorteDetalleDTO> {
    const corte = await corteAbiertoOError(corteId);
    const datos = {
      grupo: input.grupo,
      n: input.n ?? null,
      equipo: input.equipo,
      proceso: input.proceso,
      pieza: input.pieza ?? null,
      ct: input.ct,
      esEmpaque: input.esEmpaque ?? false,
    };
    const [tiempoSeg] = await tiemposDeOperaciones([datos]);
    await cortesRepository.agregarOperacion(
      corteId,
      { ...datos, cantidadObjetivo: corte.cantidadTotal, tiempoSeg },
      cambioAgregarOQuitar('agregar', datos),
    );
    return detalle(corteId);
  },

  /** Quitar una operación que no se hace en este corte. Si tiene operarios
   *  asignados hay que quitarlos antes (así nunca se borra un pago sin querer). */
  async quitarOperacion(corteId: string, corteOperacionId: string): Promise<CorteDetalleDTO> {
    const corte = await corteAbiertoOError(corteId);
    const op = corte.operaciones.find((o) => o.id === corteOperacionId);
    if (!op) throw new AppError('NO_ENCONTRADO', 'Operación del corte no encontrada', 404);
    if (op.asignaciones.length > 0) {
      throw new AppError(
        'OPERACION_CON_ASIGNACIONES',
        'Esta operación tiene operarios asignados: quitalos antes de eliminarla del corte',
        409,
      );
    }
    if (corte.operaciones.length === 1) {
      throw new AppError('SIN_OPERACIONES', 'El corte debe conservar al menos una operación', 409);
    }
    await cortesRepository.quitarOperacion(corteId, corteOperacionId, {
      ...cambioAgregarOQuitar('quitar', op),
      corteOperacionId: null,
    });
    return detalle(corteId);
  },

  // ── Lavandería y bordado externos (PLAN_CUENTAS_SEPARADAS §5) ──
  // Se mandan prendas de un corte ya abierto (o cerrado: lavado y bordado suelen
  // venir después de la costura). El dinero cuenta en la fecha de devolución.

  async crearEnvio(corteId: string, input: CrearEnvioInput): Promise<CorteDetalleDTO> {
    const corte = await corteConPrendasOError(corteId);
    const proveedor = exigirProveedor(
      await cortesRepository.obtenerProveedor(input.operarioId),
      input.servicio,
    );
    exigirCantidadDisponible(corte, input.servicio, input.cantidad);
    const precioPrenda = precioDelEnvio(proveedor, input.servicio, input.precioPrenda);
    await cortesRepository.crearEnvio({
      corteId,
      servicio: input.servicio,
      operarioId: proveedor.id,
      cantidad: input.cantidad,
      precioPrenda,
      total: input.cantidad * precioPrenda, // enteros: exacto, sin redondeo
      fechaEnvio: diaADate(input.fechaEnvio),
      nota: input.nota ?? null,
    });
    return detalle(corteId);
  },

  /** Corregir un envío o registrar (null: deshacer) su devolución. Un envío
   *  devuelto en un mes liquidado ya no se toca. */
  async editarEnvio(
    corteId: string,
    envioId: string,
    input: EditarEnvioInput,
  ): Promise<CorteDetalleDTO> {
    const corte = await corteConPrendasOError(corteId);
    const envio = corte.envios.find((e) => e.id === envioId);
    if (!envio) throw new AppError('NO_ENCONTRADO', 'Envío no encontrado en este corte', 404);
    if (envio.fechaDevolucion) {
      await exigirFechaSinLiquidar(envio.fechaDevolucion, 'modificar un envío ya devuelto');
    }
    const devolucion =
      input.fechaDevolucion !== undefined
        ? input.fechaDevolucion && diaADate(input.fechaDevolucion)
        : envio.fechaDevolucion;
    const fechaEnvio = input.fechaEnvio ? diaADate(input.fechaEnvio) : envio.fechaEnvio;
    if (devolucion) {
      if (devolucion < fechaEnvio) {
        throw new AppError('VALIDACION', 'La devolución no puede ser anterior al envío', 400);
      }
      await exigirFechaSinLiquidar(devolucion, 'registrar la devolución');
    }
    const cantidad = input.cantidad ?? envio.cantidad;
    if (input.cantidad !== undefined) {
      exigirCantidadDisponible(corte, envio.servicio, cantidad, envio.id);
    }
    const precioPrenda = input.precioPrenda ?? envio.precioPrenda;
    await cortesRepository.actualizarEnvio(envioId, {
      cantidad,
      precioPrenda,
      total: cantidad * precioPrenda,
      fechaEnvio,
      fechaDevolucion: devolucion ?? null,
      ...(input.nota !== undefined ? { nota: input.nota } : {}),
    });
    return detalle(corteId);
  },

  async eliminarEnvio(corteId: string, envioId: string): Promise<CorteDetalleDTO> {
    const corte = await corteConPrendasOError(corteId);
    const envio = corte.envios.find((e) => e.id === envioId);
    if (!envio) throw new AppError('NO_ENCONTRADO', 'Envío no encontrado en este corte', 404);
    if (envio.fechaDevolucion) {
      await exigirFechaSinLiquidar(envio.fechaDevolucion, 'quitar un envío ya devuelto');
    }
    await cortesRepository.eliminarEnvio(envioId);
    return detalle(corteId);
  },
};

/** Corte abierto o cerrado (un borrador todavía no tiene prendas cortadas).
 *  Lo usan los envíos a servicios externos, que generan pagos: un corte
 *  histórico (ya pagado fuera del sistema) no los admite. */
async function corteConPrendasOError(corteId: string): Promise<CorteConDetalle> {
  const corte = await cortesRepository.obtenerDetalle(corteId);
  if (!corte) throw new AppError('NO_ENCONTRADO', 'Corte no encontrado', 404);
  if (corte.estado === 'borrador') {
    throw new AppError('ESTADO_INVALIDO', 'El corte está en borrador; abrilo primero', 409);
  }
  exigirNoHistorico(corte);
  return corte;
}

/** Un corte histórico del catálogo ya se pagó fuera del sistema: nada que
 *  genere pagos (envíos, procesos, asignaciones) se le puede registrar. */
export function exigirNoHistorico(corte: { historico: boolean }) {
  if (corte.historico) {
    throw new AppError(
      'CORTE_HISTORICO',
      'Es un corte histórico del catálogo (ya pagado fuera del sistema): no se le registran pagos',
      409,
    );
  }
}
