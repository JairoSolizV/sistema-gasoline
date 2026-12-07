// Cuaderno diario de mano de obra (docs/PLAN_CUADERNO_DIARIO.md). Cada
// anotación ES una asignación del corte con su día y turno: así el cuaderno arma
// el corte (se carga una sola vez) y la liquidación la toma como siempre.
//  - las invariantes del corte valen sobre todas sus filas: no pasarse de la
//    cantidad, máximo 4 operarios distintos, tallas sin repetirse;
//  - la NOCHE se paga CT + extra por pieza (guardado en la fila) y se gana en su
//    fecha (cuenta Turno noche); la costura de día, al cerrar el corte;
//  - lo que se gana por fecha (noche, empaque) no se toca en un mes liquidado.
import {
  curvaTallas,
  dateADia,
  diaADate,
  MINUTOS_JORNADA,
  ROLES_COSTURA,
  textoCodigoCorte,
  type AnotacionDTO,
  type CrearAnotacionInput,
  type CuadernoDiaDTO,
  type EditarAnotacionInput,
  type RendimientoCeldaDTO,
  type RendimientoCorteDTO,
  type RendimientoOperarioDTO,
  type RendimientoSemanaDTO,
} from '@taller/shared';
import { tarifaEfectiva, totalAsignacion } from '../../domain/calculo.js';
import {
  MAX_OPERARIOS_POR_OPERACION,
  validarMaximoOperarios,
  validarSumaExacta,
  validarTallasAsignadas,
} from '../../domain/validaciones.js';
import { AppError } from '../../middleware/errors.js';
import { hoyEnBolivia } from '../../lib/hoy.js';
import { exigirFechaSinLiquidar, predicadoLiquidado } from '../liquidacion/guards.js';
import { exigirOperariosHabilitados } from '../operarios/habilitados.js';
import { cuadernoRepository, type AnotacionConDetalle, type OperacionConCorte } from './repository.js';

const DIA_MS = 86_400_000;
const sumarDias = (dia: string, n: number) => dateADia(new Date(diaADate(dia).getTime() + n * DIA_MS));
/** Lunes de la semana del día (el domingo cae en la semana que empezó el lunes anterior). */
function lunesDe(dia: string): string {
  const d = diaADate(dia);
  return dateADia(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DIA_MS));
}

/** Suma de un grupo de anotaciones: piezas, plata y minutos estándar. */
function celda(lista: AnotacionConDetalle[]): RendimientoCeldaDTO {
  let segundos = 0;
  let sinTiempo = 0;
  for (const a of lista) {
    const t = a.corteOperacion.tiempoSeg;
    if (t == null) sinTiempo += a.cantidad;
    else segundos += a.cantidad * t;
  }
  return {
    piezas: lista.reduce((s, a) => s + a.cantidad, 0),
    total: lista.reduce((s, a) => s + a.total, 0),
    minutos: Math.round(segundos / 60),
    sinTiempo,
  };
}

/** ¿Se gana en su propia fecha? (noche y empaque; la costura de día, al cerrar) */
const seGanaPorFecha = (turno: 'dia' | 'noche', esEmpaque: boolean) => turno === 'noche' || esEmpaque;

const etiqueta = (op: { proceso: string; pieza: string | null }) =>
  op.pieza ? `${op.proceso} · ${op.pieza}` : op.proceso;

/** Corte donde se puede anotar: abierto; el empaque también cerrado (va
 *  después de lavandería). Nunca en borrador ni histórico. */
function exigirCorteParaAnotar(op: OperacionConCorte) {
  const c = op.corte;
  if (c.estado === 'borrador') {
    throw new AppError('ESTADO_INVALIDO', `El corte ${textoCodigoCorte(c.codigo, c.subcodigo)} está en borrador; abrilo primero`, 409);
  }
  if (c.historico) {
    throw new AppError('ESTADO_INVALIDO', 'Es un corte histórico: ya se pagó fuera del sistema', 409);
  }
  if (c.estado === 'cerrado' && !op.esEmpaque) {
    throw new AppError(
      'ESTADO_INVALIDO',
      `El corte ${textoCodigoCorte(c.codigo, c.subcodigo)} ya está cerrado: su costura no se anota más`,
      409,
    );
  }
}

