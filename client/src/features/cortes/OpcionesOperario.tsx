import type { OperarioDTO, RolOperario } from '@taller/shared';

// Al elegir quién hace una operación, la lista va agrupada por oficio (pedido
// del dueño): primero los costureros, después los que cortan o doblan y también
// cosen, empaque y ayudantes. Los técnicos de máquina y los proveedores no
// llegan acá (no tienen rol de costura).

const ROLES_CORTE: readonly RolOperario[] = [
  'cortador',
  'doblador',
  'moldista',
  'buscador',
  'trazador',
  'clasificador',
];

const GRUPOS = ['Costureros', 'Cortan o doblan · también cosen', 'Empaque', 'Ayudantes'] as const;

function grupoDe(o: OperarioDTO): (typeof GRUPOS)[number] {
  if (o.roles.includes('ayudante')) return 'Ayudantes';
  if (o.roles.includes('empacador')) return 'Empaque';
  if (o.roles.some((r) => ROLES_CORTE.includes(r))) return 'Cortan o doblan · también cosen';
  return 'Costureros';
}

/** Los `<option>` del selector de operario, en grupos y por nombre dentro de
 *  cada grupo; los grupos vacíos no salen. */
export function OpcionesOperario({ operarios }: { operarios: OperarioDTO[] }) {
  const porNombre = [...operarios].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return (
    <>
      {GRUPOS.map((g) => {
        const del = porNombre.filter((o) => grupoDe(o) === g);
        if (del.length === 0) return null;
        return (
          <optgroup key={g} label={g}>
            {del.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}
