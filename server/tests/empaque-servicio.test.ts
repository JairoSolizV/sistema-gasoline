// Empaque como servicio (pedido del dueño 2026-12-03): se hace después de que
// vuelve de lavandería, así que NO frena el cierre del corte; se carga aunque
// el corte esté cerrado y cada asignación se gana en SU fecha (como lavandería
// o el servicio de corte), nunca en un mes ya liquidado. Usa 2033 para no
// cruzarse con otros tests.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import type { ConsolidadoDTO, RendicionDTO } from '@taller/shared';
import { crearApp } from '../src/app.js';
import { prisma } from './helpers/db.js';
import { datosCorte } from './helpers/corte.js';
import { datosOperario } from './helpers/operario.js';
import { filaDe } from './helpers/cuentas.js';

const app = crearApp();
const ids: Record<string, string> = {};
let corte: { id: string; operaciones: { id: string; esEmpaque: boolean }[] };

async function limpiar() {
  const filtroModelo = { modelo: { nombre: { startsWith: 'TEST MODELO EMPSV' } } };
  const cortes = await prisma.corte.findMany({ where: { version: filtroModelo }, select: { id: true } });
  const corteIds = cortes.map((c) => c.id);
  await prisma.asignacion.deleteMany({ where: { corteOperacion: { corteId: { in: corteIds } } } });
  await prisma.corteOperacion.deleteMany({ where: { corteId: { in: corteIds } } });
  await prisma.corte.deleteMany({ where: { id: { in: corteIds } } });
  await prisma.operacion.deleteMany({ where: { version: filtroModelo } });
  await prisma.modeloVersion.deleteMany({ where: filtroModelo });
  await prisma.modelo.deleteMany({ where: { nombre: { startsWith: 'TEST MODELO EMPSV' } } });
  await prisma.operario.deleteMany({ where: { nombre: { startsWith: 'TEST EMPSV' } } });
}

const consolidado = async (mes: number) =>
  (await request(app).get(`/api/v1/liquidacion?anio=2033&mes=${mes}`)).body.data as ConsolidadoDTO;
const asignar = (opId: string, asignaciones: object[]) =>
  request(app).put(`/api/v1/cortes/${corte.id}/operaciones/${opId}/asignaciones`).send({ asignaciones });

beforeAll(async () => {
  await limpiar();
  for (const [clave, roles] of [
    ['COS', ['costurero']],
    ['EMP', ['empacador']],
  ] as const) {
    const res = await request(app)
      .post('/api/v1/operarios')
      .send({ nombre: `TEST EMPSV ${clave}`, ...datosOperario({ roles: [...roles] }) });
    expect(res.status).toBe(201);
    ids[clave] = res.body.data.id;
  }
  const v = await request(app)
    .post('/api/v1/modelos')
    .send({
      nombre: 'TEST MODELO EMPSV',
      operaciones: [
        { grupo: 'G', n: '1', equipo: 'recta', proceso: 'pinza', pieza: null, ct: 20 },
        { grupo: 'EMPAQUE', n: '1', equipo: 'empaque', proceso: 'boton', pieza: null, ct: 10, esEmpaque: true },
      ],
    });
  const creado = await request(app)
    .post('/api/v1/cortes')
    .send({ ...(await datosCorte()), modeloVersionId: v.body.data.id, tallas: [1], cortePorTalla: [100] });
  corte = (await request(app).post(`/api/v1/cortes/${creado.body.data.id}/abrir`)).body.data;
});

afterAll(async () => {
  await limpiar();
  await prisma.$disconnect();
});

describe('empaque como servicio, después de lavandería', () => {
  test('el corte se cierra solo con la costura (el empaque sin asignar no lo frena)', async () => {
    await asignar(corte.operaciones[0].id, [{ operarioId: ids.COS, cantidad: 100 }]);
    const cierre = await request(app)
      .post(`/api/v1/cortes/${corte.id}/cerrar`)
      .send({ fechaCierre: '2033-04-10T12:00:00.000Z' });
    expect(cierre.status).toBe(200);
    expect(cierre.body.data.estado).toBe('cerrado');
  });

  test('con el corte cerrado se carga el empaque, pero no la costura', async () => {
    const emp = await asignar(corte.operaciones[1].id, [{ operarioId: ids.EMP, cantidad: 100, fecha: '2033-05-06' }]);
    expect(emp.status).toBe(200);
    const asig = emp.body.data.operaciones[1].asignaciones[0];
    expect(asig).toMatchObject({ fecha: '2033-05-06', total: 1000 });

    const costura = await asignar(corte.operaciones[0].id, [{ operarioId: ids.COS, cantidad: 100 }]);
    expect(costura.status).toBe(409);
  });

  test('la costura se gana al cerrar (abril) y el empaque en su fecha (mayo), cada uno en su cuenta', async () => {
    const abril = await consolidado(4);
    expect(filaDe(abril, ids.COS, 'operaciones').ganado).toBe(2000);
    expect(filaDe(abril, ids.EMP, 'empaque')).toBeUndefined();
    const mayo = await consolidado(5);
    expect(filaDe(mayo, ids.EMP, 'empaque').ganado).toBe(1000);
    expect(filaDe(mayo, ids.COS, 'operaciones')).toBeUndefined();

    const r = (await request(app).get(`/api/v1/rendicion/${ids.EMP}?anio=2033&mes=5`)).body.data as RendicionDTO;
    expect(r.empaque[0].operaciones[0]).toMatchObject({ proceso: 'boton', fecha: '2033-05-06', total: 1000 });
  });

  test('el empaque de un mes liquidado no se cambia ni se carga en ese mes', async () => {
    const periodo = await prisma.periodo.create({
      data: { anio: 2033, mes: 5, estado: 'cerrado', fechaCierre: new Date('2033-06-01T12:00:00Z') },
    });
    try {
      const op = corte.operaciones[1].id;
      // quitarlo o cambiarle la cantidad: no
      const cambiar = await asignar(op, [{ operarioId: ids.EMP, cantidad: 90, fecha: '2033-05-06' }]);
      expect(cambiar.status).toBe(409);
      expect(cambiar.body.error.code).toBe('MES_LIQUIDADO');
      // dejarlo igual y sumar otro en junio: sí
      const sumar = await asignar(op, [
        { operarioId: ids.EMP, cantidad: 100, fecha: '2033-05-06' },
        { operarioId: ids.COS, cantidad: 1, fecha: '2033-06-02' },
      ]);
      expect(sumar.status).toBe(200);
      // uno nuevo con fecha en el mes liquidado: no
      const enMayo = await asignar(op, [
        { operarioId: ids.EMP, cantidad: 100, fecha: '2033-05-06' },
        { operarioId: ids.COS, cantidad: 1, fecha: '2033-05-20' },
      ]);
      expect(enMayo.status).toBe(409);
    } finally {
      await prisma.periodo.delete({ where: { id: periodo.id } });
    }
  });
});
