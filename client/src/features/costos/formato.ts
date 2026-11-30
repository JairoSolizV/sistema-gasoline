import { formatBs, type CategoriaInsumo, type LineaCostoDTO, type OrigenCompra } from '@taller/shared';

// Conversión entre lo que se escribe (decimales con punto o coma) y las unidades
// enteras de la API (shared/costos.ts): milésimas, centavos, diezmilésimos.

export const PATRON_DECIMAL = /^\d+([.,]\d{1,3})?$/;
export const PATRON_BS = /^\d+([.,]\d{1,2})?$/;
export const PATRON_TASA = /^\d+([.,]\d{1,4})?$/;

const num = (s: string) => Number(s.trim().replace(',', '.'));
/** "1.5" → 1500 milésimas */
export const aMilesimas = (s: string) => Math.round(num(s) * 1000);
/** 1500 → "1.5" (para precargar un campo: el valor exacto, sin redondear) */
export const deMilesimas = (n: number) => String(n / 1000);

/** Número para MOSTRAR (pedido del dueño: todo con 2 decimales): enteros tal
 *  cual y el resto con 2 decimales, punto decimal y miles con espacio, como
 *  formatBs ("1 000", "0.83", "1 012.50"). Solo es la vista: los cálculos
 *  siguen exactos por dentro. */
export function numero(x: number): string {
  const r = Math.round(x * 100) / 100;
  const s = Number.isInteger(r) ? String(Math.abs(r)) : Math.abs(r).toFixed(2);
  const [entera, decimales] = s.split('.');
  return `${r < 0 ? '-' : ''}${entera.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${decimales ? `.${decimales}` : ''}`;
}
/** Cantidad guardada en milésimas, para mostrar: 833 → "0.83" */
export const verCantidad = (milesimas: number) => numero(milesimas / 1000);
/** Tipo de cambio guardado en diezmilésimos, para mostrar: 118 500 → "11.85" */
export const tipoCambio = (diezmilesimos: number) => numero(diezmilesimos / 10_000);
/** "6.96" → 69 600 diezmilésimos */
export const aDiezmilesimos = (s: string) => Math.round(num(s) * 10_000);
/** "30" (%) → 3000 centésimas de % */
export const aCentesimasPct = (s: string) => Math.round(num(s) * 100);
export const pct = (centesimas: number) => `${(centesimas / 100).toLocaleString('es-BO')} %`;

/** Precio unitario en Bs, con 2 decimales (el cálculo usa el exacto). */
export const bsUnitario = (bs: number | null) => (bs == null ? '—' : `Bs ${formatBs(Math.round(bs * 100))}`);

export const ETIQUETA_CATEGORIA: Record<CategoriaInsumo, string> = {
  tela: 'Tela',
  hilo: 'Hilo',
  cierre: 'Cierre',
  boton: 'Botón',
  remache: 'Remache',
  cuero: 'Cuero',
  etiqueta: 'Etiqueta',
  bolsa: 'Bolsa',
  logistica: 'Logística (saco, yute…)',
  otro: 'Otro',
};

export const UNIDAD_SUGERIDA: Record<CategoriaInsumo, string> = {
  tela: 'metro',
  hilo: 'cono',
  cierre: 'unidad',
  boton: 'unidad',
  remache: 'unidad',
  cuero: 'unidad',
  etiqueta: 'unidad',
  bolsa: 'unidad',
  logistica: 'unidad',
  otro: 'unidad',
};

export const ETIQUETA_ORIGEN: Record<OrigenCompra, string> = {
  fabrica: 'De fábrica',
  mayorista: 'Mayorista',
  tienda: 'Tienda',
};

export const ETIQUETA_TIPO_LINEA: Record<LineaCostoDTO['tipo'], string> = {
  tela_tizado: 'Tela (según tizado)',
  hilo: 'Hilo (por rendimiento del cono)',
  por_prenda: 'Insumo por prenda',
  precio_prenda: 'Precio por prenda (lavandería, bordado…)',
  prorrateo: 'Monto repartido (flete, pasajes…)',
};

export const fechaCorta = (dia: string) => dia.split('-').reverse().join('/');

/** 150 prendas → "12 doc + 6" */
export const enDocenas = (prendas: number) => {
  const doc = Math.floor(prendas / 12);
  const sueltas = prendas % 12;
  return doc === 0 ? `${sueltas} sueltas` : sueltas === 0 ? `${doc} doc` : `${doc} doc + ${sueltas}`;
};
