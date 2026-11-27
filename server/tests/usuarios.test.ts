// Usuarios con permisos por sección (docs/PLAN_USUARIOS.md): login con usuario
// y contraseña propios, el servidor bloquea lo que no tiene permiso (403), la
// baja vale al instante, liquidar el mes y los usuarios son solo del
// administrador, y la recepción del almacén no ve ni un precio.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import { crearApp } from '../src/app.js';
import { prisma } from './helpers/db.js';

const app = crearApp({ authObligatoria: true });
const PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin-taller';
const inicio = new Date();
let admin = '';
const ids: Record<string, string> = {};

async function limpiar() {
  const us = await prisma.usuario.findMany({ where: { usuario: { startsWith: 'test-' } }, select: { id: true } });
  await prisma.registroActividad.deleteMany({ where: { usuarioId: { in: us.map((u) => u.id) } } });
  await prisma.usuario.deleteMany({ where: { usuario: { startsWith: 'test-' } } });
  await prisma.recepcionInsumo.deleteMany({ where: { insumo: { nombre: { startsWith: 'TEST INS USU' } } } });
  await prisma.compraInsumo.deleteMany({ where: { insumo: { nombre: { startsWith: 'TEST INS USU' } } } });
  await prisma.insumo.deleteMany({ where: { nombre: { startsWith: 'TEST INS USU' } } });
}

const conAdmin = (r: request.Test) => r.set('Authorization', `Bearer ${admin}`);
const stockDe = async () => {
  const r = await conAdmin(request(app).get('/api/v1/costos/insumos'));
  return r.body.data.find((i: { id: string }) => i.id === ids.insumo).stock;
};

async function crearUsuario(usuario: string, permisos: Record<string, string>) {
  const res = await conAdmin(request(app).post('/api/v1/usuarios')).send({
    nombre: `Test ${usuario}`,
    usuario,
    password: 'clave-123',
    permisos,
  });
  expect(res.status).toBe(201);
  ids[usuario] = res.body.data.id;
  const login = await request(app).post('/api/v1/auth/login').send({ usuario, password: 'clave-123' });
  expect(login.status).toBe(200);
  return login.body.data.token as string;
}

const como = (token: string) => ({
  get: (ruta: string) => request(app).get(`/api/v1${ruta}`).set('Authorization', `Bearer ${token}`),
  post: (ruta: string, body: object = {}) =>
    request(app).post(`/api/v1${ruta}`).set('Authorization', `Bearer ${token}`).send(body),
  patch: (ruta: string, body: object = {}) =>
    request(app).patch(`/api/v1${ruta}`).set('Authorization', `Bearer ${token}`).send(body),
});

beforeAll(async () => {
  await limpiar();
  const login = await request(app).post('/api/v1/auth/login').send({ password: PASSWORD });
  admin = login.body.data.token;
  const insumo = await conAdmin(request(app).post('/api/v1/costos/insumos')).send({
    nombre: 'TEST INS USU TELA',
    categoria: 'tela',
    unidad: 'metro',
  });
  expect(insumo.status).toBe(201);
  ids.insumo = insumo.body.data.id;
});

afterAll(async () => {
  await limpiar();
  await prisma.registroActividad.deleteMany({ where: { usuarioId: null, fecha: { gte: inicio } } });
});

describe('login y sesión', () => {
  test('el administrador entra sin usuario (o con "admin") y puede todo', async () => {
    const r = await request(app).post('/api/v1/auth/login').send({ usuario: 'admin', password: PASSWORD });
    expect(r.status).toBe(200);
    expect(r.body.data.sesion).toMatchObject({ esAdmin: true, usuario: 'admin' });
    const sesion = await como(admin).get('/auth/sesion');
    expect(sesion.body.data.esAdmin).toBe(true);
  });

  test('un usuario entra con su contraseña y ve sus permisos; con otra, 401', async () => {
    const token = await crearUsuario('test-maria', { anticipos: 'editar', modelos: 'editar', operarios: 'ver' });
    const sesion = await como(token).get('/auth/sesion');
    expect(sesion.body.data).toMatchObject({
      esAdmin: false,
      usuario: 'test-maria',
      permisos: { anticipos: 'editar', modelos: 'editar', operarios: 'ver' },
    });
    const mal = await request(app).post('/api/v1/auth/login').send({ usuario: 'test-maria', password: 'otra-clave' });
    expect(mal.status).toBe(401);
  });

  test('usuario repetido o "admin" no se puede crear', async () => {
    const rep = await conAdmin(request(app).post('/api/v1/usuarios')).send({
      nombre: 'Otra',
      usuario: 'test-maria',
      password: 'clave-123',
      permisos: {},
    });
    expect(rep.status).toBe(409);
    const adm = await conAdmin(request(app).post('/api/v1/usuarios')).send({
      nombre: 'Otra',
      usuario: 'admin',
      password: 'clave-123',
      permisos: {},
    });
    expect(adm.status).toBe(400);
  });
});

