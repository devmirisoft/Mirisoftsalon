-- CreateTable
CREATE TABLE "counters" (
    "key" TEXT NOT NULL,
    "financial_year" TEXT NOT NULL DEFAULT '',
    "last_number" INTEGER NOT NULL,

    CONSTRAINT "counters_pkey" PRIMARY KEY ("key","financial_year")
);
