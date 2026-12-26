import assert from "node:assert/strict";
import { Prisma } from "../../generated/prisma/client.js";
import { calculateInvoiceGst } from "../Invoices/invoice-gst.service.js";
import { addJobCartItemSchema } from "./job-cart.validation.js";

const decimal = (value: number | string) => new Prisma.Decimal(value);
const product = "33333333-3333-4333-8333-333333333333";

// Product items need a productId and default to quantity 1.
const parsed = addJobCartItemSchema.parse({
  itemType: "PRODUCT",
  productId: product,
});
assert.equal(parsed.quantity, 1);
assert.throws(() => addJobCartItemSchema.parse({ itemType: "PRODUCT" }));

// A job cart mixing a service and a product taxes each at the salon's own rate.
const settings = {
  gstEnabled: true,
  gstNumber: "29ABCDE1234F1Z5",
  gstLegalName: "Salon",
  gstStateCode: "29",
  serviceGstRate: decimal(5),
  productGstRate: decimal(18),
};
const calculation = calculateInvoiceGst(
  {
    invoiceType: "GST_INVOICE",
    discountAmount: decimal(0),
    couponDiscountAmount: decimal(0),
    processingFeeAmount: decimal(0),
    items: [
      { itemType: "SERVICE", quantity: 1, unitPrice: decimal(1000) },
      { itemType: "PRODUCT", quantity: 2, unitPrice: decimal(500) },
    ],
  },
  settings
);
assert.equal(calculation.serviceGstAmount.toString(), "50");
assert.equal(calculation.productGstAmount.toString(), "180");
assert.equal(calculation.totalAmount.toString(), "2230");

// Bill of supply charges no tax even when the salon has GST enabled.
const noGst = calculateInvoiceGst(
  {
    invoiceType: "BILL_OF_SUPPLY",
    discountAmount: decimal(0),
    couponDiscountAmount: decimal(0),
    processingFeeAmount: decimal(0),
    items: [{ itemType: "PRODUCT", quantity: 2, unitPrice: decimal(500) }],
  },
  settings
);
assert.equal(noGst.totalGstAmount.toString(), "0");

console.log("job-cart product + auto tax: ok");
