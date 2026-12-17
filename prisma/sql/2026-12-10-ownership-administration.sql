-- AlterTable
ALTER TABLE "AIKnowledgeBase" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "AccessRequest" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "AuthorizationRule" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Branch" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "PaymentGateway" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Role" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "SecurityPolicy" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "TenantSubscription" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "TenantUser" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "UserGroup" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "UserInvitation" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

