-- Cortes del catálogo de producción (docs/PLAN_CORTES_CATALOGO.md): parte del
-- corte (28-1) y cortes históricos que ya se pagaron fuera del sistema.
DROP INDEX "Corte_codigo_key";
ALTER TABLE "Corte" ADD COLUMN "subcodigo" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Corte" ADD COLUMN "historico" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "Corte_codigo_subcodigo_key" ON "Corte"("codigo", "subcodigo");
