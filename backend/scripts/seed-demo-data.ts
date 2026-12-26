import "dotenv/config";

import request from "supertest";

import { app } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";

/**
 * Seeds 2 branches, 5 staff and 10 products into the Test Salon by calling the
 * real HTTP endpoints as a logged-in SALON_ADMIN, so controller validation,
 * RBAC, staff-code generation and audit logging all run exactly as they do in
 * the UI. Nothing is written straight to the database.
 *
 * Re-runnable: existing branches/staff/products are matched by name or email
 * and left alone, so a second run tops up rather than duplicating.
 */

const ADMIN = { email: "test_admin@test.com", password: "testadmin" };

const BRANCHES = [
  {
    name: "Koramangala Branch",
    addressLine1: "80 Feet Road, 4th Block",
    city: "Bengaluru",
    state: "Karnataka",
    postalCode: "560034",
    phone: "9845010101",
  },
  {
    name: "Indiranagar Branch",
    addressLine1: "100 Feet Road, 12th Main",
    city: "Bengaluru",
    state: "Karnataka",
    postalCode: "560038",
    phone: "9845020202",
  },
];

const STAFF = [
  { name: "Priya Sharma", jobRole: "Senior Hair Stylist", weekOff: "Monday", phone: "9845110001" },
  { name: "Rahul Verma", jobRole: "Hair Stylist", weekOff: "Tuesday", phone: "9845110002" },
  { name: "Anjali Nair", jobRole: "Beautician", weekOff: "Wednesday", phone: "9845110003" },
  { name: "Vikram Singh", jobRole: "Massage Therapist", weekOff: "Monday", phone: "9845110004" },
  { name: "Sneha Patil", jobRole: "Nail Technician", weekOff: "Thursday", phone: "9845110005" },
];

const BRANDS = ["L'Oreal Professionnel", "Wella Professionals"];

const PRODUCTS = [
  { name: "Absolut Repair Shampoo", category: "Hair Care", unit: "ML", costPrice: 620, sellingPrice: 950, lowStockAlert: 5, sku: "LOR-SHM-300", isRetailProduct: true, isServiceConsumable: true },
  { name: "Absolut Repair Conditioner", category: "Hair Care", unit: "ML", costPrice: 680, sellingPrice: 1050, lowStockAlert: 5, sku: "LOR-CON-200", isRetailProduct: true, isServiceConsumable: true },
  { name: "Hair Serum Mythic Oil", category: "Hair Care", unit: "ML", costPrice: 900, sellingPrice: 1450, lowStockAlert: 4, sku: "LOR-OIL-100", isRetailProduct: true, isServiceConsumable: false },
  { name: "Blondor Bleach Powder", category: "Hair Colour", unit: "GRAM", costPrice: 1200, sellingPrice: 1800, lowStockAlert: 3, sku: "WEL-BLC-400", isRetailProduct: false, isServiceConsumable: true },
  { name: "Koleston Hair Colour Tube", category: "Hair Colour", unit: "TUBE", costPrice: 380, sellingPrice: 620, lowStockAlert: 10, sku: "WEL-COL-060", isRetailProduct: false, isServiceConsumable: true },
  { name: "Developer 6% Peroxide", category: "Hair Colour", unit: "LITER", costPrice: 450, sellingPrice: 700, lowStockAlert: 4, sku: "WEL-DEV-1L", isRetailProduct: false, isServiceConsumable: true },
  { name: "Keratin Smoothing Cream", category: "Treatment", unit: "ML", costPrice: 1800, sellingPrice: 2800, lowStockAlert: 2, sku: "LOR-KER-500", isRetailProduct: false, isServiceConsumable: true },
  { name: "Face Bleach Cream", category: "Skin Care", unit: "GRAM", costPrice: 240, sellingPrice: 420, lowStockAlert: 6, sku: "GEN-BLC-100", isRetailProduct: true, isServiceConsumable: true },
  { name: "Nail Polish Remover", category: "Nail Care", unit: "BOTTLE", costPrice: 90, sellingPrice: 180, lowStockAlert: 8, sku: "GEN-NPR-120", isRetailProduct: true, isServiceConsumable: true },
  { name: "Disposable Towel Pack", category: "Consumables", unit: "PACK", costPrice: 150, sellingPrice: 260, lowStockAlert: 12, sku: "GEN-TWL-050", isRetailProduct: false, isServiceConsumable: true },
];

