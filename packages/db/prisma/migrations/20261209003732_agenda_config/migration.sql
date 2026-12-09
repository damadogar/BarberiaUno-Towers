-- AlterEnum
ALTER TYPE "ScheduleExceptionType" ADD VALUE 'BLOQUEO';

-- AlterTable
ALTER TABLE "Barber" ADD COLUMN     "colchonMin" INTEGER;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "colchonMin" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "pasoAgendaMin" INTEGER NOT NULL DEFAULT 15;
