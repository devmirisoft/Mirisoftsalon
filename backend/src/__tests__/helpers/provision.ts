import request from "supertest";

import { app } from "../../app.js";
import { prisma } from "../../config/prisma.js";
import { generateAccessToken } from "../../utils/jwt.js";

export const superAdminToken = async (label = "helper") => {
  const user = await prisma.user.create({
    data: {
      name: `Super Admin ${label}`,
      email: `super-${label}-${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`,
      passwordHash: "not-used",
      role: "SUPER_ADMIN",
    },
  });
  return generateAccessToken({ userId: user.id, role: user.role });
};

/**
 * Provisions a salon + main branch + salon admin the way a super admin does it
 * in the UI, and logs the admin in. Replaces the old public /api/auth/register
 * shortcut, so the returned shape mirrors that endpoint's response.
 */
export const provisionSalon = async (
  overrides: {
    salonName?: string;
    branchName?: string;
    adminName?: string;
    email?: string;
    phone?: string;
    password?: string;
    /** Log the admin in through this agent so it keeps the refresh cookie. */
    agent?: ReturnType<typeof request.agent>;
  } = {}
) => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const password = overrides.password ?? "Password@123";
  const email = overrides.email ?? `admin-${stamp}@example.com`;
  const auth = { Authorization: `Bearer ${await superAdminToken(stamp)}` };

  const salon = await request(app)
    .post("/api/salons")
    .set(auth)
    .send({ name: overrides.salonName ?? `Salon ${stamp}` })
    .expect(201);

  const branch = await request(app)
    .post("/api/branches")
    .set(auth)
    .send({
      name: overrides.branchName ?? "Main Branch",
      salonId: salon.body.data.id,
    })
    .expect(201);

  const admin = await request(app)
    .post("/api/users/salon-admin")
    .set(auth)
    .send({
      name: overrides.adminName ?? "Salon Admin",
      email,
      phone_number: overrides.phone ?? `7${stamp.slice(-9)}`,
      password,
      salonId: salon.body.data.id,
    })
    .expect(201);

  const login = await (overrides.agent ?? request(app))
    .post("/api/auth/login")
    .send({ email, password })
    .expect(200);

  return {
    salon: salon.body.data,
    branch: branch.body.data,
    user: admin.body.data,
    email,
    password,
    accessToken: login.body.data.accessToken as string,
    auth: { Authorization: `Bearer ${login.body.data.accessToken}` },
  };
};
