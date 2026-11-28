CREATE TABLE "BlogAdmin" (
  "id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "displayName" VARCHAR(120) NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BlogAdmin_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BlogAdminInvite" (
  "id" UUID NOT NULL,
  "codeHash" VARCHAR(64) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  CONSTRAINT "BlogAdminInvite_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BlogAdminSession" (
  "id" UUID NOT NULL,
  "adminId" UUID NOT NULL,
  "secretHash" VARCHAR(64) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastSeenAt" TIMESTAMP(3),
  CONSTRAINT "BlogAdminSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BlogPost" (
  "id" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "slug" VARCHAR(180) NOT NULL,
  "excerpt" VARCHAR(500) NOT NULL,
  "bodyMarkdown" TEXT NOT NULL,
  "seoTitle" VARCHAR(200),
  "seoDescription" VARCHAR(320),
  "authorDisplayName" VARCHAR(120) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "publishedAt" TIMESTAMP(3),
  CONSTRAINT "BlogPost_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BlogAdmin_email_key" ON "BlogAdmin"("email");
CREATE UNIQUE INDEX "BlogAdminInvite_codeHash_key" ON "BlogAdminInvite"("codeHash");
CREATE INDEX "BlogAdminInvite_expiresAt_idx" ON "BlogAdminInvite"("expiresAt");
CREATE UNIQUE INDEX "BlogAdminSession_secretHash_key" ON "BlogAdminSession"("secretHash");
CREATE INDEX "BlogAdminSession_adminId_expiresAt_idx" ON "BlogAdminSession"("adminId", "expiresAt");
CREATE INDEX "BlogAdminSession_expiresAt_idx" ON "BlogAdminSession"("expiresAt");
CREATE UNIQUE INDEX "BlogPost_slug_key" ON "BlogPost"("slug");
CREATE INDEX "BlogPost_publishedAt_createdAt_idx" ON "BlogPost"("publishedAt", "createdAt");
CREATE INDEX "BlogPost_authorId_idx" ON "BlogPost"("authorId");

ALTER TABLE "BlogAdminSession"
ADD CONSTRAINT "BlogAdminSession_adminId_fkey"
FOREIGN KEY ("adminId") REFERENCES "BlogAdmin"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BlogPost"
ADD CONSTRAINT "BlogPost_authorId_fkey"
FOREIGN KEY ("authorId") REFERENCES "BlogAdmin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
