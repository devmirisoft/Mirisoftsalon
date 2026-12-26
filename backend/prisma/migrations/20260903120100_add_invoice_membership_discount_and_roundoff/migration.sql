-- Membership share of the discount, kept apart from manual and coupon
-- discounts so the receipt can show it on its own line.
ALTER TABLE "Invoice" ADD COLUMN "membershipDiscountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- Rounds the payable to the nearest rupee so no bill asks for paise.
ALTER TABLE "Invoice" ADD COLUMN "roundOffAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;
