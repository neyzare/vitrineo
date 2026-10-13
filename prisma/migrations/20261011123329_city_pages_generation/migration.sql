-- CreateTable
CREATE TABLE "CityPagesGeneration" (
    "id" UUID NOT NULL,
    "siteId" UUID NOT NULL,
    "status" "AiGenerationStatus" NOT NULL DEFAULT 'QUEUED',
    "input" JSONB NOT NULL,
    "output" JSONB,
    "model" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "CityPagesGeneration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CityPagesGeneration_siteId_createdAt_idx" ON "CityPagesGeneration"("siteId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CityPagesGeneration_id_siteId_key" ON "CityPagesGeneration"("id", "siteId");

-- AddForeignKey
ALTER TABLE "CityPagesGeneration" ADD CONSTRAINT "CityPagesGeneration_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Une seule rédaction en cours par site (double clic, onglets).
CREATE UNIQUE INDEX "CityPagesGeneration_one_active_per_site" ON "CityPagesGeneration"("siteId") WHERE "status" IN ('QUEUED', 'RUNNING');
