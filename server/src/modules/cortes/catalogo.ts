// Cortes del catálogo de producción (docs/PLAN_CORTES_CATALOGO.md): registra en
// el sistema los cortes que el dueño anotó en su catálogo local
// (`C:\CATALOGO PRODUCCION\_CORTES\corte NN.json`), con su mismo número.
//
// Reglas del dueño (2026-10-24):
//  - Los ya terminados se registran como HISTÓRICOS: cerrados, sin asignaciones
//    ni servicio de corte, no generan ningún pago (ya se pagaron por Excel).
//  - Los que siguen en producción se registran como cortes NORMALES (abiertos),
//    para asignar operarios y pagar desde el sistema.
//  - El modelo sale de la FICHA de costo con el código del modelo del catálogo,
//    vinculada a un modelo de Taller · Pagos (los modelos los carga el dueño).
//  - Se copia: fecha, curva por talla, tela, tizado, rollos y dónde está. NO se
//    copia quién tendió/cortó ni los envíos (generan pagos: van a mano).
import type { PasoCorte } from '@prisma/client';
import { leerCodigoCorte, textoCodigoCorte } from '@taller/shared';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errors.js';
import { cortesService } from './service.js';

/** Lo que se usa de un `corte NN.json` del catálogo (todo viene como texto). */
export interface CorteCatalogoJson {
  numero: string;
  fecha?: string;
  modeloCodigo?: string;
  curva?: Record<string, string>;
  tela?: { proveedor?: string; color?: string; ancho?: string };
  tizado?: { largo?: string; pcapa?: string };
  rollos?: { n?: string; metros?: string }[];
  empalme?: { traslape?: string; minimo?: string };
  etapas?: { etapa?: string; fecha?: string }[];
  envios?: Record<string, string>;
}

export interface CorteCatalogo {
  codigo: number;
  subcodigo: number;
  fecha: string; // aaaa-mm-dd
  modeloCodigo: string;
  tallas: number[];
  cortePorTalla: number[];
  tela: string;
  anchoCm: number;
  trazadoCm: number;
  prendasPorCapa: number | null;
  rollosCm: number[];
  traslapeCm: number;
  retazoMinimoCm: number;
  paso: PasoCorte;
  pasoDesde: string; // aaaa-mm-dd: desde cuándo está ahí
}

