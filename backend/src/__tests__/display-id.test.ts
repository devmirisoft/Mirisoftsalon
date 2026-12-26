import crypto from "node:crypto";
import { jest } from "@jest/globals";
import request from "supertest";
import { app } from "../app.js";
import { prisma } from "../config/prisma.js";
import {
  financialYear,
  nextCode,
  nextInvoiceCode,
  randomTicketCode,
} from "../utils/business-id.js";
import { generateAccessToken } from "../utils/jwt.js";

const YEAR = financialYear(new Date());

const setup = async () => {
  const salon = await prisma.salon.create({
    data: { name: "Glam Beauty", salonCode: "GB-1", timezone: "Asia/Kolkata" },
  });
  const branch = await prisma.branch.create({
    data: { name: "Main", salonId: salon.id },
  });
  const admin = await prisma.user.create({
    data: {
      name: "Admin",
      email: "admin@display-id.test",
      passwordHash: "not-used",
      role: "SALON_ADMIN",
      salonId: salon.id,
    },
  });
  const token = generateAccessToken({
    userId: admin.id,
    role: admin.role,
    salonId: salon.id,
  });
  const api = (method: "get" | "post", path: string) =>
    request(app)[method](path).set("Authorization", `Bearer ${token}`);
  return { salon, branch, admin, api };
};

const bookedService = async (salonId: string, branchId: string) => {
  const mainService = await prisma.mainService.create({
    data: { name: "Hair", salonId },
  });
  return prisma.service.create({
    data: {
      name: "Cut",
      price: 500,
      durationValue: 30,
      durationUnit: "MINUTES",
      salonId,
      branchId,
      mainServiceId: mainService.id,
    },
  });
};

describe("display IDs", () => {
  it("numbers 50 invoices created at once with no duplicates and no gaps", async () => {
    const { salon, branch, api } = await setup();
    const service = await bookedService(salon.id, branch.id);
    const customer = await prisma.customer.create({
      data: {
        // An old-format record, left exactly as it was.
        customerCode: "ABM100001",
        name: "Old Customer",
        phone: "9876500000",
        salonId: salon.id,
        branchId: branch.id,
      },
    });
    const start = new Date();
    const appointments = await Promise.all(
      Array.from({ length: 50 }, (_, index) =>
        prisma.appointment.create({
          data: {
            appointmentCode: `GBAPT-OLD-${index}`,
            salonId: salon.id,
            branchId: branch.id,
            customerId: customer.id,
            startTime: start,
            endTime: new Date(start.getTime() + 30 * 60_000),
            totalDurationMinutes: 30,
            estimatedAmount: 500,
            status: "COMPLETED",
            services: {
              create: [
                { serviceId: service.id, serviceName: "Cut", price: 500 },
              ],
            },
          },
        })
      )
    );

    const responses = await Promise.all(
      appointments.map((appointment) =>
        api(
          "post",
          `/api/invoices/from-appointment/${appointment.id}`
        ).send({ invoiceType: "BILL_OF_SUPPLY" })
      )
    );

    expect(responses.map((response) => response.status)).toEqual(
      Array(50).fill(201)
    );
    const saved = await prisma.invoice.findMany({
      orderBy: { invoiceCode: "asc" },
      select: { invoiceCode: true },
    });
    expect(saved.map((invoice) => invoice.invoiceCode)).toEqual(
      Array.from(
        { length: 50 },
        (_, index) => `GB/${YEAR}/${String(index + 1).padStart(5, "0")}`
      )
    );
  }, 60_000);

  it("gives a number back when the save fails", async () => {
    const { salon } = await setup();
    const take = () =>
      prisma.$transaction((tx) => nextInvoiceCode(tx, salon, new Date()));

    expect(await take()).toBe(`GB/${YEAR}/00001`);
    await expect(
      prisma.$transaction(async (tx) => {
        expect(await nextInvoiceCode(tx, salon, new Date())).toBe(
          `GB/${YEAR}/00002`
        );
        throw new Error("save failed");
      })
    ).rejects.toThrow("save failed");
    expect(await take()).toBe(`GB/${YEAR}/00002`);
  });

  it("restarts invoices at midnight IST on 1 April, within 16 characters", async () => {
    const { salon } = await setup();
    const lastMoment = new Date("2027-03-31T18:29:59.999Z");
    const midnight = new Date("2027-03-31T18:30:00.000Z");
    const long = { id: salon.id, name: "The Salon Junction Center" };

    await prisma.$transaction(async (tx) => {
      expect(await nextInvoiceCode(tx, salon, lastMoment)).toBe("GB/26-27/00001");
      expect(await nextInvoiceCode(tx, salon, lastMoment)).toBe("GB/26-27/00002");
      expect(await nextInvoiceCode(tx, salon, midnight)).toBe("GB/27-28/00001");
      await tx.counter.update({
        where: {
          key_financialYear: {
            key: `${salon.id}:INVOICE`,
            financialYear: "27-28",
          },
        },
        data: { lastNumber: 999_998 },
      });
      const last = await nextInvoiceCode(tx, long, midnight);
      expect(last).toBe("TSJ/27-28/999999");
      expect(last).toHaveLength(16);
    });
    expect(financialYear(new Date("2099-12-31T00:00:00Z"))).toBe("99-00");
  });

  it("starts each series at its own number, separately for each salon", async () => {
    const { salon } = await setup();
    const other = await prisma.salon.create({
      data: { name: "Other", salonCode: "OT-1" },
    });
    await prisma.$transaction(async (tx) => {
      expect(await nextCode(tx, salon.id, "APPOINTMENT")).toBe("A-1001");
      expect(await nextCode(tx, salon.id, "APPOINTMENT")).toBe("A-1002");
      expect(await nextCode(tx, salon.id, "JOB_CART")).toBe("J-1001");
      expect(await nextCode(tx, salon.id, "CUSTOMER")).toBe("C-1001");
      expect(await nextCode(tx, salon.id, "PURCHASE")).toBe("P-1001");
      expect(await nextCode(tx, salon.id, "RETAIL_SALE")).toBe("R-1001");
      expect(await nextCode(tx, salon.id, "EXPENSE")).toBe("E-1001");
      expect(await nextCode(tx, salon.id, "STAFF")).toBe("S-101");
      expect(await nextCode(tx, other.id, "APPOINTMENT")).toBe("A-1001");
    });
  });

  it("numbers customers, expenses and job carts through the API", async () => {
    const { salon, branch, api } = await setup();
    const service = await bookedService(salon.id, branch.id);

    const customers = await Promise.all(
      [1, 2, 3, 4, 5].map((n) =>
        api("post", "/api/customers").send({
          name: `Customer ${n}`,
          phone: `987650000${n}`,
        })
      )
    );
    expect(
      customers.map((response) => response.body.data?.customerCode).sort()
    ).toEqual(["C-1001", "C-1002", "C-1003", "C-1004", "C-1005"]);

    const expense = await api("post", "/api/expenses").send({
      title: "Tea",
      amount: 50,
      category: "Office",
    });
    expect(expense.status).toBe(201);
    expect(expense.body.data.expenseCode).toBe("E-1001");

    const cart = await api("post", "/api/job-carts").send({
      branchId: branch.id,
      customerName: "Walk In",
      phone: "9876512345",
      serviceIds: [service.id],
    });
    expect(cart.status).toBe(201);
    const saved = await prisma.appointment.findFirstOrThrow({
      where: { walkInJobCart: true },
      include: { customer: true, invoice: true },
    });
    expect(saved.appointmentCode).toBe("J-1001");
    expect(saved.customer.customerCode).toBe("C-1006");
    expect(saved.invoice?.invoiceCode).toBe(`GB/${YEAR}/00001`);
  });

  it("finds memberships by old and new customer IDs", async () => {
    const { salon, api } = await setup();
    const membership = await prisma.membership.create({
      data: { name: "Gold", discountPercentage: 10, salonId: salon.id },
    });
    for (const [index, customerCode] of ["ABM100001", "C-1001"].entries()) {
      const customer = await prisma.customer.create({
        data: {
          customerCode,
          name: `Customer ${index}`,
          phone: `987650000${index}`,
          salonId: salon.id,
        },
      });
      await prisma.customerMembership.create({
        data: {
          customerId: customer.id,
          membershipId: membership.id,
          salonId: salon.id,
          membershipNameSnapshot: "Gold",
          discountPercentageSnapshot: 10,
          startsAt: new Date(),
        },
      });
    }
    for (const code of ["abm100001", "c-1001"]) {
      const found = await api("get", "/api/customer-memberships").query({
        search: code,
      });
      expect(found.status).toBe(200);
      expect(
        found.body.data.map(
          (row: { customer: { customerCode: string } }) =>
            row.customer.customerCode
        )
      ).toEqual([code.toUpperCase()]);
    }
  });
});

