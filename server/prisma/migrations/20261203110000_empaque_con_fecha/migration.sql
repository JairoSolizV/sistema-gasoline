-- Empaque como servicio (2026-12-03): cada asignación de empaque guarda el día
-- en que se hizo y se gana en esa fecha, aparte del cierre del corte.
ALTER TABLE "Asignacion" ADD COLUMN "fecha" DATE;
