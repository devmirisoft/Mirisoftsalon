import assert from "node:assert/strict";
import { assertNotPast } from "./job-cart.service.js";

// A cart stamped "now" by the client is already seconds old once the request
// lands, so it must still pass.
assert.doesNotThrow(() => assertNotPast(new Date(Date.now() - 30_000)));
assert.doesNotThrow(() => assertNotPast(new Date()));
assert.doesNotThrow(() => assertNotPast(new Date(Date.now() + 3_600_000)));

// Genuine backdating past the grace window is still rejected.
assert.throws(() => assertNotPast(new Date(Date.now() - 10 * 60_000)), {
  message: "Job cart start time cannot be in the past",
});

console.log("job-cart start time ok");