const numero = (s: string | undefined) => {
  const n = Number(String(s ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Ancho de la tela: el catálogo lo anota en metros ("1.9") o en cm ("180"). */
export const anchoACm = (s: string | undefined) => {
  const n = numero(s);
  return Math.round(n < 10 ? n * 100 : n);
};

/** Etapa o envío del catálogo → dónde está el corte. Bordado no tiene lugar
 *  propio: no cambia el paso (queda el anterior). */
function pasoDeEtapa(nombre: string): PasoCorte | null {
  const e = nombre
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z]/g, '');
  if (e.startsWith('cortad') || e.startsWith('corte')) return 'mesa';
  if (e.startsWith('costura')) return 'costura';
  if (e.startsWith('lava')) return 'lavanderia';
  if (e.startsWith('empaq')) return 'empaque';
  if (e.startsWith('deposit') || e.startsWith('termin')) return 'deposito';
  return null;
}

/** Lee un corte del catálogo; error claro si le falta algo indispensable. */
export function leerCorteCatalogo(j: CorteCatalogoJson): CorteCatalogo {
  const cod = leerCodigoCorte(String(j.numero ?? ''));
  if (!cod) throw new AppError('VALIDACION', `Número de corte inválido: "${j.numero}"`, 400);
  const nombre = `corte ${j.numero}`;
  if (!j.fecha || !DIA.test(j.fecha)) throw new AppError('VALIDACION', `${nombre}: falta la fecha`, 400);
  if (!j.modeloCodigo) throw new AppError('VALIDACION', `${nombre}: falta el código del modelo`, 400);

  const curva = Object.entries(j.curva ?? {})
    .map(([t, c]) => ({ talla: Number(t), cant: Math.round(numero(c)) }))
    .filter((x) => Number.isInteger(x.talla) && x.cant > 0)
    .sort((a, b) => a.talla - b.talla);
  if (curva.length === 0) throw new AppError('VALIDACION', `${nombre}: la curva está vacía`, 400);

  // dónde está: la etapa o envío más reciente que tenga lugar (por fecha)
  const hitos = [
    ...(j.etapas ?? []).map((e) => ({ nombre: e.etapa ?? '', fecha: e.fecha ?? '' })),
    ...Object.entries(j.envios ?? {}).map(([servicio, fecha]) => ({ nombre: servicio, fecha })),
  ]
    .filter((h) => DIA.test(h.fecha))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  let paso: PasoCorte = 'mesa';
  let pasoDesde = j.fecha;
  for (const h of hitos) {
    const p = pasoDeEtapa(h.nombre);
    if (p) {
      paso = p;
      pasoDesde = h.fecha;
    }
  }

  const tela = [j.tela?.proveedor, j.tela?.color].map((x) => (x ?? '').trim()).filter(Boolean).join(' ');
  return {
    codigo: cod.codigo,
    subcodigo: cod.subcodigo,
    fecha: j.fecha,
    modeloCodigo: String(j.modeloCodigo).trim(),
    tallas: curva.map((x) => x.talla),
    cortePorTalla: curva.map((x) => x.cant),
    tela: (tela || 'SIN DATO').toUpperCase().slice(0, 60),
    anchoCm: Math.max(1, anchoACm(j.tela?.ancho)),
    trazadoCm: Math.max(1, Math.round(numero(j.tizado?.largo) * 100)),
    prendasPorCapa: Math.round(numero(j.tizado?.pcapa)) || null,
    rollosCm: (j.rollos ?? []).map((r) => Math.round(numero(r.metros) * 100)).filter((cm) => cm > 0),
    traslapeCm: Math.round(numero(j.empalme?.traslape) * 100),
    retazoMinimoCm: Math.round(numero(j.empalme?.minimo) * 100),
    paso,
    pasoDesde,
  };
}

// Mediodía en Bolivia (UTC−4) para que la fecha no cambie de día.
const aFecha = (dia: string) => new Date(`${dia}T16:00:00.000Z`);

export type ResultadoImportacion =
  | { numero: string; resultado: 'registrado'; historico: boolean; corteId: string }
  | { numero: string; resultado: 'ya_existe' | 'sin_modelo'; motivo: string };

/** Registra un corte del catálogo. Si ya existe uno con ese número, no lo toca. */
export async function importarCorteCatalogo(
  j: CorteCatalogoJson,
  opciones: { historico: boolean },
): Promise<ResultadoImportacion> {
  const c = leerCorteCatalogo(j);
  const numeroTexto = textoCodigoCorte(c.codigo, c.subcodigo);

  const existente = await prisma.corte.findUnique({
    where: { codigo_subcodigo: { codigo: c.codigo, subcodigo: c.subcodigo } },
    select: { id: true },
  });
  if (existente) {
    return { numero: numeroTexto, resultado: 'ya_existe', motivo: `Ya existe el corte COD ${numeroTexto}` };
  }

  // el modelo: el de la ficha del catálogo (la vinculada más reciente), última versión
  const ficha = await prisma.fichaCosto.findFirst({
    where: { codigo: c.modeloCodigo, modeloId: { not: null } },
    orderBy: { actualizadoEn: 'desc' },
    select: { modeloId: true },
  });
  const version = ficha?.modeloId
    ? await prisma.modeloVersion.findFirst({
        where: { modeloId: ficha.modeloId },
        orderBy: { numeroVersion: 'desc' },
        select: { id: true },
      })
    : null;
  if (!version) {
    return {
      numero: numeroTexto,
      resultado: 'sin_modelo',
      motivo: `La ficha ${c.modeloCodigo} no está vinculada a un modelo (Costos → Fichas)`,
    };
  }

  const creado = await cortesService.crear({
    modeloVersionId: version.id,
    codigo: c.codigo,
    subcodigo: c.subcodigo,
    tallas: c.tallas,
    cortePorTalla: c.cortePorTalla,
    plusPorTalla: c.tallas.map(() => 0),
    tela: c.tela,
    anchoCm: c.anchoCm,
    trazadoCm: c.trazadoCm,
    prendasPorCapa: c.prendasPorCapa,
    // histórico: sin servicio de corte (ya se pagó); en producción, interno
    esInterno: !opciones.historico,
  });
  await cortesService.abrir(creado.id); // snapshot de las operaciones del modelo

  await prisma.corte.update({
    where: { id: creado.id },
    data: {
      fechaInicio: aFecha(c.fecha),
      ...(c.rollosCm.length > 0
        ? { rollosCm: c.rollosCm, traslapeCm: c.traslapeCm, retazoMinimoCm: c.retazoMinimoCm }
        : {}),
      ...(opciones.historico
        ? {
            // terminado y pagado fuera: cerrado, en depósito, sin asignaciones
            historico: true,
            estado: 'cerrado',
            fechaCierre: aFecha(c.pasoDesde),
            paso: 'deposito',
            pasoDesde: aFecha(c.pasoDesde),
          }
        : { paso: c.paso, pasoDesde: aFecha(c.pasoDesde) }),
    },
  });
  return { numero: numeroTexto, resultado: 'registrado', historico: opciones.historico, corteId: creado.id };
}
