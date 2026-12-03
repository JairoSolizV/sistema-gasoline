-- Roles nuevos (2026-12-02): empacador (recibe las operaciones de empaque) y
-- técnico de máquina (no cose: no aparece al asignar operaciones).
ALTER TYPE "RolOperario" ADD VALUE 'empacador';
ALTER TYPE "RolOperario" ADD VALUE 'tecnico';
