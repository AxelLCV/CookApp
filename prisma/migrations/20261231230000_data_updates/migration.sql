-- CreateTable
CREATE TABLE "data_updates" (
    "name" TEXT NOT NULL,
    "applied_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_updates_pkey" PRIMARY KEY ("name")
);
