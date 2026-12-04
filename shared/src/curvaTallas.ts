/** Curva de tallas del corte: prendas de cada talla = corte + plus (el PLUS
 *  también se cose y se paga, CA-2.2). Las tallas sin prendas no salen. */
export interface PrendasTalla {
  talla: number;
  prendas: number;
}

export function curvaTallas(c: {
  tallas: readonly number[];
  cortePorTalla: readonly number[];
  plusPorTalla: readonly number[];
}): PrendasTalla[] {
  return c.tallas
    .map((talla, i) => ({ talla, prendas: (c.cortePorTalla[i] ?? 0) + (c.plusPorTalla[i] ?? 0) }))
    .filter((t) => t.prendas > 0);
}
