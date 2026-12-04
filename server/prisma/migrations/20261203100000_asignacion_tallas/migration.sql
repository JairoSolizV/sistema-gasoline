-- Tallas que hizo cada operario en una operación (2026-12-03): opcional; sirve
-- para saber quién hizo una talla si llega una falla.
ALTER TABLE "Asignacion" ADD COLUMN "tallas" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
