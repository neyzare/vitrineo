-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AppointmentCanceller" AS ENUM ('CUSTOMER', 'OWNER');

-- AlterEnum
ALTER TYPE "LeadChannel" ADD VALUE 'APPOINTMENT';

-- CreateTable
CREATE TABLE "AppointmentSettings" (
    "siteId" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "bufferMinutes" INTEGER NOT NULL DEFAULT 0,
    "noticeHours" INTEGER NOT NULL DEFAULT 12,
    "horizonDays" INTEGER NOT NULL DEFAULT 30,
    "hours" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppointmentSettings_pkey" PRIMARY KEY ("siteId")
);

-- CreateTable
CREATE TABLE "Appointment" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "leadId" UUID NOT NULL,
    "service" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'CONFIRMED',
    "cancelledBy" "AppointmentCanceller",
    "cancelledAt" TIMESTAMP(3),
    "cancelTokenHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_leadId_key" ON "Appointment"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_cancelTokenHash_key" ON "Appointment"("cancelTokenHash");

-- CreateIndex
CREATE INDEX "Appointment_siteId_startsAt_idx" ON "Appointment"("siteId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_id_siteId_key" ON "Appointment"("id", "siteId");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_leadId_siteId_key" ON "Appointment"("leadId", "siteId");

-- AddForeignKey
ALTER TABLE "AppointmentSettings" ADD CONSTRAINT "AppointmentSettings_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_leadId_siteId_fkey" FOREIGN KEY ("leadId", "siteId") REFERENCES "Lead"("id", "siteId") ON DELETE CASCADE ON UPDATE CASCADE;
