import "dotenv/config";

import { randomUUID } from "node:crypto";

import { prisma } from "../src/config/prisma.js";
import { calculateInvoiceGst } from "../src/features/Invoices/invoice-gst.service.js";
import { generateSalarySlip } from "../src/features/salary-slips/salarySlip.service.js";
import { defaultSalonServices } from "../src/features/services/defaultServices.js";
import { Prisma } from "../src/generated/prisma/client.js";
import { buildBusinessCode } from "../src/utils/business-id.js";

/**
 * Fills the Test Salon with ~3 months of linked demo history: customers,
 * appointments, job carts, invoices, payments, memberships, packages, stock,
 * expenses, attendance and payroll.
 *
 * Run after seed-role-users.ts and seed-demo-data.ts. Those go through the API;
 * this writes directly because the API rightly refuses back-dated job carts and
 * memberships. Everything lands in one transaction, and the script refuses to
 * run once the salon has customers, so it can never touch real records.
 */

const DAY = 86_400_000;
const MIN = 60_000;
const NOW = new Date();
const HISTORY_DAYS = 86;
const FUTURE_DAYS = 10;

// Seeded so every run tells the same story.
let state = 20261;
const rand = () => {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
};
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** Calendar date in India, `offset` days from today. */
const dayKey = (offset: number) =>
  new Date(NOW.getTime() + 330 * MIN + offset * DAY).toISOString().slice(0, 10);
const at = (key: string, minutes: number) =>
  new Date(new Date(`${key}T00:00:00+05:30`).getTime() + minutes * MIN);
const dateOnly = (key: string) => new Date(`${key}T00:00:00.000Z`);
const weekday = (key: string) =>
  dateOnly(key).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

const NEW_STAFF = [
  { name: "Arjun Rao", jobRole: "Branch Manager", weekOff: "Sunday", branch: "Test Branch", login: "test_manager@test.com", salary: 38000 },
  { name: "Pooja Reddy", jobRole: "Receptionist", weekOff: "Tuesday", branch: "Test Branch", login: "test_receptionist@test.com", salary: 18000 },
  { name: "Karan Mehta", jobRole: "Hair Stylist", weekOff: "Wednesday", branch: "Test Branch", login: "test_staff@test.com", salary: 22000 },
  { name: "Meera Iyer", jobRole: "Beautician", weekOff: "Monday", branch: "Test Branch", salary: 21000 },
  { name: "Divya Menon", jobRole: "Beautician", weekOff: "Thursday", branch: "Koramangala Branch", salary: 21000 },
];

const SKILLS: Record<string, string[]> = {
  "Senior Hair Stylist": ["Hair"],
  "Hair Stylist": ["Hair"],
  Beautician: ["Skin", "Waxing", "Threading", "Makeup"],
  "Massage Therapist": ["Massage"],
  "Nail Technician": ["Nails"],
};

const FIRST = "Aarav Aditi Akash Ananya Aryan Bhavna Chirag Deepika Dev Esha Farhan Gauri Harsh Isha Jatin Kavya Kabir Lakshmi Manish Megha Mohit Naina Neha Nikhil Nisha Omkar Pallavi Pranav Preeti Raghav Rhea Ritika Rohan Sakshi Sameer Sanjana Shreya Siddharth Simran Sonal Suresh Swati Tanvi Tarun Trisha Uday Vandana Varun Vidya Yash".split(" ");
const LAST = "Agarwal Bhat Chopra Desai Gowda Gupta Hegde Jain Joshi Kapoor Khanna Kulkarni Malhotra Mishra Murthy Naidu Pillai Rao Saxena Shetty".split(" ");
const CUSTOMER_COUNT = 78;

const PLANS = [
  { name: "Silver", description: "5% off services, 6 months", discountPercentage: 5, durationMonths: 6, price: 1999, walletCreditAmount: 2200 },
  { name: "Gold", description: "10% off services, 1 year", discountPercentage: 10, durationMonths: 12, price: 4999, walletCreditAmount: 6000 },
  { name: "Platinum", description: "15% off services, 1 year", discountPercentage: 15, durationMonths: 12, price: 9999, walletCreditAmount: 12500 },
];

const PACKAGES: { name: string; category: string; price: number; items: [string, number][] }[] = [
  { name: "Hair Care Combo", category: "Hair Packages", price: 2999, items: [["Hair Cut", 3], ["Hair Spa", 3]] },
  { name: "Glow Facial Package", category: "Skin Packages", price: 3499, items: [["Basic Facial", 3], ["Cleanup", 3], ["Detan", 2]] },
  { name: "Relax & Rejuvenate", category: "Wellness Packages", price: 3999, items: [["Body Massage", 3], ["Head Massage", 3]] },
  { name: "Mani-Pedi Delight", category: "Nail Packages", price: 2999, items: [["Manicure", 3], ["Pedicure", 3]] },
];

const CONSUMABLES: [string, string, number][] = [
  ["Hair Wash", "Absolut Repair Shampoo", 0.05],
  ["Hair Wash", "Absolut Repair Conditioner", 0.05],
  ["Hair Spa", "Absolut Repair Conditioner", 0.1],
  ["Hair Color", "Koleston Hair Colour Tube", 1],
  ["Hair Color", "Developer 6% Peroxide", 0.1],
  ["Root Touch-up", "Koleston Hair Colour Tube", 1],
  ["Keratin Treatment", "Keratin Smoothing Cream", 0.2],
  ["Detan", "Face Bleach Cream", 0.1],
  ["Manicure", "Nail Polish Remover", 0.05],
  ["Pedicure", "Disposable Towel Pack", 0.05],
];

/** Products deliberately left under their alert level so the alerts have something to show. */
const LOW_STOCK: Record<string, number> = {
  "Blondor Bleach Powder": 1,
  "Nail Polish Remover": 3,
  "Keratin Smoothing Cream": 1,
};