/** Las reglas del corte sobre la operación con la fila nueva o cambiada. */
function validarOperacion(
  op: OperacionConCorte,
  otras: { operarioId: string; cantidad: number; tallas: number[] }[],
  fila: { operarioId: string; cantidad: number; tallas: number[] },
) {
  const anotado = otras.reduce((a, o) => a + o.cantidad, 0);
  if (anotado + fila.cantidad > op.cantidadObjetivo) {
    const quedan = Math.max(0, op.cantidadObjetivo - anotado);
    throw new AppError(
      'EXCEDE_CANTIDAD',
      `«${etiqueta(op)}» tiene ${op.cantidadObjetivo} piezas y ya hay ${anotado} anotadas: quedan ${quedan}, no ${fila.cantidad}`,
      409,
    );
  }
  const operarios = new Set([...otras.map((o) => o.operarioId), fila.operarioId]);
  if (!validarMaximoOperarios(operarios.size)) {
    throw new AppError(
      'VALIDACION',
      `«${etiqueta(op)}» ya tiene ${MAX_OPERARIOS_POR_OPERACION} operarios: no entra uno más`,
      409,
    );
  }
  const c = op.corte;
  const errorTallas = validarTallasAsignadas(
    [...otras, fila],
    new Map(
      curvaTallas({
        tallas: c.tallas as number[],
        cortePorTalla: c.cortePorTalla as number[],
        plusPorTalla: c.plusPorTalla as number[],
      }).map((t) => [t.talla, t.prendas]),
    ),
  );
  if (errorTallas) throw new AppError('VALIDACION', errorTallas, 400);
}

function estadoCon(op: OperacionConCorte, cantidades: number[]) {
  return validarSumaExacta(cantidades, op.cantidadObjetivo).estado;
}

function aDTO(a: AnotacionConDetalle, liquidado: (f: Date) => boolean): AnotacionDTO {
  const op = a.corteOperacion;
  const c = op.corte;
  const turno = a.turno!;
  return {
    id: a.id,
    fecha: dateADia(a.fecha!),
    turno,
    operario: { id: a.operario.id, nombre: a.operario.nombre },
    corte: {
      id: c.id,
      codigo: textoCodigoCorte(c.codigo, c.subcodigo),
      modeloNombre: c.version.modelo.nombre,
      estado: c.estado,
    },
    operacion: {
      id: op.id,
      grupo: op.grupo,
      proceso: op.proceso,
      pieza: op.pieza,
      esEmpaque: op.esEmpaque,
      ct: op.ct,
      tiempoSeg: op.tiempoSeg,
    },
    cantidad: a.cantidad,
    tallas: a.tallas,
    esMaestroExterno: a.esMaestroExterno,
    diferencial: a.diferencial,
    tarifaEfectiva: a.tarifaEfectiva,
    total: a.total,
    bloqueada:
      (seGanaPorFecha(turno, op.esEmpaque) && liquidado(a.fecha!)) ||
      (!op.esEmpaque && c.estado === 'cerrado'),
  };
}

/** Anotación del cuaderno editable: existe, es del cuaderno y su corte/mes lo permite. */
async function anotacionEditable(id: string) {
  const a = await cuadernoRepository.anotacion(id);
  if (!a || a.turno == null || a.fecha == null) {
    throw new AppError('NO_ENCONTRADO', 'Anotación del cuaderno no encontrada', 404);
  }
  const op = a.corteOperacion;
  exigirCorteParaAnotar(op);
  if (seGanaPorFecha(a.turno, op.esEmpaque)) {
    await exigirFechaSinLiquidar(a.fecha, 'cambiar lo anotado');
  }
  return a;
}

