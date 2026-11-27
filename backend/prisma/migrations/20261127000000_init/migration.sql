CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');

CREATE TABLE "User" (
  "id" UUID NOT NULL,
  "userId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "LoginApproval" (
  "id" UUID NOT NULL,
  "publicId" VARCHAR(64) NOT NULL,
  "userId" UUID NOT NULL,
  "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "decidedAt" TIMESTAMP(3),
  "decidedByTelegramUserId" TEXT,
  "currentOtpVerificationId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LoginApproval_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "OtpVerification" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "loginApprovalId" UUID NOT NULL,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OtpVerification_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "OtpApproval" (
  "id" UUID NOT NULL,
  "publicId" VARCHAR(64) NOT NULL,
  "otpVerificationId" UUID NOT NULL,
  "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "decidedAt" TIMESTAMP(3),
  "decidedByTelegramUserId" TEXT,
  "sessionIssuedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OtpApproval_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Session" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "otpApprovalId" UUID,
  "secretHash" VARCHAR(64) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastSeenAt" TIMESTAMP(3),
  CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TelegramUpdate" (
  "updateId" BIGINT NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TelegramUpdate_pkey" PRIMARY KEY ("updateId")
);

CREATE UNIQUE INDEX "User_userId_key" ON "User"("userId");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_active_idx" ON "User"("active");
CREATE UNIQUE INDEX "LoginApproval_publicId_key" ON "LoginApproval"("publicId");
CREATE UNIQUE INDEX "LoginApproval_currentOtpVerificationId_key" ON "LoginApproval"("currentOtpVerificationId");
CREATE INDEX "LoginApproval_userId_createdAt_idx" ON "LoginApproval"("userId", "createdAt");
CREATE INDEX "LoginApproval_status_expiresAt_idx" ON "LoginApproval"("status", "expiresAt");
CREATE INDEX "OtpVerification_loginApprovalId_createdAt_idx" ON "OtpVerification"("loginApprovalId", "createdAt");
CREATE INDEX "OtpVerification_expiresAt_idx" ON "OtpVerification"("expiresAt");
CREATE UNIQUE INDEX "OtpApproval_publicId_key" ON "OtpApproval"("publicId");
CREATE INDEX "OtpApproval_status_expiresAt_idx" ON "OtpApproval"("status", "expiresAt");
CREATE UNIQUE INDEX "Session_secretHash_key" ON "Session"("secretHash");
CREATE INDEX "Session_userId_expiresAt_idx" ON "Session"("userId", "expiresAt");
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

ALTER TABLE "LoginApproval" ADD CONSTRAINT "LoginApproval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OtpVerification" ADD CONSTRAINT "OtpVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OtpVerification" ADD CONSTRAINT "OtpVerification_loginApprovalId_fkey" FOREIGN KEY ("loginApprovalId") REFERENCES "LoginApproval"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LoginApproval" ADD CONSTRAINT "LoginApproval_currentOtpVerificationId_fkey" FOREIGN KEY ("currentOtpVerificationId") REFERENCES "OtpVerification"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OtpApproval" ADD CONSTRAINT "OtpApproval_otpVerificationId_fkey" FOREIGN KEY ("otpVerificationId") REFERENCES "OtpVerification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_otpApprovalId_fkey" FOREIGN KEY ("otpApprovalId") REFERENCES "OtpApproval"("id") ON DELETE SET NULL ON UPDATE CASCADE;
