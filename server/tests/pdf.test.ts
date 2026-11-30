// PDF de las hojas (docs/PLAN_PDF.md): cualquier usuario con sesión puede
// sacar el PDF de lo que ve, el servidor lo imprime con Chromium sin JavaScript
// ni pedidos afuera, y no queda en el registro de actividad.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import request from 'supertest';
import { crearApp } from '../src/app.js';
import { contarPaginas, permitidoCargar, prepararHtml } from '../src/modules/pdf/service.js';
import { prisma } from './helpers/db.js';

const app = crearApp({ authObligatoria: true });
const PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin-taller';
let admin = '';
let almacen = '';

const HOJA = `<!doctype html><html><head><title>x</title>
<style>@page { size: 21.5cm 33cm; margin: 1cm; } body { font-family: 'IBM Plex Sans'; }</style></head>
<body><h1>Liquidación de prueba</h1><p>Total Bs 1 234.50</p>
<img src="http://10.255.255.1/afuera.png"><script>document.body.innerHTML = 'cambiado'</script></body></html>`;

/** supertest junta el cuerpo binario en un Buffer */
const binario = (res: request.Response, cb: (e: Error | null, b: Buffer) => void) => {
  const partes: Buffer[] = [];
  res.on('data', (c: Buffer) => partes.push(c));
  res.on('end', () => cb(null, Buffer.concat(partes)));
};

async function limpiar() {
  const us = await prisma.usuario.findMany({ where: { usuario: 'test-pdf' }, select: { id: true } });
  await prisma.registroActividad.deleteMany({ where: { usuarioId: { in: us.map((u) => u.id) } } });
  await prisma.usuario.deleteMany({ where: { usuario: 'test-pdf' } });
}

beforeAll(async () => {
  await limpiar();
  admin = (await request(app).post('/api/v1/auth/login').send({ password: PASSWORD })).body.data.token;
  await request(app)
    .post('/api/v1/usuarios')
    .set('Authorization', `Bearer ${admin}`)
    .send({ nombre: 'Test PDF', usuario: 'test-pdf', password: 'clave-123', permisos: { recepcion: 'editar' } });
  almacen = (await request(app).post('/api/v1/auth/login').send({ usuario: 'test-pdf', password: 'clave-123' })).body.data
    .token;
});
afterAll(limpiar);

describe('PDF de una hoja', () => {
  test('sin sesión: 401', async () => {
    const res = await request(app).post('/api/v1/pdf').send({ html: HOJA });
    expect(res.status).toBe(401);
  });

  test('el administrador baja el PDF de la hoja', async () => {
    const res = await request(app)
      .post('/api/v1/pdf')
      .set('Authorization', `Bearer ${admin}`)
      .send({ html: HOJA })
      .buffer(true)
      .parse(binario);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    const cuerpo = res.body as Buffer;
    expect(cuerpo.subarray(0, 5).toString()).toBe('%PDF-');
    expect(cuerpo.length).toBeGreaterThan(1000);
  }, 60_000);

  test('un usuario con una sola sección también puede, y no queda en la actividad', async () => {
    const res = await request(app)
      .post('/api/v1/pdf')
      .set('Authorization', `Bearer ${almacen}`)
      .send({ html: HOJA })
      .buffer(true)
      .parse(binario);
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 200));
    const u = await prisma.usuario.findUniqueOrThrow({ where: { usuario: 'test-pdf' } });
    expect(await prisma.registroActividad.count({ where: { usuarioId: u.id } })).toBe(0);
  }, 60_000);

  test('una hoja: lo que no entra en una página se achica hasta entrar', async () => {
    // 70 renglones de 22 px ≈ 1540 px: en oficio (≈ 1170 px útiles) son 2 páginas
    const larga = `<!doctype html><html><head><style>@page { size: 21.5cm 33cm; margin: 1cm; }
      p { margin: 0; height: 22px; }</style></head><body>${'<p>renglón</p>'.repeat(70)}</body></html>`;
    const pedir = (unaHoja: boolean) =>
      request(app)
        .post('/api/v1/pdf')
        .set('Authorization', `Bearer ${admin}`)
        .send({ html: larga, unaHoja })
        .buffer(true)
        .parse(binario);
    const normal = await pedir(false);
    expect(contarPaginas(normal.body as Buffer)).toBe(2);
    const achicada = await pedir(true);
    expect(achicada.status).toBe(200);
    expect(contarPaginas(achicada.body as Buffer)).toBe(1);
  }, 90_000);

  test('sin html: 400', async () => {
    const res = await request(app).post('/api/v1/pdf').set('Authorization', `Bearer ${admin}`).send({});
    expect(res.status).toBe(400);
  });
});

describe('preparar la página', () => {
  test('saca scripts, <base> ajenos y crossorigin; apunta al panel', () => {
    const h = prepararHtml(
      '<html><head><base href="http://otro/"><link rel="stylesheet" crossorigin href="/assets/a.css"></head><body><script>x()</script>hola</body></html>',
    );
    expect(h).not.toContain('<script');
    expect(h).not.toContain('http://otro/');
    expect(h).not.toContain('crossorigin');
    expect(h).toMatch(/<head><base href="http:\/\/[^"]+\/">/);
  });

  test('solo carga lo del panel y los data:', () => {
    expect(permitidoCargar('http://client/assets/a.css')).toBe(true);
    expect(permitidoCargar('data:image/png;base64,AAAA')).toBe(true);
    expect(permitidoCargar('https://fonts.googleapis.com/css2')).toBe(false);
    expect(permitidoCargar('http://192.168.0.1/admin')).toBe(false);
    expect(permitidoCargar('http://client.evil.com/x')).toBe(false);
  });
});