describe('permisos por sección (los bloquea el servidor)', () => {
  let maria = '';
  beforeAll(async () => {
    const r = await request(app).post('/api/v1/auth/login').send({ usuario: 'test-maria', password: 'clave-123' });
    maria = r.body.data.token;
  });

  test('con "editar" consulta y guarda (400 = pasó el permiso y falló la validación)', async () => {
    expect((await como(maria).get('/anticipos')).status).toBe(200);
    expect((await como(maria).post('/anticipos', {})).status).toBe(400);
    expect((await como(maria).get('/modelos')).status).toBe(200);
  });

  test('las pantallas leen lo que necesitan de otras secciones (operarios para anticipos)', async () => {
    expect((await como(maria).get('/operarios')).status).toBe(200);
    expect((await como(maria).get('/configuracion')).status).toBe(200);
    expect((await como(maria).get('/catalogo/arbol')).status).toBe(200);
  });

  test('con "ver" solo mira: guardar en Operarios → 403', async () => {
    const r = await como(maria).post('/operarios', {});
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('PROHIBIDO');
  });

  test('lo que no tiene no existe: caja, tablero, costos, inicio → 403', async () => {
    for (const ruta of ['/caja?anio=2026&mes=11', '/dinero/tablero', '/costos/insumos', '/dashboard', '/rendicion/x']) {
      expect((await como(maria).get(ruta)).status, ruta).toBe(403);
    }
  });

  test('usuarios, cambios de configuración y liquidar el mes: solo el administrador', async () => {
    const liq = await crearUsuario('test-liq', { liquidacion: 'editar' });
    expect((await como(liq).get('/liquidacion?anio=2026&mes=11')).status).toBe(200);
    expect((await como(liq).post('/liquidacion/cerrar-mes', { anio: 2026, mes: 11, excepciones: [] })).status).toBe(403);
    expect((await como(maria).get('/usuarios')).status).toBe(403);
    expect((await como(maria).patch('/configuracion', { nombreTaller: 'X' })).status).toBe(403);
  });

  test('una ruta que no está en la tabla de permisos queda solo para el administrador', async () => {
    expect((await como(maria).get('/ruta-inventada')).status).toBe(403);
    expect((await como(admin).get('/ruta-inventada')).status).toBe(404);
  });

  test('cada cambio guardado queda en la actividad con quién lo hizo', async () => {
    const token = await crearUsuario('test-almacen', { recepcion: 'editar' });
    const r = await como(token).post('/recepciones', {
      insumoId: ids.insumo,
      fecha: '2026-11-20',
      cantidad: 25_000,
      proveedor: 'TEXTIL TEST',
    });
    expect(r.status).toBe(201);
    await new Promise((ok) => setTimeout(ok, 100)); // se registra al terminar la respuesta
    const act = await conAdmin(request(app).get(`/api/v1/usuarios/actividad?usuarioId=${ids['test-almacen']}`));
    expect(act.body.data[0]).toMatchObject({ nombre: 'Test test-almacen', accion: 'creó', ruta: 'POST /recepciones' });
  });
});

describe('baja y borrado', () => {
  test('dar de baja corta el acceso al instante, aunque el token no haya vencido', async () => {
    const token = await crearUsuario('test-baja', { anticipos: 'ver' });
    expect((await como(token).get('/anticipos')).status).toBe(200);
    await conAdmin(request(app).patch(`/api/v1/usuarios/${ids['test-baja']}`)).send({ activo: false });
    expect((await como(token).get('/anticipos')).status).toBe(401);
    const login = await request(app).post('/api/v1/auth/login').send({ usuario: 'test-baja', password: 'clave-123' });
    expect(login.status).toBe(401);
  });

  test('quitar un permiso vale en el siguiente pedido', async () => {
    const token = await crearUsuario('test-permiso', { anticipos: 'editar' });
    expect((await como(token).post('/anticipos', {})).status).toBe(400);
    await conAdmin(request(app).patch(`/api/v1/usuarios/${ids['test-permiso']}`)).send({ permisos: { anticipos: 'ver' } });
    expect((await como(token).post('/anticipos', {})).status).toBe(403);
  });

  test('borrar: primero la baja; y con actividad no se borra (queda quién hizo qué)', async () => {
    const del = (id: string) => conAdmin(request(app).delete(`/api/v1/usuarios/${id}`));
    expect((await del(ids['test-liq'])).status).toBe(409); // activo
    await conAdmin(request(app).patch(`/api/v1/usuarios/${ids['test-liq']}`)).send({ activo: false });
    expect((await del(ids['test-liq'])).status).toBe(200); // nunca guardó nada
    await conAdmin(request(app).patch(`/api/v1/usuarios/${ids['test-almacen']}`)).send({ activo: false });
    const conHistorial = await del(ids['test-almacen']);
    expect(conHistorial.status).toBe(409);
    expect(conHistorial.body.error.code).toBe('USUARIO_CON_HISTORIAL');
  });
});

