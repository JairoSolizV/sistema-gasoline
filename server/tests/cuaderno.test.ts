// Cuaderno diario de mano de obra (docs/PLAN_CUADERNO_DIARIO.md): cada
// anotación es una asignación del corte con día y turno. El cuaderno arma el
// corte; la costura de día se gana al cerrarlo y la NOCHE (CT + extra) en su
// fecha, en la cuenta Turno noche. Usa marzo de 2021 (días ya pasados: no se
// anota el futuro) para no cruzarse con otros tests.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import type { ConsolidadoDTO, CorteDetalleDTO, CuadernoDiaDTO, RendicionDTO, RendimientoSemanaDTO } from '@taller/shared';
import { crearApp } from '../src/app.js';
import { prisma } from './helpers/db.js';
import { datosCorte } from './helpers/corte.js';
import { datosOperario } from './helpers/operario.js';
import { filaDe } from './helpers/cuentas.js';

const app = crearApp();
const ids: Record<string, string> = {};
let corte: CorteDetalleDTO;
let opA: string; // pinza, ct 20
let opB: string; // cierre, ct 30
let opC: string; // bolsillo, ct 5

async function limpiar() {
  const filtroModelo = { modelo: { nombre: { startsWith: 'TEST MODELO CUAD' } } };
  const cortes = await prisma.corte.findMany({ where: { version: filtroModelo }, select: { id: true } });
  const corteIds = cortes.map((c) => c.id);
  await prisma.asignacion.deleteMany({ where: { corteOperacion: { corteId: { in: corteIds } } } });
  await prisma.corteOperacion.deleteMany({ where: { corteId: { in: corteIds } } });
  await prisma.corte.deleteMany({ where: { id: { in: corteIds } } });
  await prisma.operacion.deleteMany({ where: { version: filtroModelo } });
  await prisma.modeloVersion.deleteMany({ where: filtroModelo });
  await prisma.modelo.deleteMany({ where: { nombre: { startsWith: 'TEST MODELO CUAD' } } });
  await prisma.operario.deleteMany({ where: { nombre: { startsWith: 'TEST CUAD' } } });
}

const anotar = (datos: object) => request(app).post('/api/v1/cuaderno').send(datos);
const dia = async (fecha: string) =>
  (await request(app).get(`/api/v1/cuaderno?fecha=${fecha}`)).body.data as CuadernoDiaDTO;
const detalle = async () => (await request(app).get(`/api/v1/cortes/${corte.id}`)).body.data as CorteDetalleDTO;
const consolidado = async (mes: number) =>
  (await request(app).get(`/api/v1/liquidacion?anio=2021&mes=${mes}`)).body.data as ConsolidadoDTO;
const op = (d: CorteDetalleDTO, id: string) => d.operaciones.find((o) => o.id === id)!;

beforeAll(async () => {
  await limpiar();
  for (const n of [1, 2, 3, 4, 5]) {
    const res = await request(app)
      .post('/api/v1/operarios')
      .send({ nombre: `TEST CUAD ${n}`, ...datosOperario({ roles: ['costurero'] }) });
    expect(res.status).toBe(201);
    ids[n] = res.body.data.id;
  }
  const v = await request(app)
    .post('/api/v1/modelos')
    .send({
      nombre: 'TEST MODELO CUAD',
      operaciones: [
        { grupo: 'A', n: '1', equipo: 'recta', proceso: 'pinza', pieza: null, ct: 20 },
        { grupo: 'B', n: '1', equipo: 'recta', proceso: 'cierre', pieza: null, ct: 30 },
        { grupo: 'C', n: '1', equipo: 'plana', proceso: 'bolsillo', pieza: null, ct: 5 },
      ],
    });
  const creado = await request(app)
    .post('/api/v1/cortes')
    .send({ ...(await datosCorte()), modeloVersionId: v.body.data.id, tallas: [38, 40], cortePorTalla: [60, 40] });
  corte = (await request(app).post(`/api/v1/cortes/${creado.body.data.id}/abrir`)).body.data;
  [opA, opB, opC] = corte.operaciones.map((o) => o.id);
});