export const cuadernoService = {
  async dia(fecha: string): Promise<CuadernoDiaDTO> {
    const [anotaciones, config, liquidado] = await Promise.all([
      cuadernoRepository.delDia(diaADate(fecha)),
      cuadernoRepository.configuracion(),
      predicadoLiquidado(),
    ]);
    return {
      fecha,
      extraNoche: config?.extraNoche ?? 10,
      anotaciones: anotaciones.map((a) => aDTO(a, liquidado)),
    };
  },

  async crear(input: CrearAnotacionInput): Promise<CuadernoDiaDTO> {
    if (input.fecha > hoyEnBolivia()) {
      throw new AppError('VALIDACION', 'No se anota un día que todavía no llegó', 400);
    }
    const op = await cuadernoRepository.operacion(input.corteOperacionId);
    if (!op) throw new AppError('NO_ENCONTRADO', 'Operación del corte no encontrada', 404);
    exigirCorteParaAnotar(op);
    await exigirOperariosHabilitados([input.operarioId], ROLES_COSTURA, 'anotarse en el cuaderno');
    const fecha = diaADate(input.fecha);
    if (seGanaPorFecha(input.turno, op.esEmpaque)) await exigirFechaSinLiquidar(fecha, 'anotar');

    const tallas = [...input.tallas].sort((x, y) => x - y);
    validarOperacion(op, op.asignaciones, { ...input, tallas });

    const config = await cuadernoRepository.configuracion();
    // noche: CT + extra por pieza; maestro externo: + su diferencial. Se guarda
    // en la fila: cambiar Configuración no toca lo ya anotado.
    const diferencial =
      (input.esMaestroExterno ? (config?.diferencialMaestroExterno ?? 10) : 0) +
      (input.turno === 'noche' ? (config?.extraNoche ?? 10) : 0);
    const tarifa = tarifaEfectiva(op.ct, diferencial);
    await cuadernoRepository.crear(
      {
        corteOperacionId: op.id,
        operarioId: input.operarioId,
        cantidad: input.cantidad,
        esMaestroExterno: input.esMaestroExterno,
        diferencial,
        tarifaEfectiva: tarifa,
        total: totalAsignacion(input.cantidad, tarifa),
        tallas,
        fecha,
        turno: input.turno,
      },
      estadoCon(op, [...op.asignaciones.map((a) => a.cantidad), input.cantidad]),
    );
    return this.dia(input.fecha);
  },

  async editar(id: string, input: EditarAnotacionInput): Promise<CuadernoDiaDTO> {
    const a = await anotacionEditable(id);
    const op = a.corteOperacion;
    const otras = op.asignaciones.filter((x) => x.id !== id);
    const tallas = [...input.tallas].sort((x, y) => x - y);
    validarOperacion(op, otras, { operarioId: a.operarioId, cantidad: input.cantidad, tallas });
    await cuadernoRepository.editar(
      id,
      { cantidad: input.cantidad, tallas, total: totalAsignacion(input.cantidad, a.tarifaEfectiva) },
      op.id,
      estadoCon(op, [...otras.map((x) => x.cantidad), input.cantidad]),
    );
    return this.dia(dateADia(a.fecha!));
  },

  /** Rendimiento de la semana (lunes a sábado; el domingo solo si tuvo algo)
   *  de quien tenga algo anotado en el cuaderno. Solo informativo. */
  async rendimiento(fecha: string): Promise<RendimientoSemanaDTO> {
    const lunes = lunesDe(fecha);
    const desde = diaADate(lunes);
    const anotaciones = await cuadernoRepository.entre(desde, new Date(desde.getTime() + 7 * DIA_MS));
    const domingo = sumarDias(lunes, 6);
    const dias = Array.from({ length: 6 }, (_, i) => sumarDias(lunes, i));
    if (anotaciones.some((a) => dateADia(a.fecha!) === domingo)) dias.push(domingo);

    const porOperario = new Map<string, AnotacionConDetalle[]>();
    for (const a of anotaciones) porOperario.set(a.operarioId, [...(porOperario.get(a.operarioId) ?? []), a]);

    const operarios: RendimientoOperarioDTO[] = [...porOperario.values()].map((lista) => {
      const del = (f: string, t: 'dia' | 'noche') =>
        celda(lista.filter((a) => dateADia(a.fecha!) === f && a.turno === t));
      const diasDTO = dias.map((f) => ({ fecha: f, dia: del(f, 'dia'), noche: del(f, 'noche') }));
      const semanaDia = celda(lista.filter((a) => a.turno === 'dia'));
      const diasConTrabajo = diasDTO.filter((d) => d.dia.piezas > 0).length;
      return {
        operario: { id: lista[0].operario.id, nombre: lista[0].operario.nombre },
        dias: diasDTO,
        semana: { dia: semanaDia, noche: celda(lista.filter((a) => a.turno === 'noche')) },
        diasConTrabajo,
        rendimiento:
          diasConTrabajo > 0 && semanaDia.minutos > 0
            ? semanaDia.minutos / (diasConTrabajo * MINUTOS_JORNADA)
            : null,
        detalle: lista.map((a) => ({
          fecha: dateADia(a.fecha!),
          turno: a.turno!,
          corteId: a.corteOperacion.corte.id,
          corteCodigo: textoCodigoCorte(a.corteOperacion.corte.codigo, a.corteOperacion.corte.subcodigo),
          grupo: a.corteOperacion.grupo,
          proceso: a.corteOperacion.proceso,
          pieza: a.corteOperacion.pieza,
          esEmpaque: a.corteOperacion.esEmpaque,
          cantidad: a.cantidad,
          tiempoSeg: a.corteOperacion.tiempoSeg,
          total: a.total,
        })),
      };
    });
    operarios.sort((x, y) => x.operario.nombre.localeCompare(y.operario.nombre, 'es'));

    // avance de cada corte: piezas por operación y por día, en el orden del corte
    type FilaOp = RendimientoCorteDTO['operaciones'][number] & { orden: number };
    const cortes = new Map<string, { dto: Omit<RendimientoCorteDTO, 'operaciones'>; ops: Map<string, FilaOp> }>();
    for (const a of anotaciones) {
      const op = a.corteOperacion;
      const c = op.corte;
      const corte = cortes.get(c.id) ?? {
        dto: { corteId: c.id, codigo: textoCodigoCorte(c.codigo, c.subcodigo), modeloNombre: c.version.modelo.nombre },
        ops: new Map<string, FilaOp>(),
      };
      const fila = corte.ops.get(op.id) ?? {
        grupo: op.grupo,
        proceso: op.proceso,
        pieza: op.pieza,
        porDia: {},
        total: 0,
        orden: op.orden,
      };
      const f = dateADia(a.fecha!);
      fila.porDia[f] = (fila.porDia[f] ?? 0) + a.cantidad;
      fila.total += a.cantidad;
      corte.ops.set(op.id, fila);
      cortes.set(c.id, corte);
    }
    return {
      lunes,
      dias,
      minutosJornada: MINUTOS_JORNADA,
      operarios,
      cortes: [...cortes.values()]
        .map(({ dto, ops }) => ({
          ...dto,
          operaciones: [...ops.values()].sort((x, y) => x.orden - y.orden).map(({ orden: _o, ...o }) => o),
        }))
        .sort((x, y) => x.codigo.localeCompare(y.codigo, 'es', { numeric: true })),
    };
  },

  async borrar(id: string): Promise<CuadernoDiaDTO> {
    const a = await anotacionEditable(id);
    const op = a.corteOperacion;
    const otras = op.asignaciones.filter((x) => x.id !== id);
    await cuadernoRepository.borrar(id, op.id, estadoCon(op, otras.map((x) => x.cantidad)));
    return this.dia(dateADia(a.fecha!));
  },
};
