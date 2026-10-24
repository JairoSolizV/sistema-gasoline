// Cortes del catálogo de producción (docs/PLAN_CORTES_CATALOGO.md): leer los
// `corte NN.json`, sub-número (28-1), cortes históricos que no generan pagos y
// cortes normales abiertos para pagar desde el sistema.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import { leerCodigoCorte, textoCodigoCorte, type CorteDetalleDTO } from '@taller/shared';
import { crearApp } from '../src/app.js';
import { prisma } from './helpers/db.js';
import {
  anchoACm,
  importarCorteCatalogo,
  leerCorteCatalogo,
  type CorteCatalogoJson,
} from '../src/modules/cortes/catalogo.js';

const app = crearApp();
const MODELO = 'TEST MODELO CATALOGO';
const ids: Record<string, string> = {};

// como el "corte 31.json" del dueño (recortado)
const corte31: CorteCatalogoJson = {
  numero: '31',
  fecha: '2026-09-25',
  modeloCodigo: '31',
  curva: { '40': '169', '42': '338', '44': '338', '46': '169', '48': '169' },
  tela: { proveedor: 'NANCY', color: 'AZUL', ancho: '1.9' },
  tizado: { largo: '10.12', pcapa: '10' },
  rollos: [
    { n: '1', metros: '129' },
    { n: '2', metros: '147' },
  ],
  etapas: [
    { etapa: 'Costura', fecha: '2026-10-03' },
    { etapa: 'Bordado', fecha: '2026-10-13' },
    { etapa: 'Cortado', fecha: '2026-09-25' },
  ],
  envios: { bordado: '2026-10-02' },
};

async function limpiar() {
  await prisma.fichaCosto.deleteMany({ where: { nombre: { startsWith: 'TEST FICHA CATALOGO' } } });
  const filtroModelo = { modelo: { nombre: MODELO } };
  const cortes = await prisma.corte.findMany({ where: { version: filtroModelo }, select: { id: true } });
  const corteIds = cortes.map((c) => c.id);
  await prisma.envioServicio.deleteMany({ where: { corteId: { in: corteIds } } });
  await prisma.corteOperacion.deleteMany({ where: { corteId: { in: corteIds } } });
  await prisma.corte.deleteMany({ where: { id: { in: corteIds } } });
  await prisma.operacion.deleteMany({ where: { version: filtroModelo } });
  await prisma.modeloVersion.deleteMany({ where: filtroModelo });
  await prisma.modelo.deleteMany({ where: { nombre: MODELO } });
  await prisma.operario.deleteMany({ where: { nombre: { startsWith: 'TEST CAT' } } });
}

const detalle = async (id: string) =>
  (await request(app).get(`/api/v1/cortes/${id}`)).body.data as CorteDetalleDTO;

beforeAll(async () => {
  await limpiar();
  const m = await request(app)
    .post('/api/v1/modelos')
    .send({
      nombre: MODELO,
      operaciones: [
        { grupo: 'G', n: '1', equipo: 'recta', proceso: 'pinza', pieza: null, ct: 20 },
        { grupo: 'G', n: '2', equipo: 'recta', proceso: 'pegado', pieza: null, ct: 30 },
      ],
    });
  ids.MODELO = m.body.data.modeloId;
  // ficha vinculada con el código del catálogo (9731: no choca con datos reales)
  await request(app)
    .post('/api/v1/costos/fichas')
    .send({ codigo: '9731', nombre: 'TEST FICHA CATALOGO', modeloId: ids.MODELO, lineas: [] })
    .expect(201);
  // otra ficha sin vincular
  await request(app)
    .post('/api/v1/costos/fichas')
    .send({ codigo: '9732', nombre: 'TEST FICHA CATALOGO SIN MODELO', lineas: [] })
    .expect(201);
  const lava = await request(app)
    .post('/api/v1/operarios')
    .send({
      nombre: 'TEST CAT LAVA',
      tipo: 'proveedor_externo',
      roles: ['lavanderia'],
      celular: '71234567',
      fechaIngreso: '2026-01-05T12:00:00.000Z',
      tarifaLavanderia: 150,
    });
  ids.LAVA = lava.body.data.id;
});

afterAll(async () => {
  await limpiar();
  await prisma.$disconnect();
});

describe('código del corte con parte', () => {
  test('CAT-1: "28" y "28-1" se leen y se muestran igual', () => {
    expect(leerCodigoCorte('28')).toEqual({ codigo: 28, subcodigo: 0 });
    expect(leerCodigoCorte(' 28-1 ')).toEqual({ codigo: 28, subcodigo: 1 });
    expect(leerCodigoCorte('28-')).toBeNull();
    expect(leerCodigoCorte('abc')).toBeNull();
    expect(textoCodigoCorte(28, 0)).toBe('28');
    expect(textoCodigoCorte(28, 1)).toBe('28-1');
  });
});