const main = async () => {
  console.log(`Database: ${(process.env.DATABASE_URL ?? "").replace(/:\/\/[^@]*@/, "://***@")}`);

  const users = new Map((await prisma.user.findMany()).map((user) => [user.email, user]));
  const admin = users.get("test_admin@test.com");
  if (!admin?.salonId) throw new Error('Run "npm run seed:roles" first');
  const salonId = admin.salonId;
  const salon = await prisma.salon.findUniqueOrThrow({ where: { id: salonId } });
  const branches = await prisma.branch.findMany({ where: { salonId }, orderBy: { name: "asc" } });
  const existingStaff = await prisma.staff.findMany({ where: { salonId } });
  const products = await prisma.product.findMany({ where: { salonId }, include: { brand: true } });
  if (await prisma.customer.count({ where: { salonId } })) {
    throw new Error(`"${salon.name}" already has customers; refusing to seed on top of them`);
  }
  if (branches.length < 3 || existingStaff.length < 5 || products.length < 10) {
    throw new Error("Run scripts/seed-demo-data.ts first");
  }

  const createdById = admin.id;
  let codeSeq = 0;
  const code = (type: "APT" | "INV" | "EXP" | "PUR" | "RET" | "JC", date: Date) =>
    buildBusinessCode({
      salonName: salon.name,
      type,
      // Distinct milliseconds keep codes unique when two bills share a minute.
      date: new Date(date.getTime() + (++codeSeq % 60_000)),
      timezone: salon.timezone,
    });
  const branchByName = new Map(branches.map((branch) => [branch.name, branch]));
  const productByName = new Map(products.map((product) => [product.name, product]));

  // ---- Staff -------------------------------------------------------------
  const newStaff = NEW_STAFF.map((member, index) => {
    const branch = branchByName.get(member.branch);
    if (!branch) throw new Error(`Branch missing: ${member.branch}`);
    const userId = member.login ? (users.get(member.login)?.id ?? null) : null;
    return {
      id: randomUUID(),
      salonId,
      branchId: branch.id,
      userId,
      staffCode: `TS-04-1-0${11 + index}`,
      name: member.name,
      email: `${member.name.toLowerCase().replace(" ", ".")}@testsalon.com`,
      phone: `98451100${11 + index}`,
      jobRole: member.jobRole,
      workingFrom: "10:00",
      workingTo: "20:00",
      weekOff: member.weekOff,
      joiningDate: dateOnly("2025-04-07"),
      salary: member.salary,
    };
  });
  const staff = [
    ...existingStaff.map((row) => ({
      id: row.id,
      branchId: row.branchId,
      name: row.name,
      jobRole: row.jobRole,
      weekOff: row.weekOff,
      salary: row.jobRole.startsWith("Senior") ? 30000 : 22000,
    })),
    ...newStaff,
  ];
  const staffIn = (branchId: string) => staff.filter((row) => row.branchId === branchId);

  // ---- Leaves and attendance ---------------------------------------------
  const leaves: Prisma.StaffLeaveCreateManyInput[] = [];
  const onLeave = new Map<string, "PAID_LEAVE" | "UNPAID_LEAVE">();
  const LEAVES = [
    [0, -72, 2, "SICK_LEAVE", "APPROVED", "Viral fever"],
    [2, -58, 1, "CASUAL_LEAVE", "APPROVED", "Family function"],
    [6, -45, 3, "PAID_LEAVE", "APPROVED", "Going to hometown"],
    [3, -33, 1, "UNPAID_LEAVE", "APPROVED", "Personal work"],
    [7, -20, 2, "SICK_LEAVE", "APPROVED", "Dental surgery"],
    [4, -12, 2, "CASUAL_LEAVE", "REJECTED", "Short trip"],
    [1, 5, 2, "CASUAL_LEAVE", "PENDING", "Cousin's wedding"],
    [8, 7, 3, "PAID_LEAVE", "PENDING", "Family vacation"],
  ] as const;
  for (const [index, offset, days, leaveType, status, reason] of LEAVES) {
    const person = staff[index]!;
    const reviewed = status !== "PENDING";
    leaves.push({
      salonId,
      branchId: person.branchId,
      staffId: person.id,
      leaveType,
      startDate: dateOnly(dayKey(offset)),
      endDate: dateOnly(dayKey(offset + days - 1)),
      totalDays: days,
      reason,
      status,
      createdAt: at(dayKey(Math.min(offset - 4, -1)), 660),
      ...(reviewed ? { approvedById: createdById, approvedAt: at(dayKey(offset - 3), 700) } : {}),
      ...(status === "REJECTED" ? { rejectionReason: "Two team members already off on these dates" } : {}),
    });
    if (status === "APPROVED") {
      for (let day = 0; day < days; day += 1) {
        onLeave.set(
          `${person.id}|${dayKey(offset + day)}`,
          leaveType === "UNPAID_LEAVE" ? "UNPAID_LEAVE" : "PAID_LEAVE"
        );
      }
    }
  }

  const attendance: Prisma.StaffAttendanceCreateManyInput[] = [];
  const absent = new Set<string>();
  for (let offset = -HISTORY_DAYS; offset <= 0; offset += 1) {
    const key = dayKey(offset);
    if (at(key, 630) > NOW) continue;
    for (const person of staff) {
      const slot = `${person.id}|${key}`;
      const base = { salonId, branchId: person.branchId, staffId: person.id, date: dateOnly(key), markedById: createdById };
      const leave = onLeave.get(slot);
      if (weekday(key) === person.weekOff) {
        attendance.push({ ...base, status: "WEEK_OFF" });
      } else if (leave) {
        attendance.push({ ...base, status: leave });
      } else if (offset < 0 && rand() < 0.015) {
        absent.add(slot);
        attendance.push({ ...base, status: "ABSENT" });
      } else {
        const lateMinutes = rand() < 0.08 ? int(12, 28) : 0;
        const checkOut = at(key, 1200 + int(0, 15));
        attendance.push({
          ...base,
          status: lateMinutes ? "LATE" : "PRESENT",
          lateMinutes,
          checkInTime: at(key, 600 + (lateMinutes || -int(0, 12))),
          ...(checkOut <= NOW ? { checkOutTime: checkOut } : {}),
        });
      }
    }
  }

  // ---- Catalogue ---------------------------------------------------------
  const mainServices: Prisma.MainServiceCreateManyInput[] = [];
  const services: { id: string; salonId: string; mainServiceId: string; name: string; price: number; durationValue: number; durationUnit: "MINUTES" }[] = [];
  const servicesByGroup = new Map<string, typeof services>();
  for (const group of defaultSalonServices) {
    if (group.mainService === "Packages") continue;
    const mainServiceId = randomUUID();
    mainServices.push({ id: mainServiceId, salonId, name: group.mainService });
    const rows = group.services.map((service) => ({ ...service, id: randomUUID(), salonId, mainServiceId }));
    services.push(...rows);
    servicesByGroup.set(group.mainService, rows);
  }
  const serviceByName = new Map(services.map((service) => [service.name, service]));
  const consumables = CONSUMABLES.map(([service, product, quantity]) => ({
    salonId,
    serviceId: serviceByName.get(service)!.id,
    productId: productByName.get(product)!.id,
    quantity,
  }));

  const memberships = PLANS.map((plan) => ({ ...plan, id: randomUUID(), salonId }));
  const packageCategories = PACKAGES.map((entry) => ({ id: randomUUID(), salonId, name: entry.category, createdById }));
  const packages = PACKAGES.map((entry, index) => ({
    id: randomUUID(),
    salonId,
    categoryId: packageCategories[index]!.id,
    name: entry.name,
    description: entry.items.map(([name, quantity]) => `${quantity} x ${name}`).join(", "),
    totalPrice: entry.items.reduce((sum, [name, quantity]) => sum + serviceByName.get(name)!.price * quantity, 0),
    specialPrice: entry.price,
    validityDays: 180,
    createdById,
  }));
  const packageItems = packages.flatMap((entry, index) =>
    PACKAGES[index]!.items.map(([name, quantity]) => {
      const service = serviceByName.get(name)!;
      return {
        salonId,
        packageId: entry.id,
        serviceId: service.id,
        serviceNameSnapshot: name,
        quantity,
        priceSnapshot: service.price,
        durationMinutesSnapshot: service.durationValue,
      };
    })
  );

  // ---- Customers ---------------------------------------------------------
  const customers = Array.from({ length: CUSTOMER_COUNT }, (_, index) => {
    const name = `${FIRST[index % FIRST.length]} ${LAST[(index * 7 + Math.floor(index / FIRST.length)) % LAST.length]}`;
    // First 45 predate the history window; the rest walk in during it.
    const joinOffset =
      index < 45 ? -HISTORY_DAYS - int(5, 300) : -Math.floor(((CUSTOMER_COUNT - index) / 33) * (HISTORY_DAYS - 2));
    const birthday = index < 4 ? dayKey(index).slice(5) : `${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`;
    return {
      id: randomUUID(),
      salonId,
      branchId: branches[index % branches.length]!.id,
      customerCode: `ABM${100101 + index * 37}`,
      name,
      phone: `90000${String(10001 + index)}`,
      email: `${name.toLowerCase().replace(" ", ".")}${index + 1}@example.com`,
      dob: dateOnly(`${int(1975, 2003)}-${birthday === "02-29" ? "02-28" : birthday}`),
      anniversaryDate: rand() < 0.35 ? dateOnly(`${int(2008, 2024)}-${String(int(1, 12)).padStart(2, "0")}-${String(int(1, 28)).padStart(2, "0")}`) : null,
      customNotes: rand() < 0.25 ? pick(["Prefers evening slots", "Sensitive skin, patch test first", "Likes the same stylist every visit", "Allergic to ammonia-based colour", "Prefers WhatsApp reminders"]) : null,
      status: "REGULAR" as "REGULAR" | "PREMIUM" | "IRREGULAR",
      membershipId: null as string | null,
      outstandingAmount: 0,
      loyaltyPoints: 0,
      createdAt: at(dayKey(joinOffset), 590),
      joinOffset,
      lastVisit: -9999,
      visits: 0,
    };
  });

  // ---- Memberships: [customer, plan, start offset] -----------------------
  type Wallet = {
    row: Prisma.CustomerMembershipCreateManyInput & { id: string };
    startsAt: Date;
    expiresAt: Date;
    discount: number;
    credited: number;
    balance: number;
  };
  const wallets = new Map<string, Wallet>();
  const walletTransactions: Prisma.MembershipWalletTransactionCreateManyInput[] = [];
  const ENROLMENTS = [
    [0, 1, -80], [3, 2, -75], [5, 0, -70], [7, 1, -64], [10, 1, -58], [12, 2, -50], [14, 0, -46], [17, 1, -40],
    [20, 0, -34], [22, 1, -28], [25, 2, -21], [28, 1, -15], [31, 0, -9], [34, 1, -4],
    [36, 0, -179], [38, 0, -176], [41, 0, -210], [43, 0, -200],
  ] as const;
  for (const [customerIndex, planIndex, offset] of ENROLMENTS) {
    const customer = customers[customerIndex]!;
    const plan = memberships[planIndex]!;
    const startsAt = at(dayKey(offset), 780);
    if (customer.createdAt > startsAt) customer.createdAt = new Date(startsAt.getTime() - 30 * DAY);
    const expiresAt = new Date(startsAt);
    expiresAt.setUTCMonth(expiresAt.getUTCMonth() + plan.durationMonths);
    const seller = pick(staffIn(customer.branchId));
    const id = randomUUID();
    wallets.set(customer.id, {
      startsAt,
      expiresAt,
      discount: plan.discountPercentage,
      credited: plan.walletCreditAmount,
      balance: plan.walletCreditAmount,
      row: {
        id,
        salonId,
        branchId: customer.branchId,
        customerId: customer.id,
        membershipId: plan.id,
        membershipNameSnapshot: plan.name,
        discountPercentageSnapshot: plan.discountPercentage,
        durationMonthsSnapshot: plan.durationMonths,
        priceSnapshot: plan.price,
        walletCreditSnapshot: plan.walletCreditAmount,
        startsAt,
        expiresAt,
        paymentMethod: pick(["UPI", "CARD", "CASH"] as const),
        soldByStaffId: seller.id,
        assignedById: createdById,
        createdAt: startsAt,
      },
    });
    walletTransactions.push({
      salonId,
      branchId: customer.branchId,
      customerId: customer.id,
      customerMembershipId: id,
      type: "PURCHASE_CREDIT",
      credit: plan.walletCreditAmount,
      balanceAfter: plan.walletCreditAmount,
      narration: `Wallet credit on ${plan.name} purchase`,
      createdById,
      createdAt: startsAt,
    });
  }

  // ---- Appointments, job carts, invoices, payments -----------------------
  const appointments: Prisma.AppointmentCreateManyInput[] = [];
  const appointmentServices: Prisma.AppointmentServiceCreateManyInput[] = [];
  const statusHistory: Prisma.AppointmentStatusHistoryCreateManyInput[] = [];
  const invoices: Prisma.InvoiceCreateManyInput[] = [];
  const invoiceItems: Prisma.InvoiceItemCreateManyInput[] = [];
  const payments: (Prisma.PaymentCreateManyInput & { id: string })[] = [];
  const ledger: Prisma.CustomerTransactionCreateManyInput[] = [];
  const loyalty: Prisma.LoyaltyTransactionCreateManyInput[] = [];
  const auditLogs: Prisma.AuditLogCreateManyInput[] = [];
  const usages: Prisma.CustomerPackageUsageCreateManyInput[] = [];
  const usageItems: Prisma.CustomerPackageUsageItemCreateManyInput[] = [];
  const customerPackages: { row: Prisma.CustomerPackageCreateManyInput & { id: string }; customerId: string; balances: (Prisma.CustomerPackageServiceBalanceCreateManyInput & { id: string; usedQuantity: number })[] }[] = [];
  const stockOut: { productId: string; branchId: string; quantity: number; at: Date; type: "RETAIL_SALE" | "USED_IN_SERVICE"; referenceType: string; referenceId: string; reason: string }[] = [];
  const retailProducts = products.filter((product) => product.isRetailProduct && !(product.name in LOW_STOCK));
  const RARE = new Set(["Bridal Makeup", "HD Makeup", "Party Makeup", "Keratin Treatment", "Full Body Waxing"]);

  for (let offset = -HISTORY_DAYS; offset <= FUTURE_DAYS; offset += 1) {
    const key = dayKey(offset);
    const busy = ["Friday", "Saturday", "Sunday"].includes(weekday(key));
    for (const person of staff) {
      const skills = SKILLS[person.jobRole];
      const slot = `${person.id}|${key}`;
      if (!skills || !person.branchId || weekday(key) === person.weekOff || onLeave.has(slot) || absent.has(slot)) continue;
      const branch = branches.find((row) => row.id === person.branchId)!;
      const menu = skills.flatMap((group) => servicesByGroup.get(group) ?? []);
      let cursor = 600 + int(0, 8) * 15;
      const visits = offset > 0 ? int(0, 1) : busy ? int(1, 2) : int(0, 2);

      for (let visit = 0; visit < visits; visit += 1) {
        const customer = pick(
          customers.filter(
            (row) => row.branchId === branch.id && row.joinOffset <= offset && offset - row.lastVisit >= 6
          )
        );
        if (!customer) continue;

        const chosen = new Map<string, (typeof services)[number]>();
        for (let index = int(1, 3); index > 0; index -= 1) {
          const service = pick(menu);
          if (RARE.has(service.name) && rand() > 0.2) continue;
          chosen.set(service.id, service);
        }
        if (!chosen.size) chosen.set(menu[0]!.id, menu[0]!);
        const walkIn = offset <= 0 && rand() < 0.45;

        // Package sale or redemption, only ever on a job cart like in the app.
        const owned = customerPackages.find(
          (entry) => entry.customerId === customer.id && entry.balances.some((row) => row.usedQuantity < row.includedQuantity)
        );
        const redeem =
          walkIn && offset < 0 && owned && rand() < 0.8
            ? owned.balances.find((row) => row.usedQuantity < row.includedQuantity && menu.some((service) => service.id === row.serviceId))
            : undefined;
        if (redeem) chosen.delete(redeem.serviceId);
        const sellable = packages.filter((entry) => packageItems.some((item) => item.packageId === entry.id && menu.some((service) => service.id === item.serviceId)));
        const sold = walkIn && offset < 0 && !owned && sellable.length && customerPackages.length < 16 && rand() < 0.14 ? pick(sellable) : undefined;
        if (sold) for (const item of packageItems) if (item.packageId === sold.id) chosen.delete(item.serviceId);

        const lines = [...chosen.values()];
        const duration = Math.max(15, lines.reduce((sum, row) => sum + row.durationValue, 0) + (redeem?.durationMinutesSnapshot ?? 0));
        if (cursor + duration > 1200) break;
        const startTime = at(key, cursor);
        const endTime = at(key, cursor + duration);
        cursor += duration + int(1, 8) * 15;

        customer.lastVisit = offset;
        const roll = rand();
        const status =
          endTime <= NOW
            ? walkIn || roll < 0.86 ? "COMPLETED" : roll < 0.94 ? "CANCELLED" : "NO_SHOW"
            : startTime <= NOW ? "CHECKED_IN" : walkIn || roll < 0.4 ? "SCHEDULED" : "CONFIRMED";
        const done = status === "COMPLETED";
        const appointmentId = randomUUID();
        const appointmentCode = code(walkIn ? "JC" : "APT", startTime);
        const bookedAt = walkIn
          ? new Date(Math.min(startTime.getTime(), NOW.getTime()))
          : new Date(Math.min(startTime.getTime() - int(1, 4) * DAY, NOW.getTime() - int(5, 600) * MIN));
        if (customer.createdAt > bookedAt) customer.createdAt = new Date(bookedAt.getTime() - 5 * MIN);
        appointments.push({
          id: appointmentId,
          appointmentCode,
          salonId,
          branchId: branch.id,
          customerId: customer.id,
          staffId: person.id,
          createdById,
          startTime,
          endTime,
          totalDurationMinutes: duration,
          estimatedAmount: lines.reduce((sum, row) => sum + row.price, 0) + (sold?.specialPrice ?? 0),
          status,
          source: walkIn ? "WALK_IN" : rand() < 0.25 ? "PUBLIC" : "INTERNAL",
          walkInJobCart: walkIn,
          bookingNote: rand() < 0.12 ? pick(["Please keep the slot quiet", "First visit", "Running 10 minutes late", "Wants a consultation first"]) : null,
          createdAt: bookedAt,
        });
        for (const row of lines) {
          appointmentServices.push({ appointmentId, serviceId: row.id, serviceName: row.name, price: row.price, staffId: person.id, durationValue: row.durationValue, durationUnit: "MINUTES", createdAt: bookedAt });
        }
        statusHistory.push({ appointmentId, newStatus: "SCHEDULED", note: walkIn ? "Walk-in job cart created" : "Appointment created", changedById: createdById, createdAt: bookedAt });
        if (status !== "SCHEDULED") {
          const changedAt = done ? endTime : status === "CONFIRMED" ? new Date(bookedAt.getTime() + 2 * MIN) : startTime;
          statusHistory.push({ appointmentId, oldStatus: "SCHEDULED", newStatus: status, note: status === "CANCELLED" ? pick(["Customer had to travel", "Rescheduling for next week"]) : null, changedById: createdById, createdAt: changedAt });
        }
        if (!done && !walkIn) continue;
        if (done) customer.visits += 1;

        // Invoice
        const invoiceId = randomUUID();
        const invoiceCode = code("INV", endTime);
        const items: Prisma.InvoiceItemCreateManyInput[] = lines.map((row) => ({
          invoiceId, itemType: "SERVICE", serviceId: row.id, soldByStaffId: person.id, itemCode: row.id.slice(0, 8),
          description: row.name, serviceName: row.name, quantity: 1, unitPrice: row.price, lineTotal: row.price, createdAt: endTime,
        }));
        if (walkIn && done && rand() < 0.22) {
          const product = pick(retailProducts);
          items.push({
            invoiceId, itemType: "PRODUCT", productId: product.id, soldByStaffId: person.id, itemCode: product.sku ?? product.id.slice(0, 8),
            description: product.name, serviceName: product.name, quantity: 1, unitPrice: product.sellingPrice, lineTotal: product.sellingPrice, createdAt: endTime,
          });
          stockOut.push({ productId: product.id, branchId: branch.id, quantity: 1, at: endTime, type: "RETAIL_SALE", referenceType: "JOB_CART", referenceId: appointmentId, reason: `Sold in job cart ${appointmentCode}` });
        }
        if (sold) {
          items.push({
            invoiceId, itemType: "PACKAGE", packageId: sold.id, soldByStaffId: person.id, itemCode: sold.id.slice(0, 8),
            description: sold.name, serviceName: sold.name, quantity: 1, unitPrice: sold.specialPrice, lineTotal: sold.specialPrice, createdAt: endTime,
          });
          const id = randomUUID();
          customerPackages.push({
            customerId: customer.id,
            row: {
              id, salonId, branchId: branch.id, customerId: customer.id, packageId: sold.id, packageNameSnapshot: sold.name,
              totalPriceSnapshot: sold.totalPrice, specialPriceSnapshot: sold.specialPrice, validityDaysSnapshot: sold.validityDays,
              purchasedAt: endTime, validUntil: new Date(endTime.getTime() + sold.validityDays * DAY), soldByStaffId: person.id,
              invoiceId, jobCartAppointmentId: appointmentId, createdById, createdAt: endTime,
            },
            balances: packageItems.filter((item) => item.packageId === sold.id).map((item) => ({
              id: randomUUID(), salonId, branchId: branch.id, customerPackageId: id, customerId: customer.id, packageId: sold.id,
              serviceId: item.serviceId, serviceNameSnapshot: item.serviceNameSnapshot, includedQuantity: item.quantity, usedQuantity: 0,
              priceSnapshot: item.priceSnapshot, durationMinutesSnapshot: item.durationMinutesSnapshot, createdAt: endTime,
            })),
          });
        }
        if (redeem && owned) {
          redeem.usedQuantity += 1;
          const usageId = randomUUID();
          const usageItemId = randomUUID();
          usages.push({ id: usageId, salonId, branchId: branch.id, customerId: customer.id, customerPackageId: owned.row.id, appointmentId, invoiceId, jobCartAppointmentId: appointmentId, status: "USED", usedAt: endTime, createdById, createdAt: startTime });
          usageItems.push({ id: usageItemId, salonId, usageId, customerPackageServiceBalanceId: redeem.id, serviceId: redeem.serviceId, serviceNameSnapshot: redeem.serviceNameSnapshot, quantity: 1, priceSnapshot: redeem.priceSnapshot, durationMinutesSnapshot: redeem.durationMinutesSnapshot ?? null, staffId: person.id, createdAt: startTime });
          appointmentServices.push({ appointmentId, serviceId: redeem.serviceId, serviceName: redeem.serviceNameSnapshot, price: 0, staffId: person.id, durationValue: redeem.durationMinutesSnapshot ?? null, durationUnit: "MINUTES", customerPackageUsageItemId: usageItemId, createdAt: startTime });
          items.push({
            invoiceId, serviceId: redeem.serviceId, itemType: "PACKAGE_REDEMPTION", customerPackageUsageItemId: usageItemId, itemCode: `RED-${redeem.serviceId.slice(0, 8)}`,
            description: `${redeem.serviceNameSnapshot} — package covered`, serviceName: redeem.serviceNameSnapshot, quantity: 1, unitPrice: 0, lineTotal: 0, createdAt: endTime,
          });
        }

        const wallet = wallets.get(customer.id);
        const activeWallet = wallet && wallet.startsAt <= startTime && wallet.expiresAt > endTime ? wallet : undefined;
        const eligible = items.filter((item) => item.itemType !== "PRODUCT").reduce((sum, item) => sum + Number(item.unitPrice), 0);
        const membershipDiscount = new Prisma.Decimal(round2((eligible * (activeWallet?.discount ?? 0)) / 100));
        const calculation = calculateInvoiceGst(
          {
            invoiceType: salon.gstEnabled ? "GST_INVOICE" : "BILL_OF_SUPPLY",
            discountAmount: membershipDiscount,
            membershipDiscountAmount: membershipDiscount,
            couponDiscountAmount: new Prisma.Decimal(0),
            processingFeeAmount: new Prisma.Decimal(0),
            roundTotal: true,
            items: items.map((item) => ({ itemType: item.itemType as string, quantity: item.quantity ?? 1, unitPrice: new Prisma.Decimal(item.unitPrice as number) })),
          },
          salon
        );
        items.forEach((item, index) => invoiceItems.push({ ...item, ...calculation.lines[index]! }));
        const total = Number(calculation.totalAmount);

        const payRoll = rand();
        const paid = !done ? 0 : total === 0 || payRoll < 0.91 ? total : payRoll < 0.96 ? Math.round(total / 2) : 0;
        const balance = round2(total - paid);
        invoices.push({
          id: invoiceId, invoiceCode, salonId, branchId: branch.id, customerId: customer.id, appointmentId,
          invoiceType: salon.gstEnabled ? "GST_INVOICE" : "BILL_OF_SUPPLY",
          invoiceDate: done ? endTime : bookedAt,
          salonName: salon.name, salonPhone: salon.phone, salonEmail: salon.email,
          salonAddress: [branch.name, branch.addressLine1, branch.city, branch.state, branch.postalCode].filter(Boolean).join(", "),
          customerName: customer.name, customerPhone: customer.phone, customerEmail: customer.email,
          subtotalAmount: calculation.subtotalAmount, discountAmount: membershipDiscount, membershipDiscountAmount: membershipDiscount,
          serviceTaxableAmount: calculation.serviceTaxableAmount, productTaxableAmount: calculation.productTaxableAmount,
          serviceGstAmount: calculation.serviceGstAmount, productGstAmount: calculation.productGstAmount,
          totalGstAmount: calculation.totalGstAmount, taxAmount: calculation.totalGstAmount,
          gstNumberSnapshot: calculation.gstNumberSnapshot, gstLegalNameSnapshot: calculation.gstLegalNameSnapshot,
          gstStateCodeSnapshot: calculation.gstStateCodeSnapshot, gstEnabledSnapshot: calculation.gstEnabledSnapshot,
          roundOffAmount: calculation.roundOffAmount, totalAmount: total, paidAmount: paid, balanceAmount: balance,
          status: done ? "ISSUED" : "DRAFT",
          paymentStatus: done && balance === 0 ? "PAID" : paid > 0 ? "PARTIALLY_PAID" : "UNPAID",
          billingNote: walkIn ? `Walk-in job cart ${appointmentCode}` : null,
          createdAt: done ? endTime : bookedAt,
        });
        if (!done) continue;

        if (total > 0) {
          customer.outstandingAmount = round2(customer.outstandingAmount + total);
          ledger.push({ customerId: customer.id, salonId, invoiceId, billNo: invoiceCode, narration: `Invoice issued: ${invoiceCode}`, type: "INVOICE", debit: total, balanceAfter: customer.outstandingAmount, createdAt: endTime });
        }
        const fromWallet = activeWallet && walkIn && paid === total && rand() < 0.6 ? Math.min(paid, activeWallet.balance) : 0;
        const tenders: { method: "MEMBERSHIP_WALLET" | "CASH" | "UPI" | "CARD"; amount: number }[] = [];
        if (fromWallet > 0) tenders.push({ method: "MEMBERSHIP_WALLET", amount: fromWallet });
        if (paid - fromWallet > 0) tenders.push({ method: pick(["UPI", "UPI", "UPI", "CASH", "CASH", "CARD"] as const), amount: round2(paid - fromWallet) });
        for (const [index, tender] of tenders.entries()) {
          const paidAt = new Date(endTime.getTime() + (index + 1) * 1000);
          const paymentId = randomUUID();
          payments.push({ id: paymentId, salonId, branchId: branch.id, customerId: customer.id, invoiceId, amount: tender.amount, method: tender.method, paidAt, createdAt: paidAt, note: walkIn ? `Collected on job cart ${appointmentCode}` : null });
          customer.outstandingAmount = round2(customer.outstandingAmount - tender.amount);
          ledger.push({ customerId: customer.id, salonId, invoiceId, paymentId, billNo: invoiceCode, narration: `Payment received via ${tender.method}`, type: "PAYMENT", credit: tender.amount, balanceAfter: customer.outstandingAmount, createdAt: paidAt });
          if (tender.method === "MEMBERSHIP_WALLET" && activeWallet) {
            activeWallet.balance = round2(activeWallet.balance - tender.amount);
            walletTransactions.push({ salonId, branchId: branch.id, customerId: customer.id, customerMembershipId: activeWallet.row.id, type: "SPEND", debit: tender.amount, balanceAfter: activeWallet.balance, narration: `Job cart ${appointmentCode} paid from membership wallet`, invoiceId, paymentId, jobCartAppointmentId: appointmentId, createdById, createdAt: paidAt });
          }
        }
        // Matches the loyalty rule below: 1 point per Rs 100 on fully paid bills.
        const points = balance === 0 ? Math.floor(paid / 100) : 0;
        if (points > 0) {
          loyalty.push({ salonId, customerId: customer.id, type: "EARNED", points, balanceBefore: customer.loyaltyPoints, balanceAfter: customer.loyaltyPoints + points, referenceType: "INVOICE", referenceId: invoiceId, createdById, createdAt: new Date(endTime.getTime() + 5000) });
          customer.loyaltyPoints += points;
        }
        if (!walkIn) {
          for (const item of consumables) {
            if (chosen.has(item.serviceId)) stockOut.push({ productId: item.productId, branchId: branch.id, quantity: item.quantity, at: endTime, type: "USED_IN_SERVICE", referenceType: "APPOINTMENT", referenceId: appointmentId, reason: "Used in completed appointment" });
          }
        }
        if (offset >= -14) {
          const who = { salonId, branchId: branch.id, userId: createdById, userName: admin.name, userRole: admin.role, entityName: customer.name };
          auditLogs.push({ ...who, module: walkIn ? "JOB_CART" : "APPOINTMENT", action: "COMPLETE", entityId: appointmentId, entityCode: appointmentCode, description: `${walkIn ? "Job cart" : "Appointment"} ${appointmentCode} completed`, createdAt: endTime });
          if (paid > 0) auditLogs.push({ ...who, module: "PAYMENT", action: "PAYMENT_RECORDED", entityId: invoiceId, entityCode: invoiceCode, description: `Payment recorded for invoice ${invoiceCode}`, createdAt: new Date(endTime.getTime() + 1000) });
        }
      }
    }
  }

  // Close out memberships: expired plans forfeit whatever is left in the wallet.
  const customerMemberships = [...wallets.entries()].map(([customerId, wallet]) => {
    const customer = customers.find((row) => row.id === customerId)!;
    const expired = wallet.expiresAt < NOW;
    const forfeited = expired ? wallet.balance : 0;
    if (forfeited > 0) {
      walletTransactions.push({ salonId, branchId: customer.branchId, customerId, customerMembershipId: wallet.row.id, type: "FORFEIT", debit: forfeited, balanceAfter: 0, narration: `Wallet forfeited when ${wallet.row.membershipNameSnapshot} expired`, createdAt: wallet.expiresAt });
    }
    if (!expired) customer.membershipId = wallet.row.membershipId;
    const balance = wallet.balance - forfeited;
    return {
      ...wallet.row,
      status: expired ? ("EXPIRED" as const) : ("ACTIVE" as const),
      walletCredited: wallet.credited,
      walletDebited: round2(wallet.credited - balance),
      walletBalance: balance,
      forfeitedAmount: forfeited,
      forfeitedAt: forfeited > 0 ? wallet.expiresAt : null,
    };
  });
  for (const customer of customers) {
    customer.status = customer.membershipId ? "PREMIUM" : customer.visits <= 1 && customer.joinOffset < -60 ? "IRREGULAR" : "REGULAR";
  }

  // ---- Counter retail sales ----------------------------------------------
  const retailSales: Prisma.RetailSaleCreateManyInput[] = [];
  const retailSaleItems: Prisma.RetailSaleItemCreateManyInput[] = [];
  for (let index = 0; index < 48; index += 1) {
    const saleDate = at(dayKey(-int(1, HISTORY_DAYS)), int(620, 1190));
    const branch = pick(branches);
    const buyers = customers.filter((row) => row.branchId === branch.id && row.createdAt < saleDate);
    const id = randomUUID();
    const saleCode = code("RET", saleDate);
    let subtotal = 0;
    for (const product of new Set([pick(retailProducts), pick(retailProducts)].slice(0, int(1, 2)))) {
      const quantity = int(1, 2);
      const unitPrice = Number(product.sellingPrice);
      subtotal += quantity * unitPrice;
      retailSaleItems.push({ saleId: id, productId: product.id, quantity, unitPrice, totalPrice: quantity * unitPrice, createdAt: saleDate });
      stockOut.push({ productId: product.id, branchId: branch.id, quantity, at: saleDate, type: "RETAIL_SALE", referenceType: "RETAIL_SALE", referenceId: id, reason: `Retail sale ${saleCode}` });
    }
    const discountAmount = rand() < 0.2 ? Math.round(subtotal * 0.05) : 0;
    retailSales.push({
      id, saleCode, salonId, branchId: branch.id, customerId: rand() < 0.65 && buyers.length ? pick(buyers).id : null,
      staffId: pick(staffIn(branch.id)).id, saleDate, subtotalAmount: subtotal, discountAmount, totalAmount: subtotal - discountAmount,
      paymentMethod: pick(["UPI", "UPI", "CASH", "CARD"] as const), createdById, createdAt: saleDate,
    });
  }

  // ---- Vendors, purchases, stock -----------------------------------------
  const vendors = [
    { name: "Beauty Hub Distributors", contactPerson: "Ramesh Kothari", phone: "9000020001", email: "orders@beautyhub.example.com", address: "Chickpet, Bengaluru", paymentTerms: "Net 30" },
    { name: "StyleCraft Supplies", contactPerson: "Farida Sheikh", phone: "9000020002", email: "sales@stylecraft.example.com", address: "Jayanagar, Bengaluru", paymentTerms: "Net 15" },
    { name: "Metro Salon Essentials", contactPerson: "Vinod Kamath", phone: "9000020003", email: "hello@metrosalon.example.com", address: "Rajajinagar, Bengaluru", paymentTerms: "On delivery" },
  ].map((vendor) => ({ ...vendor, id: randomUUID(), salonId }));
  const vendorFor = (product: (typeof products)[number]) =>
    product.brand?.name.startsWith("L'Oreal") ? vendors[0]! : product.brand?.name.startsWith("Wella") ? vendors[1]! : vendors[2]!;

  const purchaseDays = [-HISTORY_DAYS - 1, -50, -14];
  const RESTOCK = 6;
  const purchases: (Prisma.ProductPurchaseCreateManyInput & { id: string; totalAmount: number })[] = [];
  const purchaseItems: Prisma.ProductPurchaseItemCreateManyInput[] = [];
  const vendorPayments: Prisma.VendorPaymentCreateManyInput[] = [];
  const movements: Prisma.ProductStockMovementCreateManyInput[] = [];
  const stockAlerts: Prisma.StockAlertCreateManyInput[] = [];
  const reorders: Prisma.ReorderSuggestionCreateManyInput[] = [];
  const stockAfter = new Map<string, number>();

  for (const [index, offset] of purchaseDays.entries()) {
    for (const vendor of vendors) {
      const purchaseDate = at(dayKey(offset), 690);
      purchases.push({ id: randomUUID(), purchaseCode: code("PUR", purchaseDate), salonId, vendorId: vendor.id, supplierName: vendor.name, supplierPhone: vendor.phone, invoiceNo: `${vendor.name.slice(0, 2).toUpperCase()}/26-27/${201 + index * 48}`, purchaseDate, totalAmount: 0, createdById, createdAt: purchaseDate });
    }
  }
  for (const product of products) {
    const vendorIndex = vendors.indexOf(vendorFor(product));
    const out = stockOut.filter((row) => row.productId === product.id).sort((a, b) => a.at.getTime() - b.at.getTime());
    const used = round2(out.reduce((sum, row) => sum + row.quantity, 0));
    const low = LOW_STOCK[product.name];
    // Opening stock covers all recorded usage, so the running balance can't go negative.
    const quantities = low !== undefined ? [Math.ceil(used + low)] : [Math.ceil(used) + Number(product.lowStockAlert), RESTOCK, RESTOCK];
    const events = [
      ...quantities.map((quantity, index) => {
        const purchase = purchases[index * vendors.length + vendorIndex]!;
        const cost = Number(product.costPrice);
        purchaseItems.push({ purchaseId: purchase.id, productId: product.id, quantity, unitCost: cost, totalCost: quantity * cost });
        purchase.totalAmount += quantity * cost;
        return { type: "STOCK_IN" as const, quantity, at: purchase.purchaseDate as Date, branchId: null, referenceType: "PRODUCT_PURCHASE", referenceId: purchase.id, reason: null };
      }),
      ...out,
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    let stock = 0;
    for (const event of events) {
      const stockBefore = stock;
      stock = round2(stock + (event.type === "STOCK_IN" ? event.quantity : -event.quantity));
      if (stock < 0) throw new Error(`Stock went negative for ${product.name}`);
      movements.push({ salonId, branchId: event.branchId, productId: product.id, type: event.type, quantity: event.quantity, stockBefore, stockAfter: stock, reason: event.reason, referenceType: event.referenceType, referenceId: event.referenceId, createdById, createdAt: event.at });
    }
    stockAfter.set(product.id, stock);
    const threshold = Number(product.lowStockAlert);
    if (stock <= threshold) {
      const createdAt = at(dayKey(-2), 720);
      stockAlerts.push({ salonId, productId: product.id, currentStock: stock, threshold, createdAt });
      reorders.push({ salonId, productId: product.id, vendorId: vendorFor(product).id, suggestedQuantity: Math.max(1, round2(threshold * 2 - stock)), createdAt });
    }
  }
  const receivedPurchases = purchases.filter((row) => row.totalAmount > 0);
  for (const [index, purchase] of receivedPurchases.entries()) {
    const latest = index >= receivedPurchases.length - 2;
    const paidAmount = latest ? (index === receivedPurchases.length - 1 ? 0 : Math.round(purchase.totalAmount / 2)) : purchase.totalAmount;
    Object.assign(purchase, { subtotalAmount: purchase.totalAmount, paidAmount, balanceAmount: purchase.totalAmount - paidAmount, paymentStatus: paidAmount === 0 ? "UNPAID" : paidAmount < purchase.totalAmount ? "PARTIALLY_PAID" : "PAID" });
    if (paidAmount > 0) {
      const paymentDate = new Date((purchase.purchaseDate as Date).getTime() + 7 * DAY);
      vendorPayments.push({ salonId, vendorId: purchase.vendorId!, purchaseId: purchase.id, amount: paidAmount, paymentDate, paymentMethod: "BANK_TRANSFER", referenceNo: `NEFT${700100 + index}`, createdById, createdAt: paymentDate });
    }
  }

  // ---- Expenses ----------------------------------------------------------
  const expenseCategories = ["Rent", "Utilities", "Internet", "Maintenance", "Marketing", "Petty Cash"].map((name) => ({ id: randomUUID(), salonId, name }));
  const expenses: Prisma.ExpenseCreateManyInput[] = [];
  const addExpense = (key: string, branchId: string, category: string, title: string, amount: number, method: "BANK_TRANSFER" | "UPI" | "CASH") => {
    const expenseDate = at(key, 675);
    if (expenseDate > NOW) return;
    expenses.push({ expenseCode: code("EXP", expenseDate), salonId, branchId, categoryDefinitionId: expenseCategories.find((row) => row.name === category)!.id, category, title, amount, paymentMethod: method, expenseDate, createdById, createdAt: expenseDate });
  };
  for (const month of new Set(Array.from({ length: HISTORY_DAYS + 1 }, (_, index) => dayKey(-index).slice(0, 7)))) {
    if (`${month}-01` < dayKey(-HISTORY_DAYS)) continue;
    for (const branch of branches) {
      addExpense(`${month}-01`, branch.id, "Rent", "Monthly shop rent", 22000, "BANK_TRANSFER");
      addExpense(`${month}-05`, branch.id, "Internet", "Broadband bill", 1180, "UPI");
      addExpense(`${month}-08`, branch.id, "Utilities", "Electricity and water", int(3600, 5400), "UPI");
      addExpense(`${month}-${int(10, 26)}`, branch.id, "Petty Cash", pick(["Tea and refreshments", "Cleaning supplies", "Stationery"]), int(350, 1100), "CASH");
      if (rand() < 0.6) addExpense(`${month}-${int(10, 26)}`, branch.id, "Maintenance", pick(["AC servicing", "Chair repair", "Plumbing work"]), int(900, 2800), "CASH");
      if (rand() < 0.5) addExpense(`${month}-${int(10, 26)}`, branch.id, "Marketing", pick(["Instagram promotion", "Printed flyers", "Festive offer banner"]), int(1200, 3500), "UPI");
    }
  }

  const salaryConfigs = staff.map((person) => ({
    salonId, branchId: person.branchId, staffId: person.id, baseSalary: person.salary, workingDaysPerMonth: 26, paidLeavesAllowed: 2,
    latePenaltyType: "FIXED_PER_LATE_DAY" as const, latePenaltyAmount: 50,
    serviceCommissionPercentage: 5, serviceMinimumWorkThreshold: 10000, retailCommissionPercentage: 5, retailMinimumSalesThreshold: 2000,
    effectiveFrom: dateOnly("2026-04-01"),
  }));

  const year = Number(dayKey(0).slice(0, 4));
  const coupons = [
    { couponCode: "WELCOME10", name: "New customer offer", discountPercentage: 10, validFrom: at(dayKey(-60), 0), validUntil: at(dayKey(120), 0), minInvoiceAmount: 500 },
    { couponCode: `NEWYEAR${year + 1}`, name: "New Year special", discountPercentage: 15, validFrom: at(dayKey(-5), 0), validUntil: at(dayKey(21), 0), maxUsageCount: 100, minInvoiceAmount: 1000 },
    { couponCode: "BRIDAL20", name: "Wedding season", discountPercentage: 20, validFrom: at(dayKey(-30), 0), validUntil: at(dayKey(60), 0), maxUsageCount: 25, minInvoiceAmount: 5000 },
    { couponCode: "DIWALI15", name: "Diwali offer (ended)", discountPercentage: 15, validFrom: at(dayKey(-65), 0), validUntil: at(dayKey(-40), 0), minInvoiceAmount: 1000 },
  ].map((coupon) => ({ ...coupon, salonId, createdById }));

  const tickets = [
    { title: "Printer cuts off invoice footer", description: "The last line of the invoice is missing on our 80mm printer.", category: "BILLING_INVOICE", priority: "MEDIUM", status: "RESOLVED", days: 24, resolutionNotes: "Set the printer margin to 2mm." },
    { title: "Need to export the staff report", description: "Can the staff performance report be downloaded as Excel?", category: "REPORTS", priority: "LOW", status: "IN_PROGRESS", days: 6 },
    { title: "Appointment calendar loads slowly", description: "The calendar takes a few seconds to open on weekend mornings.", category: "PERFORMANCE", priority: "HIGH", status: "OPEN", days: 1 },
  ] as const;
  const supportTickets = tickets.map(({ days, ...ticket }, index) => ({
    ...ticket, id: randomUUID(), ticketCode: `TKT${at(dayKey(-days), 700).getTime()}demo000${index + 1}`, salonId, branchId: branches[index]!.id,
    reporterId: createdById, reporterName: admin.name, reporterEmail: admin.email, createdAt: at(dayKey(-days), 700),
  }));

  // ---- Write everything --------------------------------------------------
  const chunked = async <T>(rows: T[], write: (batch: T[]) => Promise<unknown>) => {
    for (let index = 0; index < rows.length; index += 500) await write(rows.slice(index, index + 500));
  };
  const slipMonths = [...new Set(Array.from({ length: HISTORY_DAYS + 1 }, (_, index) => dayKey(-index).slice(0, 7)))]
    .filter((month) => month < dayKey(0).slice(0, 7) && `${month}-01` >= dayKey(-HISTORY_DAYS))
    .sort();

  await prisma.$transaction(
    async (tx) => {
      await tx.staff.updateMany({ where: { id: { in: existingStaff.map((row) => row.id) } }, data: { joiningDate: dateOnly("2025-04-07") } });
      await tx.staff.createMany({ data: newStaff.map(({ salary: _salary, ...row }) => row) });
      await tx.mainService.createMany({ data: mainServices });
      await tx.service.createMany({ data: services });
      await tx.serviceConsumable.createMany({ data: consumables });
      await tx.membership.createMany({ data: memberships });
      await tx.packageCategory.createMany({ data: packageCategories });
      await tx.servicePackage.createMany({ data: packages });
      await tx.servicePackageItem.createMany({ data: packageItems });
      await tx.loyaltyRule.create({ data: { salonId, earnPointsPerAmount: 1, earnAmountStep: 100, redeemValuePerPoint: 1, minRedeemPoints: 50, maxRedeemPoints: 500 } });
      await tx.coupon.createMany({ data: coupons });
      await tx.customer.createMany({ data: customers.map(({ joinOffset: _join, lastVisit: _last, visits: _visits, ...row }) => row) });
      await chunked(appointments, (data) => tx.appointment.createMany({ data }));
      await chunked(statusHistory, (data) => tx.appointmentStatusHistory.createMany({ data }));
      await chunked(invoices, (data) => tx.invoice.createMany({ data }));
      await tx.customerPackage.createMany({
        data: customerPackages.map(({ row, balances }) => ({
          ...row,
          usedRedemptions: balances.reduce((sum, balance) => sum + balance.usedQuantity, 0),
          status: balances.every((balance) => balance.usedQuantity >= balance.includedQuantity) ? ("USED" as const) : ("ACTIVE" as const),
        })),
      });
      await tx.customerPackageServiceBalance.createMany({ data: customerPackages.flatMap((entry) => entry.balances) });
      await tx.customerPackageUsage.createMany({ data: usages });
      await tx.customerPackageUsageItem.createMany({ data: usageItems });
      await chunked(appointmentServices, (data) => tx.appointmentService.createMany({ data }));
      await chunked(invoiceItems, (data) => tx.invoiceItem.createMany({ data }));
      await chunked(payments, (data) => tx.payment.createMany({ data }));
      await chunked(ledger, (data) => tx.customerTransaction.createMany({ data }));
      await chunked(loyalty, (data) => tx.loyaltyTransaction.createMany({ data }));
      await tx.customerMembership.createMany({ data: customerMemberships });
      await tx.membershipWalletTransaction.createMany({ data: walletTransactions });
      await tx.vendor.createMany({ data: vendors });
      await tx.productPurchase.createMany({ data: receivedPurchases });
      await tx.productPurchaseItem.createMany({ data: purchaseItems });
      await tx.vendorPayment.createMany({ data: vendorPayments });
      for (const product of products) {
        await tx.product.update({ where: { id: product.id }, data: { currentStock: stockAfter.get(product.id) ?? 0, vendorId: vendorFor(product).id } });
      }
      await tx.retailSale.createMany({ data: retailSales });
      await tx.retailSaleItem.createMany({ data: retailSaleItems });
      await chunked(movements, (data) => tx.productStockMovement.createMany({ data }));
      await tx.stockAlert.createMany({ data: stockAlerts });
      await tx.reorderSuggestion.createMany({ data: reorders });
      await tx.expenseCategoryDefinition.createMany({ data: expenseCategories });
      await tx.expense.createMany({ data: expenses });
      await tx.staffLeave.createMany({ data: leaves });
      await chunked(attendance, (data) => tx.staffAttendance.createMany({ data }));
      await tx.staffSalaryConfig.createMany({ data: salaryConfigs });
      await tx.supportTicket.createMany({ data: supportTickets });
      await chunked(auditLogs, (data) => tx.auditLog.createMany({ data }));

      // Payslips come from the app's own payroll calculation over the rows above.
      for (const period of slipMonths) {
        const [slipYear, month] = period.split("-").map(Number) as [number, number];
        for (const person of staff) {
          await generateSalarySlip({ salonId, staffId: person.id, month, year: slipYear, bonusAmount: 0, manualDeduction: 0 }, tx);
        }
        const paidAt = new Date(Date.UTC(slipYear, month, 3, 6));
        await tx.salarySlip.updateMany({ where: { salonId, month, year: slipYear }, data: { status: "PAID", generatedAt: new Date(paidAt.getTime() - DAY), paidAt, paidById: createdById } });
      }
    },
    { maxWait: 15_000, timeout: 240_000 }
  );

  console.table({
    staff: staff.length, services: services.length, customers: customers.length, appointments: appointments.length,
    invoices: invoices.length, payments: payments.length, memberships: customerMemberships.length, packagesSold: customerPackages.length,
    packageRedemptions: usages.length, retailSales: retailSales.length, purchases: receivedPurchases.length, stockMovements: movements.length,
    lowStockProducts: stockAlerts.length, expenses: expenses.length, attendance: attendance.length, payslips: slipMonths.length * staff.length,
    collected: Math.round(payments.reduce((sum, row) => sum + Number(row.amount), 0)),
  });
};

main()
  .catch((error) => {
    console.error(`\nSeed failed, nothing was written: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
