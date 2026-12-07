// Hoja semanal de gastos (docs/PLAN_CUADERNO_DIARIO.md §3): egresos de lunes a
// sábado por sección; compras a crédito anotadas pero sin sumar; la familia en
// su propia cuenta, aparte del taller. Usa la semana del lunes 3 de marzo de 2036.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import type { CajaMesDTO, CuadernoGastosDiaDTO, HojaGastosSemanaDTO } from '@taller/shared';
import { crearApp } from '../src/app.js';
import { prisma } from './helpers/db.js';

const app = crearApp();
const ids: Record<string, string> = {};
const dia = (d: number) => `2036-03-${String(d).padStart(2, '0')}`;

async function limpiar() {
  const enMarzo = { gte: new Date('2036-02-25'), lt: new Date('2036-04-05') };
  await prisma.movimientoCaja.deleteMany({ where: { fecha: enMarzo } });
  await prisma.cajaInicio.deleteMany({});
  await prisma.categoriaCaja.deleteMany({ where: { nombre: { startsWith: 'TEST SEM' } } });
  await prisma.cobro.deleteMany({ where: { cliente: { nombre: 'TEST SEM CLI' } } });
  await prisma.cliente.deleteMany({ where: { nombre: 'TEST SEM CLI' } });
  await prisma.compraInsumo.deleteMany({ where: { insumo: { nombre: 'TEST SEM INS' } } });
  await prisma.insumo.deleteMany({ where: { nombre: 'TEST SEM INS' } });
}

const mover = (body: Record<string, unknown>) => request(app).post('/api/v1/caja/movimientos').send(body);
const hoja = async (fecha: string) => (await request(app).get(`/api/v1/caja/semana?fecha=${fecha}`)).body.data as HojaGastosSemanaDTO;
const seccion = (h: HojaGastosSemanaDTO, s: string) => h.secciones.find((x) => x.seccion === s)!;

beforeAll(async () => {
  await limpiar();
  await request(app).put('/api/v1/caja/inicio/efectivo').send({ desde: dia(1), saldoInicial: 500_000 });
  await request(app).put('/api/v1/caja/inicio/banco').send({ desde: dia(1), saldoInicial: 0 });
  const cli = await request(app).post('/api/v1/dinero/clientes').send({ nombre: 'TEST SEM CLI' });
  const ins = await request(app).post('/api/v1/costos/insumos').send({ nombre: 'TEST SEM INS', categoria: 'tela', unidad: 'metro' });
  ids.INS = ins.body.data.id;

  const cat = (await request(app).get('/api/v1/caja?anio=2036&mes=3')).body.data as CajaMesDTO;
  const clave = (c: string) => cat.categorias.find((x) => x.clave === c)!.id;
  const familiaSemilla = cat.categorias.find((x) => x.nombre === 'Alimentación de la familia');
  expect(familiaSemilla).toMatchObject({ tipo: 'egreso', familia: true });
  const nueva = await request(app).post('/api/v1/caja/categorias').send({ nombre: 'TEST SEM Colegio', tipo: 'egreso', familia: true });
  expect(nueva.status).toBe(201);
  expect(nueva.body.data.familia).toBe(true);

  const comprar = (fecha: string, condicion: string, precioTotal: number) =>
    request(app)
      .post('/api/v1/costos/compras')
      .send({ insumoId: ids.INS, fecha, tienda: 'TEST SEM TIENDA', cantidad: 1000, precioTotal, condicion });
  expect((await comprar(dia(4), 'contado', 30_000)).status).toBe(201);
  expect((await comprar(dia(5), 'credito', 40_000)).status).toBe(201);
  await request(app).post('/api/v1/dinero/cobros').send({ clienteId: cli.body.data.id, moneda: 'BOB', fecha: dia(5), monto: 70_000 });

  const gasto = (fecha: string, categoriaId: string, monto: number, descripcion: string) =>
    mover({ tipo: 'egreso', caja: 'efectivo', fecha, monto, categoriaId, descripcion });
  expect((await gasto(dia(6), clave('servicios_basicos'), 12_500, 'Luz CRE')).status).toBe(201);
  expect((await gasto(dia(7), clave('maquinas'), 5_000, 'Aguja y aceite')).status).toBe(201);
  expect((await gasto(dia(7), clave('comida'), 9_000, 'Almuerzo del taller')).status).toBe(201);
  expect((await gasto(dia(8), familiaSemilla!.id, 8_000, 'Mercado de la casa')).status).toBe(201);
  expect((await gasto(dia(8), nueva.body.data.id, 2_000, 'Pensión colegio')).status).toBe(201);
  expect((await gasto(dia(8), clave('retiros'), 10_000, 'Retiro')).status).toBe(201);
  expect((await gasto(dia(4), clave('transporte'), 1_500, 'Micro')).status).toBe(201);
  // fuera de la semana y transferencias: no cuentan
  expect((await gasto(dia(10), clave('transporte'), 99_900, 'Lunes siguiente')).status).toBe(201);
  expect((await mover({ tipo: 'transferencia', caja: 'efectivo', cajaDestino: 'banco', fecha: dia(6), monto: 20_000, descripcion: 'Depósito' })).status).toBe(201);
});

