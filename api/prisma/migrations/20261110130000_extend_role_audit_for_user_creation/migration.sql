CREATE TYPE "RoleAssignmentAction" AS ENUM ('ROLE_CHANGED', 'USER_CREATED');

ALTER TABLE "RoleAssignmentAudit"
ALTER COLUMN "previousRole" DROP NOT NULL,
ADD COLUMN "action" "RoleAssignmentAction" NOT NULL DEFAULT 'ROLE_CHANGED';
