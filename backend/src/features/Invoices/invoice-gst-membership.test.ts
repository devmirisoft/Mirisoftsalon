import assert from "node:assert/strict";
import { Prisma } from "../../generated/prisma/client.js";
import { calculateInvoiceGst } from "./invoice-gst.service.js";

const d = (v: number | string) => new Prisma.Decimal(v);
const settings = {
  gstEnabled: true,
  gstNumber: "29ABCDE1234F1Z5",
  gstLegalName: "Salon",
  gstStateCode: "29",
  serviceGstRate: d(18),
  productGstRate: d(5),
};

// A member buys a 1000 service and a 500 product. The 10% membership discount
// must touch the service only: 100 off, never 150.
const mixed = calculateInvoiceGst(
  {
    invoiceType: "GST_INVOICE",
    discountAmount: d(100),
    couponDiscountAmount: d(0),
    processingFeeAmount: d(0),
    membershipDiscountAmount: d(100),
    items: [
      { itemType: "SERVICE", quantity: 1, unitPrice: d(1000) },
      { itemType: "PRODUCT", quantity: 1, unitPrice: d(500) },
    ],
  },
  settings
);
assert.equal(mixed.serviceTaxableAmount.toFixed(2), "900.00");
assert.equal(mixed.productTaxableAmount.toFixed(2), "500.00", "product keeps full price for members");
assert.equal(mixed.serviceGstAmount.toFixed(2), "162.00");
assert.equal(mixed.productGstAmount.toFixed(2), "25.00");

// Membership cannot eat more than the services are worth.
const productOnly = calculateInvoiceGst(
  {
    invoiceType: "GST_INVOICE",
    discountAmount: d(50),
    couponDiscountAmount: d(0),
    processingFeeAmount: d(0),
    membershipDiscountAmount: d(50),
    items: [{ itemType: "PRODUCT", quantity: 1, unitPrice: d(500) }],
  },
  settings
);
assert.equal(productOnly.productTaxableAmount.toFixed(2), "500.00");
assert.equal(productOnly.totalAmount.toFixed(2), "525.00");

// Rounding: 900.276 must never reach the customer.
const rounded = calculateInvoiceGst(
  {
    invoiceType: "GST_INVOICE",
    discountAmount: d(0),
    couponDiscountAmount: d(0),
    processingFeeAmount: d(0),
    roundTotal: true,
    items: [{ itemType: "SERVICE", quantity: 1, unitPrice: d("763.37") }],
  },
  settings
);
assert.equal(rounded.totalAmount.toFixed(2), "901.00");
assert.equal(rounded.roundOffAmount.toFixed(2), "0.22");
assert.equal(
  rounded.taxableAmount.plus(rounded.totalGstAmount).plus(rounded.roundOffAmount).toFixed(2),
  rounded.totalAmount.toFixed(2),
  "round-off must reconcile lines to total"
);

// Manual + membership stacked: shares must add back to the pool exactly.
const stacked = calculateInvoiceGst(
  {
    invoiceType: "GST_INVOICE",
    discountAmount: d(150),
    couponDiscountAmount: d(0),
    processingFeeAmount: d(0),
    membershipDiscountAmount: d(100),
    items: [
      { itemType: "SERVICE", quantity: 1, unitPrice: d(700) },
      { itemType: "SERVICE", quantity: 1, unitPrice: d(300) },
      { itemType: "PRODUCT", quantity: 1, unitPrice: d(500) },
    ],
  },
  settings
);
assert.equal(
  stacked.serviceTaxableAmount.plus(stacked.productTaxableAmount).toFixed(2),
  "1350.00",
  "1500 gross less 150 total discount"
);

// Backwards compatibility: no membership field means the old pro-rata split.
const legacy = calculateInvoiceGst(
  {
    invoiceType: "GST_INVOICE",
    discountAmount: d(150),
    couponDiscountAmount: d(0),
    processingFeeAmount: d(0),
    items: [
      { itemType: "SERVICE", quantity: 1, unitPrice: d(1000) },
      { itemType: "PRODUCT", quantity: 1, unitPrice: d(500) },
    ],
  },
  settings
);
assert.equal(legacy.serviceTaxableAmount.toFixed(2), "900.00");
assert.equal(legacy.productTaxableAmount.toFixed(2), "450.00");

console.log("invoice-gst membership + rounding: ok");
