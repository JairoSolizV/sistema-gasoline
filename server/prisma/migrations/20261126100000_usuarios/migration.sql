-- Usuarios con permisos por sección, recepción de insumos sin precio y registro
-- de actividad (docs/PLAN_USUARIOS.md).
CREATE TABLE "Usuario" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "usuario" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "permisos" JSONB NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimoIngreso" TIMESTAMP(3),

    CONSTRAINT "Usuario_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Usuario_usuario_key" ON "Usuario"("usuario");

CREATE TABLE "RecepcionInsumo" (
    "id" TEXT NOT NULL,
    "insumoId" TEXT NOT NULL,
    "fecha" DATE NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "proveedor" TEXT NOT NULL,
    "codigoCorte" TEXT,
    "notas" TEXT,
    "registradoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecepcionInsumo_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RecepcionInsumo_insumoId_fecha_idx" ON "RecepcionInsumo"("insumoId", "fecha");
ALTER TABLE "RecepcionInsumo" ADD CONSTRAINT "RecepcionInsumo_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "Insumo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "RegistroActividad" (
    "id" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuarioId" TEXT,
    "nombre" TEXT NOT NULL,
    "metodo" TEXT NOT NULL,
    "ruta" TEXT NOT NULL,
    "seccion" TEXT NOT NULL,

    CONSTRAINT "RegistroActividad_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RegistroActividad_fecha_idx" ON "RegistroActividad"("fecha");
