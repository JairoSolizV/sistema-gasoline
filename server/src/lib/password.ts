// Contraseñas de los usuarios: scrypt de Node (sin dependencias), con sal propia.
// Se guarda "sal:hash" en hex; nunca la contraseña.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (pw: string, sal: Buffer, largo: number) => Promise<Buffer>;
const LARGO = 64;

export async function hashPassword(password: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await scrypt(password, sal, LARGO);
  return `${sal.toString('hex')}:${hash.toString('hex')}`;
}

export async function verificarPassword(password: string, guardado: string): Promise<boolean> {
  const [salHex, hashHex] = guardado.split(':');
  if (!salHex || !hashHex) return false;
  const esperado = Buffer.from(hashHex, 'hex');
  const hash = await scrypt(password, Buffer.from(salHex, 'hex'), esperado.length);
  return hash.length === esperado.length && timingSafeEqual(hash, esperado);
}

/** Compara dos textos sin filtrar por el tiempo cuánto coinciden (la del admin). */
export function igualesSeguro(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