describe('recepción de insumos sin precio', () => {
  let almacen = '';
  beforeAll(async () => {
    almacen = await crearUsuario('test-recibe', { recepcion: 'editar' });
  });

  test('ve los insumos con su stock pero ningún dato de plata', async () => {
    const r = await como(almacen).get('/recepciones/insumos');
    expect(r.status).toBe(200);
    const tela = r.body.data.find((i: { id: string }) => i.id === ids.insumo);
    expect(Object.keys(tela).sort()).toEqual(['categoria', 'color', 'id', 'nombre', 'stock', 'unidad']);
    expect(JSON.stringify(r.body.data)).not.toMatch(/precio|valor|compra|monto/i);
  });

  test('no entra a compras, costos, inventario con precios ni configuración', async () => {
    for (const ruta of ['/costos/insumos', '/costos/compras', '/configuracion', '/dinero/proveedores', '/modelos']) {
      expect((await como(almacen).get(ruta)).status, ruta).toBe(403);
    }
  });

  test('lo recibido suma al stock y al kárdex; al completarlo con precio pasa a compra sin contarse dos veces', async () => {
    const antes = await stockDe();
    const rec = await como(almacen).post('/recepciones', {
      insumoId: ids.insumo,
      fecha: '2026-11-21',
      cantidad: 100_000, // 100 m
      proveedor: 'TEXTIL TEST',
      codigoCorte: '40',
    });
    expect(rec.status).toBe(201);
    expect(rec.body.data.registradoPor).toBe('Test test-recibe');

    const conRec = await stockDe();
    expect(conRec.stock).toBe(antes.stock + 100_000);
    expect(conRec.recepciones).toBe(antes.recepciones + 100_000);
    const kardex = await conAdmin(request(app).get(`/api/v1/costos/insumos/${ids.insumo}/kardex`));
    expect(kardex.body.data.movimientos.some((m: { tipo: string }) => m.tipo === 'recepcion')).toBe(true);

    // otro insumo: no se puede completar con él
    const mal = await conAdmin(request(app).post('/api/v1/costos/compras')).send({
      insumoId: ids.insumo.replace(/.$/, ids.insumo.endsWith('0') ? '1' : '0'),
      fecha: '2026-11-21',
      tienda: 'TEXTIL TEST',
      cantidad: 100_000,
      precioTotal: 250_000,
      recepcionId: rec.body.data.id,
    });
    expect([400, 404]).toContain(mal.status);

    const compra = await conAdmin(request(app).post('/api/v1/costos/compras')).send({
      insumoId: ids.insumo,
      fecha: '2026-11-21',
      tienda: 'TEXTIL TEST',
      cantidad: 100_000,
      precioTotal: 250_000,
      codigoCorte: '40',
      recepcionId: rec.body.data.id,
    });
    expect(compra.status).toBe(201);
    const despues = await stockDe();
    expect(despues.stock).toBe(conRec.stock);
    expect(despues.recepciones).toBe(antes.recepciones);
    expect(despues.compras).toBe(antes.compras + 100_000);
    const pendientes = await conAdmin(request(app).get('/api/v1/recepciones'));
    expect(pendientes.body.data.some((r: { id: string }) => r.id === rec.body.data.id)).toBe(false);

    // la recepción ya completada no se puede usar otra vez
    const otra = await conAdmin(request(app).post('/api/v1/costos/compras')).send({
      insumoId: ids.insumo,
      fecha: '2026-11-21',
      tienda: 'TEXTIL TEST',
      cantidad: 100_000,
      precioTotal: 250_000,
      recepcionId: rec.body.data.id,
    });
    expect(otra.status).toBe(404);
  });
});
