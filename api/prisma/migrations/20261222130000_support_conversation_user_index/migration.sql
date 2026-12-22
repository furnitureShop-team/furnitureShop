-- A signed-in customer's chat is looked up by account, newest first.
CREATE INDEX "SupportConversation_userId_lastMessageAt_idx" ON "SupportConversation"("userId", "lastMessageAt");
