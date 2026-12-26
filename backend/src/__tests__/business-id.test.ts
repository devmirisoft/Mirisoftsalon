import { buildSalonCode, salonInitials } from "../utils/business-id.js";

describe("business ID formatting", () => {
  const createdAt = new Date("2026-07-04T09:00:25.123Z");

  it("formats salon codes and single-word initials", () => {
    expect(salonInitials("Radiance")).toBe("RAD");
    expect(
      buildSalonCode({
        salonName: "Glam Lounge",
        date: createdAt,
        timezone: "Asia/Kolkata",
      })
    ).toBe("GL14302512304072026");
  });
});
