-- Support chat between storefront visitors and managers (Task-223).
CREATE TYPE "SupportConversationStatus" AS ENUM ('OPEN', 'CLOSED');
CREATE TYPE "SupportMessageSender" AS ENUM ('CUSTOMER', 'MANAGER');

CREATE TABLE "SupportConversation" (
  "id" TEXT NOT NULL,
  "sessionTokenHash" TEXT NOT NULL,
  "userId" TEXT,
  "visitorName" TEXT NOT NULL,
  "status" "SupportConversationStatus" NOT NULL DEFAULT 'OPEN',
  "assignedManagerId" TEXT,
  "lastMessageAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "customerLastReadAt" TIMESTAMPTZ(3),
  "managerLastReadAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "SupportConversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupportMessage" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "sender" "SupportMessageSender" NOT NULL,
  "authorId" TEXT,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SupportMessage_body_length" CHECK (char_length("body") BETWEEN 1 AND 2000)
);

CREATE UNIQUE INDEX "SupportConversation_sessionTokenHash_key" ON "SupportConversation"("sessionTokenHash");
CREATE INDEX "SupportConversation_status_lastMessageAt_idx" ON "SupportConversation"("status", "lastMessageAt");
CREATE INDEX "SupportConversation_assignedManagerId_idx" ON "SupportConversation"("assignedManagerId");
CREATE INDEX "SupportMessage_conversationId_createdAt_idx" ON "SupportMessage"("conversationId", "createdAt");

ALTER TABLE "SupportConversation"
  ADD CONSTRAINT "SupportConversation_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SupportConversation"
  ADD CONSTRAINT "SupportConversation_assignedManagerId_fkey"
  FOREIGN KEY ("assignedManagerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SupportMessage"
  ADD CONSTRAINT "SupportMessage_conversationId_fkey"
  FOREIGN KEY ("conversationId") REFERENCES "SupportConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupportMessage"
  ADD CONSTRAINT "SupportMessage_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
