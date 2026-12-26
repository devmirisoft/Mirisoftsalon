import { Prisma } from "../../generated/prisma/client.js";

const ZERO = new Prisma.Decimal(0);
const ONE_HUNDRED = new Prisma.Decimal(100);
type DecimalInput = string | number | Prisma.Decimal;

export type GstSalonSettings = {
  gstEnabled: boolean;
  gstNumber: string | null;
  gstLegalName: string | null;
  gstStateCode: string | null;
  serviceGstRate: Prisma.Decimal;
  productGstRate: Prisma.Decimal;
};

export type GstInvoiceLineInput = {
  id?: string;
  itemType?: string;
  quantity: number | Prisma.Decimal;
  unitPrice: Prisma.Decimal;
};

export type GstInvoiceInput = {
  invoiceType: string;
  discountAmount: Prisma.Decimal;
  couponDiscountAmount: Prisma.Decimal;
  processingFeeAmount: Prisma.Decimal;
  items: GstInvoiceLineInput[];
  /**
   * Membership discount, which by policy applies to service lines only -- a
   * product is sold at full price even to a member. Omit it and every
   * discount spreads pro rata across all lines as before.
   */
  membershipDiscountAmount?: Prisma.Decimal;
  /** Rounds the payable to the nearest rupee. Off unless asked for. */
  roundTotal?: boolean;
};

export type GstLineSnapshot = {
  taxableAmount: Prisma.Decimal;
  gstRateSnapshot: Prisma.Decimal;
  gstAmount: Prisma.Decimal;
  totalWithTax: Prisma.Decimal;
  taxPercent: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
};

export type GstInvoiceCalculation = {
  subtotalAmount: Prisma.Decimal;
  serviceTaxableAmount: Prisma.Decimal;
  productTaxableAmount: Prisma.Decimal;
  serviceGstAmount: Prisma.Decimal;
  productGstAmount: Prisma.Decimal;
  totalGstAmount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  roundOffAmount: Prisma.Decimal;
  gstNumberSnapshot: string | null;
  gstLegalNameSnapshot: string | null;
  gstStateCodeSnapshot: string | null;
  gstEnabledSnapshot: boolean;
  lines: GstLineSnapshot[];
};

const money = (value: DecimalInput) =>
  new Prisma.Decimal(value).toDecimalPlaces(2);

const rate = (value: DecimalInput) =>
  new Prisma.Decimal(value).toDecimalPlaces(2);

const isProductLine = (itemType?: string) => itemType === "PRODUCT";

