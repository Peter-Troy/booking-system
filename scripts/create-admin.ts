// Creates an admin login. Use it once for each new copy of the app:
//   npm run create-admin -- --email owner@example.com --name "Owner Name"
// A random password is printed. Set ADMIN_PASSWORD to choose one instead.
import "dotenv/config";
import { parseArgs } from "node:util";
import { createStaffAccount, generatePassword, StaffAccountError } from "@/lib/staff-accounts";
import { prisma } from "@/lib/db";

async function main() {
  const { values } = parseArgs({
    options: { email: { type: "string" }, name: { type: "string" } },
  });
  if (!values.email || !values.name) {
    console.error('Usage: npm run create-admin -- --email you@example.com --name "Your Name"');
    process.exit(1);
  }

  const password = process.env.ADMIN_PASSWORD || generatePassword();
  const user = await createStaffAccount({
    name: values.name,
    email: values.email,
    password,
    role: "admin",
  });

  console.log("\nAdmin account created.");
  console.log(`  Email:    ${user.email}`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log(`  Password: ${password}`);
    console.log("\nWrite this password down now; it is not shown again.");
  }
  console.log("Sign in at /manage/login, then turn on 2-step login under My account.\n");
}

main()
  .catch((error) => {
    console.error(error instanceof StaffAccountError ? `Error: ${error.message}` : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