describe("support ticket codes", () => {
  const ticket = {
    title: "Cannot log in",
    description: "Wrong password every time",
    reporterEmail: "person@display-id.test",
  };
  const create = () =>
    request(app).post("/api/support-tickets/public").send(ticket);

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("uses six characters that cannot be misread", () => {
    for (let i = 0; i < 2000; i += 1) {
      expect(randomTicketCode()).toMatch(/^T-[2-9A-HJKMNP-Z]{6}$/);
    }
  });

  it("picks another code when the first already exists", async () => {
    const digits = [...Array(6).fill(0), ...Array(6).fill(0), ...Array(6).fill(1)];
    jest
      .spyOn(crypto, "randomInt")
      .mockImplementation((() => digits.shift()) as never);

    expect((await create()).body.data.ticketCode).toBe("T-222222");
    const second = await create();
    expect(second.status).toBe(201);
    expect(second.body.data.ticketCode).toBe("T-333333");
    expect(digits).toHaveLength(0);
  });

  it("looks up new codes in any case and old codes as they were", async () => {
    const code = (await create()).body.data.ticketCode as string;
    const oldCode = "TKT1790000000000ab12cd34";
    await prisma.supportTicket.create({
      data: { ...ticket, ticketCode: oldCode, source: "LOGIN_PAGE" },
    });
    for (const [typed, expected] of [
      [code, code],
      [code.toLowerCase(), code],
      [oldCode, oldCode],
    ]) {
      const found = await request(app)
        .get(`/api/support-tickets/public/${typed}`)
        .query({ email: ticket.reporterEmail });
      expect(found.status).toBe(200);
      expect(found.body.data.ticketCode).toBe(expected);
    }
  });

  it("limits public lookups", async () => {
    const lookup = () =>
      request(app)
        .get("/api/support-tickets/public/T-222222")
        .set("x-test-rate-limit", "enforce")
        .query({ email: ticket.reporterEmail });
    for (let i = 0; i < 30; i += 1) expect((await lookup()).status).toBe(404);
    expect((await lookup()).status).toBe(429);
  });
});
