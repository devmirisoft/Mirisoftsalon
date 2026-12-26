import request from "supertest";
import { app } from "../app.js";
import { prisma } from "../config/prisma.js";
import { generateAccessToken } from "../utils/jwt.js";

const auth = (token: string) => ({
  Authorization: `Bearer ${token}`,
});

describe("Staff code generation", () => {
  it("numbers staff from S-101, even with the same phone suffix and joining day", async () => {
    const stamp = Date.now();
    const superAdmin = await prisma.user.create({
      data: {
        name: "Staff Code Super Admin",
        email: `staff-code-${stamp}@example.com`,
        passwordHash: "not-used",
        role: "SUPER_ADMIN",
      },
    });
    const token = generateAccessToken({
      userId: superAdmin.id,
      role: superAdmin.role,
    });

    const salon = await request(app)
      .post("/api/salons")
      .set(auth(token))
      .send({
        name: "Sassy Salon",
      });

    expect(salon.status).toBe(201);

    const staff = await request(app)
      .post("/api/staff")
      .set(auth(token))
      .send({
        name: "Wednesday Staff",
        email: `wednesday-staff-${stamp}@example.com`,
        phone: "9876543809",
        jobRole: "Stylist",
        workingFrom: "10:00",
        workingTo: "19:00",
        weekOff: "MONDAY",
        baseSalary: 20000,
        salaryType: "MONTHLY",
        workingDaysPerMonth: 26,
        joiningDate: "2026-06-03T10:00:00.000Z",
        salonId: salon.body.data.id,
      });

    expect(staff.status).toBe(201);
    expect(staff.body.data.staffCode).toBe("S-101");
    expect(staff.body.data.joiningDate).toBe("2026-06-03T10:00:00.000Z");

    const second = await request(app)
      .post("/api/staff")
      .set(auth(token))
      .send({
        name: "Second Staff",
        email: `second-staff-${stamp}@example.com`,
        phone: "9000000809",
        jobRole: "Stylist",
        workingFrom: "10:00",
        workingTo: "19:00",
        weekOff: "TUESDAY",
        baseSalary: 20000,
        salaryType: "MONTHLY",
        workingDaysPerMonth: 26,
        joiningDate: "2026-06-03T12:00:00.000Z",
        salonId: salon.body.data.id,
      });

    expect(second.status).toBe(201);
    expect(second.body.data.staffCode).toBe("S-102");
  });
});
