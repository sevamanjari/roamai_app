import crypto from "node:crypto";
import readline from "node:readline/promises";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { envConfig } from "../config/env.js";
import { MongoAdminRepository } from "../repositories/adminRepository.js";
import { hashPassword } from "../utils/crypto.js";

/**
 * Secure initial Super Admin provisioning & email update CLI without hardcoded credentials.
 * Usage:
 *   npm --prefix backend run admin:provision
 *   npm --prefix backend run admin:provision -- --from old@example.com --email new@yourdomain.com
 *   npm --prefix backend run admin:provision -- --list
 */
async function main() {
  const args = process.argv.slice(2);
  let fromEmail = "";
  let email = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim() || "";
  let name = process.env.ADMIN_BOOTSTRAP_NAME?.trim() || "Super Administrator";
  let password = process.env.ADMIN_BOOTSTRAP_PASSWORD || "";
  let listOnly = false;

  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--from" && args[i + 1]) fromEmail = args[++i].trim();
    if (args[i] === "--email" && args[i + 1]) email = args[++i].trim();
    if (args[i] === "--name" && args[i + 1]) name = args[++i].trim();
    if (args[i] === "--list") listOnly = true;
  }

  await connectDatabase(envConfig.mongoUri);
  const adminRepo = new MongoAdminRepository();
  await adminRepo.ensureDefaultSeedData();

  if (listOnly) {
    const admins = await adminRepo.listAdmins();
    console.log(
      JSON.stringify(
        admins.map((a) => ({
          adminId: a.adminId,
          email: a.email,
          roleSlug: a.roleSlug,
          isActive: a.isActive,
        })),
        null,
        2
      )
    );
    await disconnectDatabase();
    return;
  }

  if (fromEmail) {
    if (!email) {
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      email = (await rl.question("New Admin Email: ")).trim();
      rl.close();
    }
    if (!email || !email.includes("@")) {
      throw new Error("A valid new administrator email is required.");
    }
    const updated = await adminRepo.updateAdminEmail(fromEmail, email);
    if (!updated) {
      const existing = await adminRepo.listAdmins();
      const available = existing.map((a) => a.email).join(", ") || "none";
      throw new Error(
        `No administrator found with email '${fromEmail}'. Existing accounts: ${available}`
      );
    }
    console.log(
      JSON.stringify({
        updated: true,
        adminId: updated.adminId,
        email: updated.email,
        roleSlug: updated.roleSlug,
        sessionsRevoked: true,
      })
    );
    await disconnectDatabase();
    return;
  }

  if (!email) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    email = (await rl.question("Super Admin Email: ")).trim();
    if (!password) {
      password = await rl.question("Super Admin Password (min 12 chars): ");
    }
    rl.close();
  }

  if (!email || !email.includes("@")) {
    throw new Error("A valid administrator email is required.");
  }
  if (!password || password.length < 12) {
    throw new Error(
      "Initial Super Admin password must be at least 12 characters."
    );
  }

  const existing = await adminRepo.findAdminByEmail(email);
  if (existing) {
    throw new Error(`Administrator '${email}' already exists.`);
  }

  const passwordHash = await hashPassword(password);
  const created = await adminRepo.createAdminAccount({
    adminId: `adm-${crypto.randomUUID().slice(0, 10)}`,
    email,
    name,
    passwordHash,
    roleSlug: "super_admin",
    extraPermissions: [],
  });

  console.log(
    JSON.stringify({
      provisioned: true,
      adminId: created.adminId,
      email: created.email,
      roleSlug: created.roleSlug,
      emailTwoFactorRequired: true,
    })
  );
  await disconnectDatabase();
}

main().catch((err) => {
  console.error("Admin provisioning failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
