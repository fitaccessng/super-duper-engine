import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createInterface } from "node:readline/promises";
import { StringDecoder } from "node:string_decoder";
import { z } from "zod";
import { hashPassword } from "../services/password.js";

const prisma = new PrismaClient();
let pipedReader: ReturnType<typeof createInterface> | undefined;
const args = process.argv.slice(2);
const userIdArg = args.find((value) => value.startsWith("--user-id="))?.slice("--user-id=".length);
const emailArg = args.find((value) => value.startsWith("--email="))?.slice("--email=".length);
const confirmedEmail = args.includes("--confirm-email-verified");
const extraArgs = args.filter((value) =>
  !value.startsWith("--user-id=") &&
  !value.startsWith("--email=") &&
  value !== "--confirm-email-verified"
);

async function readHidden(prompt: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) {
    pipedReader ??= createInterface({ input: process.stdin, output: process.stdout });
    return pipedReader.question(`${prompt} (read from stdin): `);
  }

  return new Promise((resolve, reject) => {
    let value = "";
    const stdin = process.stdin;
    const decoder = new StringDecoder("utf8");
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
    };
    const onData = (chunk: Buffer) => {
      for (const character of decoder.write(chunk)) {
        const codePoint = character.codePointAt(0);
        if (codePoint === 3) {
          cleanup();
          reject(new Error("Password prompt cancelled."));
          return;
        }
        if (codePoint === 13 || codePoint === 10) {
          cleanup();
          resolve(value);
          return;
        }
        if (codePoint === 8 || codePoint === 127) {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }
        if (codePoint !== undefined && codePoint >= 32 && codePoint !== 127) value += character;
      }
    };
    stdin.on("data", onData);
  });
}

async function main(): Promise<void> {
  const argsResult = z.object({
    userId: z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9._@-]+$/),
    email: z.string().email().max(320)
  }).safeParse({ userId: userIdArg, email: emailArg });
  if (!argsResult.success || extraArgs.length > 0 || !confirmedEmail) {
    throw new Error("Usage: npm run user:create -- --user-id=<id> --email=<address> --confirm-email-verified (passwords are prompted, never passed as arguments)");
  }

  const password = await readHidden("New password: ");
  const confirmation = await readHidden("Confirm password: ");
  if (password !== confirmation) throw new Error("Passwords do not match.");
  if (password.length < 12 || password.length > 128) {
    throw new Error("Password must contain between 12 and 128 characters.");
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      userId: argsResult.data.userId,
      email: argsResult.data.email,
      passwordHash,
      emailVerified: true
    },
    select: { userId: true }
  });
  process.stdout.write(`Administrator-provisioned account created for ${user.userId}.\n`);
}

main()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Account creation failed.";
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    pipedReader?.close();
    await prisma.$disconnect();
  });