describe('leer el JSON del catálogo', () => {
  test('CAT-2: curva, tela, tizado, rollos y dónde está', () => {
    const c = leerCorteCatalogo(corte31);
    expect(c).toMatchObject({
      codigo: 31,
      subcodigo: 0,
      fecha: '2026-09-25',
      tallas: [40, 42, 44, 46, 48],
      cortePorTalla: [169, 338, 338, 169, 169],
      tela: 'NANCY AZUL',
      anchoCm: 190,
      trazadoCm: 1012,
      prendasPorCapa: 10,
      rollosCm: [12900, 14700],
      // el bordado no tiene lugar propio: queda en costura desde el 03/10
      paso: 'costura',
      pasoDesde: '2026-10-03',
    });
  });

  test('CAT-3: el envío a lavandería cuenta para dónde está; ancho en m o cm', () => {
    const c = leerCorteCatalogo({
      ...corte31,
      etapas: [{ etapa: 'Costura', fecha: '2026-10-10' }],
      envios: { lavado: '2026-10-12' },
    });
    expect(c).toMatchObject({ paso: 'lavanderia', pasoDesde: '2026-10-12' });
    expect([anchoACm('1.885'), anchoACm('180'), anchoACm('188'), anchoACm('1.90')]).toEqual([189, 180, 188, 190]);
    expect(leerCorteCatalogo({ ...corte31, numero: '28-1' })).toMatchObject({ codigo: 28, subcodigo: 1 });
  });
});

describe('registrar en el sistema', () => {
  test('CAT-4: histórico: cerrado, sin servicio de corte y sin pagos', async () => {
    const r = await importarCorteCatalogo({ ...corte31, numero: '9731', modeloCodigo: '9731' }, { historico: true });
    expect(r).toMatchObject({ numero: '9731', resultado: 'registrado', historico: true });
    ids.HISTORICO = (r as { corteId: string }).corteId;

    const c = await detalle(ids.HISTORICO);
    expect(c).toMatchObject({
      codigo: '9731',
      codigoNumero: 9731,
      subcodigo: 0,
      historico: true,
      estado: 'cerrado',
      esInterno: false,
      paso: 'deposito',
      cantidadTotal: 1183,
      tela: 'NANCY AZUL',
    });
    expect(c.fechaInicio.slice(0, 10)).toBe('2026-09-25');
    expect(c.operaciones).toHaveLength(2); // snapshot del modelo, sin asignar
    expect(c.totalesPorOperario).toEqual([]);

    // no se le pueden registrar pagos: ni envíos ni asignaciones
    const envio = await request(app)
      .post(`/api/v1/cortes/${ids.HISTORICO}/envios`)
      .send({ servicio: 'lavanderia', operarioId: ids.LAVA, cantidad: 10, fechaEnvio: '2026-10-20' });
    expect(envio.status).toBe(409);
    expect(envio.body.error.code).toBe('CORTE_HISTORICO');
    const asignar = await request(app)
      .put(`/api/v1/cortes/${ids.HISTORICO}/operaciones/${c.operaciones[0].id}/asignaciones`)
      .send({ asignaciones: [{ operarioId: ids.LAVA, cantidad: 1183 }] });
    expect(asignar.status).toBe(409);

    // y en el listado aparece marcado
    const lista = (await request(app).get('/api/v1/cortes')).body.data as { id: string; historico: boolean }[];
    expect(lista.find((x) => x.id === ids.HISTORICO)?.historico).toBe(true);
  });

  test('CAT-5: en producción: abierto, con parte en el número y dónde está', async () => {
    const r = await importarCorteCatalogo(
      { ...corte31, numero: '9731-1', modeloCodigo: '9731' },
      { historico: false },
    );
    expect(r).toMatchObject({ numero: '9731-1', resultado: 'registrado', historico: false });
    const c = await detalle((r as { corteId: string }).corteId);
    expect(c).toMatchObject({
      codigo: '9731-1',
      codigoNumero: 9731,
      subcodigo: 1,
      historico: false,
      estado: 'abierto',
      esInterno: true,
      paso: 'costura',
    });
    expect(c.rollos?.rollosCm).toEqual([12900, 14700]);
  });

  test('CAT-6: no se registra dos veces, ni sin modelo vinculado', async () => {
    const otra = await importarCorteCatalogo({ ...corte31, numero: '9731', modeloCodigo: '9731' }, { historico: true });
    expect(otra.resultado).toBe('ya_existe');
    const sinModelo = await importarCorteCatalogo(
      { ...corte31, numero: '9732', modeloCodigo: '9732' },
      { historico: true },
    );
    expect(sinModelo.resultado).toBe('sin_modelo');
  });

  test('CAT-7: el número con parte es único y se puede corregir', async () => {
    const repetido = await request(app)
      .patch(`/api/v1/cortes/${ids.HISTORICO}/codigo`)
      .send({ codigo: 9731, subcodigo: 1 });
    expect(repetido.status).toBe(409);
    expect(repetido.body.error.code).toBe('CODIGO_REPETIDO');
    const ok = await request(app)
      .patch(`/api/v1/cortes/${ids.HISTORICO}/codigo`)
      .send({ codigo: 9731, subcodigo: 2 });
    expect(ok.status).toBe(200);
    expect(ok.body.data.codigo).toBe('9731-2');
  });
});