afterAll(async () => {
  await limpiar();
  await prisma.$disconnect();
});

describe('hoja semanal de gastos', () => {
  test('cada gasto en su sección; el crédito se anota pero no suma; la familia aparte', async () => {
    const h = await hoja(dia(6)); // un jueves: la semana es del lunes 3
    expect(h.lunes).toBe(dia(3));
    expect(h.hasta).toBe(dia(8)); // sábado: no hubo gastos el domingo

    const compras = seccion(h, 'compras');
    expect(compras.lineas).toHaveLength(2);
    expect(compras.total).toBe(30_000);
    expect(compras.credito).toBe(40_000);
    expect(compras.lineas.find((l) => l.caja == null)!.descripcion).toContain('(a crédito)');

    expect(seccion(h, 'servicios_basicos').total).toBe(12_500);
    expect(seccion(h, 'maquinas').total).toBe(5_000);
    expect(seccion(h, 'alimentacion').total).toBe(9_000);
    expect(seccion(h, 'taller').total).toBe(1_500);
    expect(seccion(h, 'taller').lineas.map((l) => l.descripcion)).not.toContain('Lunes siguiente');

    const familia = seccion(h, 'familia');
    expect(familia.familia).toBe(true);
    expect(familia.total).toBe(20_000); // mercado + colegio + retiro
    expect(familia.lineas.map((l) => l.descripcion).sort()).toEqual(['Mercado de la casa', 'Pensión colegio', 'Retiro']);

    expect(h.totalTaller).toBe(30_000 + 12_500 + 5_000 + 9_000 + 1_500);
    expect(h.totalFamilia).toBe(20_000);
    expect(h.ingresos).toBe(70_000);
  });

  test('un gasto del domingo alarga la hoja hasta el domingo', async () => {
    const cat = (await request(app).get('/api/v1/caja?anio=2036&mes=3')).body.data as CajaMesDTO;
    const transporte = cat.categorias.find((x) => x.clave === 'transporte')!.id;
    expect((await mover({ tipo: 'egreso', caja: 'efectivo', fecha: dia(9), monto: 700, categoriaId: transporte, descripcion: 'Domingo' })).status).toBe(201);
    const h = await hoja(dia(9)); // el domingo es de la semana que empezó el lunes 3
    expect(h.lunes).toBe(dia(3));
    expect(h.hasta).toBe(dia(9));
    expect(seccion(h, 'taller').total).toBe(2_200);
  });

  test('cuaderno de gastos: lo de un día, con su origen para borrar, y las categorías para anotar', async () => {
    const r = await request(app).get(`/api/v1/caja/dia?fecha=${dia(8)}`);
    expect(r.status).toBe(200);
    const d = r.body.data as CuadernoGastosDiaDTO;
    expect(d.fecha).toBe(dia(8));
    expect(d.totalTaller).toBe(0);
    expect(d.totalFamilia).toBe(20_000);
    expect(seccion(d as unknown as HojaGastosSemanaDTO, 'familia').lineas.every((l) => l.origen === 'manual' && l.origenId)).toBe(true);

    const d5 = (await request(app).get(`/api/v1/caja/dia?fecha=${dia(5)}`)).body.data as CuadernoGastosDiaDTO;
    const credito = d5.secciones.find((s) => s.seccion === 'compras')!.lineas[0]!;
    expect(credito).toMatchObject({ caja: null, origen: 'compra', montoBs: 40_000 });

    // categorías para anotar: sin compras de insumos ni operarios; la familia marcada
    expect(d.categorias.some((c) => c.seccion === 'compras' || c.seccion === 'operarios')).toBe(false);
    expect(d.categorias.find((c) => c.nombre === 'TEST SEM Colegio')?.seccion).toBe('familia');
    expect(d.categorias.find((c) => c.nombre === 'Máquinas')?.seccion).toBe('maquinas');
  });

  test('marcar una categoría como familia la saca de los gastos del taller', async () => {
    const cat = (await request(app).get('/api/v1/caja?anio=2036&mes=3')).body.data as CajaMesDTO;
    const comida = cat.categorias.find((x) => x.clave === 'comida')!;
    const r = await request(app).patch(`/api/v1/caja/categorias/${comida.id}`).send({ familia: true });
    expect(r.status).toBe(200);
    try {
      const h = await hoja(dia(3));
      expect(seccion(h, 'alimentacion').total).toBe(0);
      expect(seccion(h, 'familia').total).toBe(29_000);
    } finally {
      await request(app).patch(`/api/v1/caja/categorias/${comida.id}`).send({ familia: false });
    }
  });
});
