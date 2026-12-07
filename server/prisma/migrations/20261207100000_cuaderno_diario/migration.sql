-- Cuaderno diario de mano de obra (docs/PLAN_CUADERNO_DIARIO.md, 2026-12-07):
-- cada anotación es una asignación con día y turno; la noche se paga aparte
-- (cuenta Turno noche, CT + extra por pieza, en la fecha de la noche).
CREATE TYPE "Turno" AS ENUM ('dia', 'noche');
ALTER TABLE "Asignacion" ADD COLUMN "turno" "Turno";
CREATE INDEX "Asignacion_fecha_idx" ON "Asignacion"("fecha");

ALTER TYPE "Cuenta" ADD VALUE 'turno_noche';

ALTER TABLE "Configuracion" ADD COLUMN "extraNoche" INTEGER NOT NULL DEFAULT 10;

-- Hoja semanal de gastos: categorías de la familia (no son costo del taller)
ALTER TABLE "CategoriaCaja" ADD COLUMN "familia" BOOLEAN NOT NULL DEFAULT false;
UPDATE "CategoriaCaja" SET "familia" = true WHERE "clave" = 'retiros';
INSERT INTO "CategoriaCaja" ("id", "nombre", "tipo", "activo", "orden", "familia")
SELECT gen_random_uuid()::text, 'Alimentación de la familia', 'egreso', true,
       COALESCE((SELECT MAX("orden") FROM "CategoriaCaja"), 0) + 1, true
WHERE NOT EXISTS (SELECT 1 FROM "CategoriaCaja" WHERE "nombre" = 'Alimentación de la familia');
