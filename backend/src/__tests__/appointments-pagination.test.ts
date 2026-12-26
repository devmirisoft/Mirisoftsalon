import request from "supertest";

import { app } from "../app.js";
import { prisma } from "../config/prisma.js";
import { generateAccessToken } from "../utils/jwt.js";

const HOUR = 60 * 60 * 1000;
const BASE = Date.parse("2031-01-01T00:00:00.000Z");

const seedSalon = async (name: string, appointments: number) => {
  const salon = await prisma.salon.create({
    data: { name, salonCode: `${name}-code` },
  });
  const customer = await prisma.customer.create({
    data: {
      name: `${name} customer`,
      phone: "9000000000",
      customerCode: `${name}-CUS`,
      salonId: salon.id,
    },
  });
  await prisma.appointment.createMany({
    data: Array.from({ length: appointments }, (_, index) => {
      // Pairs share a start time, so paging has to survive ties.
      const start = BASE + Math.floor(index / 2) * 24 * HOUR;
      return {
        appointmentCode: `${name}-${index}`,
        salonId: salon.id,
        customerId: customer.id,
        startTime: new Date(start),
        endTime: new Date(start + HOUR),
      };
    }),
  });
  return salon;
};

const createToken = async (role: "SUPER_ADMIN" | "SALON_ADMIN", salonId?: string) => {
  const user = await prisma.user.create({
    data: {
      name: role,
      email: `${role.toLowerCase()}@example.com`,
      passwordHash: "not-used",
      role,
      ...(salonId ? { salonId } : {}),
    },
  });
  return generateAccessToken({
    userId: user.id,
    role: user.role,
    ...(salonId ? { salonId } : {}),
  });
};

describe("GET /api/appointments paging", () => {
  it("returns chunks of 10, keeps tenants apart, and stays unpaged by default", async () => {
    const salon = await seedSalon("PageA", 23);
    await seedSalon("PageB", 4);
    const adminToken = await createToken("SALON_ADMIN", salon.id);
    const superToken = await createToken("SUPER_ADMIN");
    const list = (token: string, query: Record<string, string | number> = {}) =>
      request(app)
        .get("/api/appointments")
        .query(query)
        .set("Authorization", `Bearer ${token}`);

    const ids: string[] = [];
    for (const [page, size] of [[1, 10], [2, 10], [3, 3]] as const) {
      const res = await list(adminToken, { page, limit: 10, sort: "desc" });
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(size);
      expect(res.body.pagination).toEqual({
        page,
        limit: 10,
        total: 23,
        totalPages: 3,
      });
      ids.push(...res.body.data.map((item: { id: string }) => item.id));
    }
    expect(new Set(ids).size).toBe(23);

    const unpaged = await list(adminToken);
    expect(unpaged.body.data).toHaveLength(23);
    expect(unpaged.body.pagination).toBeUndefined();

    const range = {
      from: "2031-01-02",
      to: "2031-01-03",
    };
    const ranged = await list(adminToken, { ...range, page: 1, limit: 10 });
    expect(ranged.body.pagination.total).toBe(4);

    expect((await list(superToken)).body.data).toHaveLength(27);
    const superRanged = await list(superToken, { ...range, page: 1, limit: 10 });
    expect(superRanged.body.pagination.total).toBe(6);
    const superStatus = await list(superToken, { status: "COMPLETED" });
    expect(superStatus.body.data).toHaveLength(0);

    // Job carts share the table; the calendar leaves them out of its chunks.
    await prisma.appointment.updateMany({
      where: { appointmentCode: "PageA-0" },
      data: { walkInJobCart: true },
    });
    const booked = await list(adminToken, { excludeJobCarts: "true", page: 1, limit: 10 });
    expect(booked.body.pagination.total).toBe(22);

    expect((await list(adminToken, { page: 0 })).status).toBe(400);
  });
});
