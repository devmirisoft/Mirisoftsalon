import assert from "node:assert/strict";
import { createJobCartSchema } from "./job-cart.validation.js";

// Price is optional per row and falls back to the catalog when omitted.
const base = {
  branchId: "11111111-1111-4111-8111-111111111111",
  customerName: "Ada",
  phone: "9876543210",
  startTime: new Date().toISOString(),
  serviceIds: [],
};
const svc = "22222222-2222-4222-8222-222222222222";

const withPrice = createJobCartSchema.parse({
  ...base,
  serviceItems: [{ serviceId: svc, price: "150.5" }],
});
assert.equal(withPrice.serviceItems?.[0]?.price, 150.5);

const withoutPrice = createJobCartSchema.parse({
  ...base,
  serviceItems: [{ serviceId: svc }],
});
assert.equal(withoutPrice.serviceItems?.[0]?.price, undefined);

assert.throws(() =>
  createJobCartSchema.parse({
    ...base,
    serviceItems: [{ serviceId: svc, price: -1 }],
  })
);

console.log("job-cart price override: ok");
