-- AlterTable
ALTER TABLE "CommunicationLog" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "CommunicationTrigger" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "MessageTemplate" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

