// Código de un corte: número + parte opcional (28 y 28-1, 28-2…): una parte
// es otro corte del mismo número, hecho después (ej. lo que se cortó aparte).
// Se guarda en dos enteros (codigo, subcodigo; 0 = sin parte) y se muestra
// como texto en todo el sistema.

export const MAX_SUBCODIGO = 99;

export function textoCodigoCorte(codigo: number, subcodigo = 0): string {
  return subcodigo > 0 ? `${codigo}-${subcodigo}` : String(codigo);
}

/** "28" → { 28, 0 }; "28-1" → { 28, 1 }; cualquier otra cosa → null. */
export function leerCodigoCorte(texto: string): { codigo: number; subcodigo: number } | null {
  const m = /^\s*(\d{1,6})\s*(?:-\s*(\d{1,2}))?\s*$/.exec(texto);
  if (!m) return null;
  const codigo = Number(m[1]);
  const subcodigo = m[2] ? Number(m[2]) : 0;
  if (codigo < 1 || subcodigo > MAX_SUBCODIGO) return null;
  return { codigo, subcodigo };
}
