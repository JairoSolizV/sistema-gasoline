// Registra los cortes del catálogo de producción con su mismo número
// (docs/PLAN_CORTES_CATALOGO.md). Uso, dentro del contenedor del server:
//
//   npx tsx prisma/importar-cortes-catalogo.ts <carpeta _CORTES> --historicos=25,26,27,28,29
//
// Los números de --historicos se registran como históricos (cerrados, no pagan);
// el resto, como cortes normales abiertos. Un corte que ya existe no se toca, y
// uno cuya ficha no está vinculada a un modelo se informa y se saltea: se puede
// volver a correr después de vincularla.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { importarCorteCatalogo, type CorteCatalogoJson } from '../src/modules/cortes/catalogo.js';
import { prisma } from '../src/lib/prisma.js';

const [carpeta, ...resto] = process.argv.slice(2);
if (!carpeta) {
  console.error('Uso: importar-cortes-catalogo.ts <carpeta> --historicos=25,26');
  process.exit(1);
}
const historicos = new Set(
  (resto.find((a) => a.startsWith('--historicos='))?.split('=')[1] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

const archivos = readdirSync(carpeta)
  .filter((f) => f.toLowerCase().endsWith('.json'))
  .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));

for (const archivo of archivos) {
  const json = JSON.parse(readFileSync(path.join(carpeta, archivo), 'utf-8')) as CorteCatalogoJson;
  try {
    const r = await importarCorteCatalogo(json, { historico: historicos.has(String(json.numero).trim()) });
    if (r.resultado === 'registrado') {
      console.log(`✓ COD ${r.numero} registrado${r.historico ? ' como HISTÓRICO' : ' (abierto)'}`);
    } else {
      console.log(`↷ COD ${r.numero}: ${r.motivo}`);
    }
  } catch (e) {
    console.log(`✗ ${archivo}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
await prisma.$disconnect();