export const calculateInvoiceGst = (
  invoice: GstInvoiceInput,
  settings: GstSalonSettings
): GstInvoiceCalculation => {
  const grossLines = invoice.items.map((item) =>
    money(new Prisma.Decimal(item.quantity).mul(item.unitPrice))
  );
  const subtotalAmount = money(
    grossLines.reduce((sum, value) => sum.plus(value), ZERO)
  );
  const serviceSubtotal = money(
    grossLines.reduce(
      (sum, value, index) =>
        isProductLine(invoice.items[index]?.itemType) ? sum : sum.plus(value),
      ZERO
    )
  );
  // Membership money comes off services only; everything else spreads across
  // every line. Each pool is capped by the base it is allowed to touch.
  const membershipDiscount = Prisma.Decimal.min(
    money(invoice.membershipDiscountAmount ?? ZERO),
    serviceSubtotal
  );
  // discountAmount arrives already including the membership share, so take it
  // back out. A membership share that services cannot absorb is dropped, never
  // spilled onto products.
  const requestedMembership = money(invoice.membershipDiscountAmount ?? ZERO);
  const generalDiscount = Prisma.Decimal.min(
    money(invoice.discountAmount.plus(invoice.couponDiscountAmount)).minus(
      requestedMembership
    ),
    subtotalAmount.minus(membershipDiscount)
  );
  const totalDiscount = Prisma.Decimal.max(
    generalDiscount,
    ZERO
  ).plus(membershipDiscount);
  const gstEnabled =
    settings.gstEnabled && invoice.invoiceType === "GST_INVOICE";

  const lastServiceIndex = invoice.items.reduce(
    (last, item, index) => (isProductLine(item.itemType) ? last : index),
    -1
  );
  let allocatedGeneral = ZERO;
  let allocatedMembership = ZERO;
  const lines = invoice.items.map((item, index) => {
    const gross = grossLines[index] ?? ZERO;
    // Last eligible line absorbs the rounding remainder so the shares always
    // add back up to the pool exactly.
    const generalShare =
      index === invoice.items.length - 1
        ? money(Prisma.Decimal.max(generalDiscount, ZERO).minus(allocatedGeneral))
        : subtotalAmount.isZero()
          ? ZERO
          : money(
              gross
                .mul(Prisma.Decimal.max(generalDiscount, ZERO))
                .div(subtotalAmount)
            );
    allocatedGeneral = allocatedGeneral.plus(generalShare);
    const membershipShare = isProductLine(item.itemType)
      ? ZERO
      : index === lastServiceIndex
        ? money(membershipDiscount.minus(allocatedMembership))
        : serviceSubtotal.isZero()
          ? ZERO
          : money(gross.mul(membershipDiscount).div(serviceSubtotal));
    allocatedMembership = allocatedMembership.plus(membershipShare);
    const discountShare = generalShare.plus(membershipShare);
    const taxableAmount = Prisma.Decimal.max(
      gross.minus(discountShare),
      ZERO
    ).toDecimalPlaces(2);
    const gstRateSnapshot = gstEnabled
      ? rate(isProductLine(item.itemType) ? settings.productGstRate : settings.serviceGstRate)
      : ZERO;
    const gstAmount = taxableAmount
      .mul(gstRateSnapshot)
      .div(ONE_HUNDRED)
      .toDecimalPlaces(2);
    const totalWithTax = taxableAmount.plus(gstAmount).toDecimalPlaces(2);

    return {
      taxableAmount,
      gstRateSnapshot,
      gstAmount,
      totalWithTax,
      taxPercent: gstRateSnapshot,
      taxAmount: gstAmount,
      lineTotal: totalWithTax,
    };
  });

  const serviceTaxableAmount = money(
    lines.reduce(
      (sum, line, index) =>
        isProductLine(invoice.items[index]?.itemType)
          ? sum
          : sum.plus(line.taxableAmount),
      ZERO
    )
  );
  const productTaxableAmount = money(
    lines.reduce(
      (sum, line, index) =>
        isProductLine(invoice.items[index]?.itemType)
          ? sum.plus(line.taxableAmount)
          : sum,
      ZERO
    )
  );
  const serviceGstAmount = money(
    lines.reduce(
      (sum, line, index) =>
        isProductLine(invoice.items[index]?.itemType)
          ? sum
          : sum.plus(line.gstAmount),
      ZERO
    )
  );
  const productGstAmount = money(
    lines.reduce(
      (sum, line, index) =>
        isProductLine(invoice.items[index]?.itemType)
          ? sum.plus(line.gstAmount)
          : sum,
      ZERO
    )
  );
  const totalGstAmount = money(serviceGstAmount.plus(productGstAmount));
  const taxableAmount = money(serviceTaxableAmount.plus(productTaxableAmount));
  const grossPayable = money(
    taxableAmount.plus(totalGstAmount).plus(invoice.processingFeeAmount)
  );
  const totalAmount = invoice.roundTotal
    ? grossPayable.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
    : grossPayable;
  const roundOffAmount = money(totalAmount.minus(grossPayable));

  if (taxableAmount.isNegative() || totalGstAmount.isNegative() || totalAmount.isNegative()) {
    throw Object.assign(new Error("Invoice totals cannot be negative"), {
      status: 400,
    });
  }

  return {
    subtotalAmount,
    serviceTaxableAmount,
    productTaxableAmount,
    serviceGstAmount,
    productGstAmount,
    totalGstAmount,
    taxableAmount,
    totalAmount,
    roundOffAmount,
    gstNumberSnapshot: gstEnabled ? settings.gstNumber : null,
    gstLegalNameSnapshot: gstEnabled ? settings.gstLegalName : null,
    gstStateCodeSnapshot: gstEnabled ? settings.gstStateCode : null,
    gstEnabledSnapshot: gstEnabled,
    lines,
  };
};
