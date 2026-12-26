import assert from "node:assert/strict";
import { averagePerInvoice } from "./job-cart.service.js";

// A customer with no bills must read as zero, not NaN.
assert.equal(averagePerInvoice(0, 0), 0);
assert.equal(averagePerInvoice(500, 0), 0);

assert.equal(averagePerInvoice(1000, 4), 250);
assert.equal(averagePerInvoice(100, 3), 100 / 3);

console.log("job-cart-customer-spend ok");