afterAll(async () => {
  await limpiar();
  await prisma.$disconnect();
});

describe('cuaderno diario', () => {
  test('lo anotado día a día arma la asignación del corte', async () => {
    const r1 = await anotar({ fecha: '2021-03-01', turno: 'dia', operarioId: ids[1], corteOperacionId: opA, cantidad: 60, tallas: [38] });
    expect(r1.status).toBe(201);
    expect((r1.body.data as CuadernoDiaDTO).anotaciones[0]).toMatchObject({
      turno: 'dia',
      cantidad: 60,
      tallas: [38],
      total: 1200,
      bloqueada: false,
    });
    const r2 = await anotar({ fecha: '2021-03-02', turno: 'dia', operarioId: ids[1], corteOperacionId: opA, cantidad: 40 });
    expect(r2.status).toBe(201);

    const a = op(await detalle(), opA);
    expect(a.estado).toBe('asignada');
    expect(a.asignaciones.map((x) => [x.cantidad, x.fecha, x.turno])).toEqual([
      [60, '2021-03-01', 'dia'],
      [40, '2021-03-02', 'dia'],
    ]);
  });

  test('no deja pasarse de la cantidad del corte ni anotar el futuro', async () => {
    const pasarse = await anotar({ fecha: '2021-03-02', turno: 'dia', operarioId: ids[2], corteOperacionId: opA, cantidad: 1 });
    expect(pasarse.status).toBe(409);
    expect(pasarse.body.error.code).toBe('EXCEDE_CANTIDAD');

    const futuro = await anotar({ fecha: '2099-01-01', turno: 'dia', operarioId: ids[2], corteOperacionId: opB, cantidad: 1 });
    expect(futuro.status).toBe(400);
  });

  test('una talla es de un solo operario y la cantidad son sus prendas', async () => {
    const mal = await anotar({ fecha: '2021-03-02', turno: 'dia', operarioId: ids[2], corteOperacionId: opC, cantidad: 30, tallas: [40] });
    expect(mal.status).toBe(400); // la talla 40 son 40 prendas
    const ok = await anotar({ fecha: '2021-03-02', turno: 'dia', operarioId: ids[2], corteOperacionId: opC, cantidad: 40, tallas: [40] });
    expect(ok.status).toBe(201);
    const repetida = await anotar({ fecha: '2021-03-03', turno: 'dia', operarioId: ids[3], corteOperacionId: opC, cantidad: 40, tallas: [40] });
    expect(repetida.status).toBe(400);
  });

  test('máximo 4 operarios distintos por operación (un mismo operario puede anotarse varios días)', async () => {
    for (const n of [3, 4]) {
      const r = await anotar({ fecha: '2021-03-03', turno: 'dia', operarioId: ids[n], corteOperacionId: opC, cantidad: 25 });
      expect(r.status).toBe(201);
    }
    const otraVez = await anotar({ fecha: '2021-03-04', turno: 'dia', operarioId: ids[2], corteOperacionId: opC, cantidad: 5 });
    expect(otraVez.status).toBe(201); // ids[2] ya estaba: siguen siendo 3
    const cuarto = await anotar({ fecha: '2021-03-04', turno: 'dia', operarioId: ids[1], corteOperacionId: opC, cantidad: 5 });
    expect(cuarto.status).toBe(201);
    const quinto = await anotar({ fecha: '2021-03-04', turno: 'dia', operarioId: ids[5], corteOperacionId: opC, cantidad: 5 });
    expect(quinto.status).toBe(409);
  });

  test('la noche se paga CT + extra y se gana en su fecha, en la cuenta Turno noche', async () => {
    const r = await anotar({ fecha: '2021-03-02', turno: 'noche', operarioId: ids[2], corteOperacionId: opB, cantidad: 50 });
    expect(r.status).toBe(201);
    const noche = (r.body.data as CuadernoDiaDTO).anotaciones.find((x) => x.turno === 'noche')!;
    expect(noche).toMatchObject({ diferencial: 10, tarifaEfectiva: 40, total: 2000 });

    // el corte sigue abierto: la noche ya se ganó; la costura de día todavía no
    const marzo = await consolidado(3);
    expect(filaDe(marzo, ids[2], 'turno_noche').ganado).toBe(2000);
    expect(filaDe(marzo, ids[2], 'operaciones')).toBeUndefined();
    expect(filaDe(marzo, ids[1], 'operaciones')).toBeUndefined();

    const rend = (await request(app).get(`/api/v1/rendicion/${ids[2]}?anio=2021&mes=3`)).body.data as RendicionDTO;
    expect(rend.turnoNoche[0].operaciones[0]).toMatchObject({ proceso: 'cierre', fecha: '2021-03-02', turno: 'noche', total: 2000 });
    expect(rend.cortes).toEqual([]);
  });

  test('el extra de noche sale de Configuración y queda guardado en la fila', async () => {
    await request(app).patch('/api/v1/configuracion').send({ extraNoche: 25 });
    try {
      const r = await anotar({ fecha: '2021-03-03', turno: 'noche', operarioId: ids[2], corteOperacionId: opB, cantidad: 10 });
      expect(r.status).toBe(201);
      const nueva = (r.body.data as CuadernoDiaDTO).anotaciones.find((x) => x.turno === 'noche')!;
      expect(nueva).toMatchObject({ diferencial: 25, total: 550 });
    } finally {
      await request(app).patch('/api/v1/configuracion').send({ extraNoche: 10 });
    }
    // la de la noche anterior no cambió
    const antes = (await dia('2021-03-02')).anotaciones.find((x) => x.turno === 'noche')!;
    expect(antes.total).toBe(2000);
  });

  test('el corte no pisa lo del cuaderno: guarda sus filas aparte y no asigna el grupo entero', async () => {
    const put = await request(app)
      .put(`/api/v1/cortes/${corte.id}/operaciones/${opB}/asignaciones`)
      .send({ asignaciones: [{ operarioId: ids[3], cantidad: 40 }] });
    expect(put.status).toBe(200);
    const b = op(put.body.data, opB);
    expect(b.estado).toBe('asignada'); // 50 + 10 del cuaderno + 40 del corte
    expect(b.asignaciones).toHaveLength(3);

    const grupo = await request(app)
      .post(`/api/v1/cortes/${corte.id}/asignar-grupo`)
      .send({ grupo: 'B', operarioId: ids[4] });
    expect(grupo.status).toBe(409);
  });

  test('corregir y borrar una anotación; con el corte cerrado la costura ya no se toca', async () => {
    const d = await dia('2021-03-04');
    const delCuarto = d.anotaciones.find((x) => x.operario.id === ids[1])!;
    const editada = await request(app).patch(`/api/v1/cuaderno/${delCuarto.id}`).send({ cantidad: 4 });
    expect(editada.status).toBe(200);
    expect(op(await detalle(), opC).estado).toBe('parcial');
    const borrada = await request(app).delete(`/api/v1/cuaderno/${delCuarto.id}`);
    expect(borrada.status).toBe(200);
    await anotar({ fecha: '2021-03-04', turno: 'dia', operarioId: ids[1], corteOperacionId: opC, cantidad: 5 });
    expect(op(await detalle(), opC).estado).toBe('asignada');

    const cierre = await request(app).post(`/api/v1/cortes/${corte.id}/cerrar`).send({ fechaCierre: '2021-04-05T12:00:00.000Z' });
    expect(cierre.status).toBe(200);
    const cerrada = (await dia('2021-03-01')).anotaciones[0];
    expect(cerrada.bloqueada).toBe(true);
    expect((await request(app).delete(`/api/v1/cuaderno/${cerrada.id}`)).status).toBe(409);

    // la costura (de día y la cargada en el corte) se gana al cerrar, en abril
    const abril = await consolidado(4);
    expect(filaDe(abril, ids[1], 'operaciones').ganado).toBe(100 * 20 + 5 * 5);
    expect(filaDe(abril, ids[2], 'operaciones').ganado).toBe(45 * 5); // la noche no entra acá
    expect(filaDe(abril, ids[2], 'turno_noche')).toBeUndefined();
  });

  test('rendimiento de la semana: piezas, plata y minutos estándar por día y turno', async () => {
    // pinza: 60 s por prenda (el tiempo se congela en el corte)
    await prisma.corteOperacion.update({ where: { id: opA }, data: { tiempoSeg: 60 } });
    const res = await request(app).get('/api/v1/cuaderno/rendimiento?fecha=2021-03-03');
    expect(res.status).toBe(200);
    const r = res.body.data as RendimientoSemanaDTO;
    expect(r.lunes).toBe('2021-03-01');
    expect(r.dias).toEqual(['2021-03-01', '2021-03-02', '2021-03-03', '2021-03-04', '2021-03-05', '2021-03-06']);

    const uno = r.operarios.find((o) => o.operario.id === ids[1])!;
    expect(uno.dias[0].dia).toEqual({ piezas: 60, total: 1200, minutos: 60, sinTiempo: 0 });
    expect(uno.dias[3].dia).toMatchObject({ piezas: 5, minutos: 0, sinTiempo: 5 }); // bolsillo sin tiempo
    expect(uno.diasConTrabajo).toBe(3);
    expect(uno.rendimiento).toBeCloseTo(100 / (3 * 540));
    expect(uno.detalle.map((d) => [d.fecha, d.proceso, d.cantidad])).toEqual([
      ['2021-03-01', 'pinza', 60],
      ['2021-03-02', 'pinza', 40],
      ['2021-03-04', 'bolsillo', 5],
    ]);

    const dos = r.operarios.find((o) => o.operario.id === ids[2])!;
    expect(dos.semana.noche).toMatchObject({ piezas: 60, total: 2000 + 550 });

    const delCorte = r.cortes.find((c) => c.corteId === corte.id)!;
    expect(delCorte.operaciones.map((o) => [o.proceso, o.total])).toEqual([
      ['pinza', 100],
      ['cierre', 60],
      ['bolsillo', 100],
    ]);
    expect(delCorte.operaciones[0].porDia).toEqual({ '2021-03-01': 60, '2021-03-02': 40 });
  });

  test('la noche de un mes liquidado no se cambia ni se anota en ese mes', async () => {
    const periodo = await prisma.periodo.create({
      data: { anio: 2021, mes: 3, estado: 'cerrado', fechaCierre: new Date('2021-04-01T12:00:00Z') },
    });
    try {
      const v = await request(app)
        .post('/api/v1/modelos')
        .send({ nombre: 'TEST MODELO CUAD 2', operaciones: [{ grupo: 'A', n: '1', equipo: 'recta', proceso: 'pinza', pieza: null, ct: 20 }] });
      const creado = await request(app)
        .post('/api/v1/cortes')
        .send({ ...(await datosCorte()), modeloVersionId: v.body.data.id, tallas: [38], cortePorTalla: [10] });
      const otro = (await request(app).post(`/api/v1/cortes/${creado.body.data.id}/abrir`)).body.data as CorteDetalleDTO;
      const enMarzo = await anotar({ fecha: '2021-03-20', turno: 'noche', operarioId: ids[5], corteOperacionId: otro.operaciones[0].id, cantidad: 1 });
      expect(enMarzo.status).toBe(409);
      expect(enMarzo.body.error.code).toBe('MES_LIQUIDADO');
      const enAbril = await anotar({ fecha: '2021-04-02', turno: 'noche', operarioId: ids[5], corteOperacionId: otro.operaciones[0].id, cantidad: 1 });
      expect(enAbril.status).toBe(201);
    } finally {
      await prisma.periodo.delete({ where: { id: periodo.id } });
    }
  });
});
