-- AlterTable
ALTER TABLE "CustomerMembership" ADD COLUMN     "priceSnapshot" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "walletCreditSnapshot" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "paymentMethod" "PaymentMethod",
ADD COLUMN     "paymentReference" TEXT,
ADD COLUMN     "soldByStaffId" TEXT;

-- CreateIndex
CREATE INDEX "CustomerMembership_soldByStaffId_idx" ON "CustomerMembership"("soldByStaffId");

-- AddForeignKey
ALTER TABLE "CustomerMembership" ADD CONSTRAINT "CustomerMembership_soldByStaffId_fkey" FOREIGN KEY ("soldByStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill value snapshots from the plan so existing rows show real numbers.
UPDATE "CustomerMembership" cm
SET "priceSnapshot" = m."price",
    "walletCreditSnapshot" = cm."walletCredited"
FROM "Membership" m
WHERE m."id" = cm."membershipId";
