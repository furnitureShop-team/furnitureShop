CREATE TABLE "RoleAssignmentAudit" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "targetUserId" TEXT NOT NULL,
    "previousRole" "Role" NOT NULL,
    "newRole" "Role" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoleAssignmentAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RoleAssignmentAudit_createdAt_id_idx"
ON "RoleAssignmentAudit"("createdAt", "id");

CREATE INDEX "RoleAssignmentAudit_targetUserId_createdAt_idx"
ON "RoleAssignmentAudit"("targetUserId", "createdAt");

ALTER TABLE "RoleAssignmentAudit"
ADD CONSTRAINT "RoleAssignmentAudit_actorId_fkey"
FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RoleAssignmentAudit"
ADD CONSTRAINT "RoleAssignmentAudit_targetUserId_fkey"
FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