/** Posts to an endpoint and fails loudly with the server's own message. */
const post = async (path: string, body: unknown, auth: Record<string, string>) => {
  const response = await request(app).post(path).set(auth).send(body);
  if (response.status !== 201 && response.status !== 200) {
    throw new Error(
      `POST ${path} -> ${response.status}: ${response.body?.message ?? JSON.stringify(response.body)}`
    );
  }
  return response.body.data;
};

const get = async (path: string, auth: Record<string, string>) => {
  const response = await request(app).get(path).set(auth);
  if (response.status !== 200) {
    throw new Error(`GET ${path} -> ${response.status}: ${response.body?.message}`);
  }
  return response.body.data;
};

const main = async () => {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  console.log(`Database: ${databaseUrl.replace(/:\/\/[^@]*@/, "://***@")}\n`);

  // 1. Log in the way the UI does, and use that token for everything after.
  const login = await request(app).post("/api/auth/login").send(ADMIN);
  if (login.status !== 200) {
    throw new Error(
      `Login failed for ${ADMIN.email} (${login.status}). Run "npm run seed:roles" first.`
    );
  }
  const auth = { Authorization: `Bearer ${login.body.data.accessToken}` };
  console.log(`Logged in as ${ADMIN.email} (SALON_ADMIN)`);

  // 2. Branches.
  const existingBranches: { id: string; name: string }[] = await get("/api/branches", auth);
  for (const branch of BRANCHES) {
    if (existingBranches.some((row) => row.name === branch.name)) {
      console.log(`  branch exists, skipped: ${branch.name}`);
      continue;
    }
    const created = await post("/api/branches", branch, auth);
    console.log(`  branch created: ${created.name}`);
  }
  const branches: { id: string; name: string }[] = await get("/api/branches", auth);

  // 3. Staff, spread across the two new branches round-robin.
  const targetBranches = branches.filter((row) =>
    BRANCHES.some((seed) => seed.name === row.name)
  );
  const existingStaff: { email: string }[] = await get("/api/staff", auth);
  for (const [index, member] of STAFF.entries()) {
    const email = `${member.name.toLowerCase().replace(/\s+/g, ".")}@testsalon.com`;
    if (existingStaff.some((row) => row.email === email)) {
      console.log(`  staff exists, skipped: ${member.name}`);
      continue;
    }
    const branch = targetBranches[index % Math.max(targetBranches.length, 1)];
    const created = await post(
      "/api/staff",
      {
        name: member.name,
        email,
        phone: member.phone,
        jobRole: member.jobRole,
        workingFrom: "10:00",
        workingTo: "20:00",
        weekOff: member.weekOff,
        joiningDate: new Date().toISOString(),
        ...(branch ? { branchId: branch.id } : {}),
      },
      auth
    );
    console.log(
      `  staff created: ${created.name} [${created.staffCode}] -> ${branch?.name ?? "no branch"}`
    );
  }

  // 4. Product brands, so products reference a real brand like they do in the UI.
  const existingBrands: { id: string; name: string }[] = await get("/api/product-brands", auth);
  for (const name of BRANDS) {
    if (existingBrands.some((row) => row.name === name)) {
      console.log(`  brand exists, skipped: ${name}`);
      continue;
    }
    const created = await post("/api/product-brands", { name }, auth);
    console.log(`  brand created: ${created.name}`);
  }
  const brands: { id: string; name: string }[] = await get("/api/product-brands", auth);
  const brandId = (productName: string) => {
    const wanted = productName.startsWith("Blondor") || productName.startsWith("Koleston") || productName.startsWith("Developer")
      ? BRANDS[1]
      : productName.startsWith("Absolut") || productName.startsWith("Hair Serum") || productName.startsWith("Keratin")
        ? BRANDS[0]
        : null;
    return brands.find((row) => row.name === wanted)?.id;
  };

  // 5. Products.
  const existingProducts: { name: string }[] = await get("/api/products", auth);
  for (const product of PRODUCTS) {
    if (existingProducts.some((row) => row.name === product.name)) {
      console.log(`  product exists, skipped: ${product.name}`);
      continue;
    }
    const linkedBrand = brandId(product.name);
    const created = await post(
      "/api/products",
      { ...product, ...(linkedBrand ? { brandId: linkedBrand } : {}) },
      auth
    );
    console.log(`  product created: ${created.name} (${created.unit})`);
  }

  const [branchCount, staffCount, productCount] = await Promise.all([
    get("/api/branches", auth),
    get("/api/staff", auth),
    get("/api/products", auth),
  ]);
  console.log(
    `\nTotals in salon: ${branchCount.length} branches, ${staffCount.length} staff, ${productCount.length} products`
  );
};

main()
  .catch((error) => {
    console.error(`\nSeed failed: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
