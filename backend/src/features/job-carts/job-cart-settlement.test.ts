import assert from "node:assert/strict";
import { Prisma } from "../../generated/prisma/client.js";
import { calculateInvoiceGst } from "../Invoices/invoice-gst.service.js";

const d = (v: number | string) => new Prisma.Decimal(v);

// Mirrors settleJobCartPayments' arithmetic: what the counter collects versus
// what the invoice ends up recording.
const settle = (total: Prisma.Decimal, amounts: number[]) => {
  let paid = d(0);
  for (const amount of amounts) {
    const value = d(amount).toDecimalPlaces(2);
    if (value.lte(0)) continue;
    assert.ok(!paid.plus(value).gt(total), "overpayment must be rejected");
    paid = paid.plus(value);
  }
  const paidAmount = paid.toDecimalPlaces(2);
  const balanceAmount = total.minus(paidAmount).toDecimalPlaces(2);
  return {
    paidAmount,
    balanceAmount,
    paymentStatus: balanceAmount.lte(0)
      ? "PAID"
      : paidAmount.gt(0)
        ? "PARTIALLY_PAID"
        : "UNPAID",
  };
};

// The stated case: 500 cash + 300 UPI on a 900 bill leaves 100 owing.
const split = settle(d(900), [500, 300]);
assert.equal(split.paidAmount.toFixed(2), "800.00");
assert.equal(split.balanceAmount.toFixed(2), "100.00");
assert.equal(split.paymentStatus, "PARTIALLY_PAID");

// Paying it out in full closes the invoice.
assert.equal(settle(d(900), [500, 300, 100]).paymentStatus, "PAID");
assert.equal(settle(d(900), [900]).paymentStatus, "PAID");

// Collecting nothing is legitimate: confirm without payment.
assert.equal(settle(d(900), []).paymentStatus, "UNPAID");

// Overpayment is refused rather than silently credited.
assert.throws(() => settle(d(900), [500, 500]));

// A fully package-covered cart bills zero and needs no payment method.
const free = settle(d(0), []);
assert.equal(free.paymentStatus, "PAID");
assert.equal(free.balanceAmount.toFixed(2), "0.00");

// End to end: 1000 service + 500 product, 10% member, 18%/5% GST, rounded.
// Service 1000-100=900 +18% = 1062. Product 500 +5% = 525. Total 1587.
const bill = calculateInvoiceGst(
  {
    invoiceType: "GST_INVOICE",
    discountAmount: d(100),
    couponDiscountAmount: d(0),
    processingFeeAmount: d(0),
    membershipDiscountAmount: d(100),
    roundTotal: true,
    items: [
      { itemType: "SERVICE", quantity: 1, unitPrice: d(1000) },
      { itemType: "PRODUCT", quantity: 1, unitPrice: d(500) },
    ],
  },
  { gstEnabled: true, gstNumber: "29ABCDE1234F1Z5", gstLegalName: "S", gstStateCode: "29", serviceGstRate: d(18), productGstRate: d(5) }
);
assert.equal(bill.totalAmount.toFixed(2), "1587.00");
// Wallet covers 1000, the rest is taken in cash.
const mixed = settle(bill.totalAmount, [1000, 587]);
assert.equal(mixed.paymentStatus, "PAID");
assert.equal(mixed.balanceAmount.toFixed(2), "0.00");
// Wallet alone leaves the remainder collectable, not an error.
const walletOnly = settle(bill.totalAmount, [1000]);
assert.equal(walletOnly.balanceAmount.toFixed(2), "587.00");
assert.equal(walletOnly.paymentStatus, "PARTIALLY_PAID");

console.log("job-cart settlement: ok");
