import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { generateBlogInviteCode, hashBlogInviteCode } from "../lib/blog-security.js";

const prisma = new PrismaClient();
const args = process.argv.slice(2);
const expiryArg = args.find((value) => value.startsWith("--expires-hours="))?.slice("--expires-hours=".length);

async function main(): Promise<void> {
  const parsed = z.coerce.number().int().min(1).max(168).safeParse(expiryArg ?? "24");
  if (!parsed.success || args.some((value) => !value.startsWith("--expires-hours=")) || args.length > 1) {
    throw new Error("Usage: npm run blog:invite -- [--expires-hours=1..168]");
  }
  const code = generateBlogInviteCode();
  await prisma.blogAdminInvite.create({
    data: {
      codeHash: hashBlogInviteCode(code),
      expiresAt: new Date(Date.now() + parsed.data * 60 * 60_000)
    }
  });
  process.stdout.write(`One-time blog administrator invitation (expires in ${parsed.data} hours):\n${code}\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : "Invitation creation failed."}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
