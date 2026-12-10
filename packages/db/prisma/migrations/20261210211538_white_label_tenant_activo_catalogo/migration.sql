-- AlterTable
ALTER TABLE "Barber" ADD COLUMN     "rolPublico" TEXT;

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "descripcionCorta" TEXT,
ADD COLUMN     "imagenUrl" TEXT;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "activo" BOOLEAN NOT NULL DEFAULT true;
