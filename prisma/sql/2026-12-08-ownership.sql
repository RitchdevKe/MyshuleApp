-- Ownership standard, Student Life tables + AuditLog (2026-12-08).
-- Every record: createdById / updatedById (User.id) and department (creator's Staff.department).
-- AuditLog gains entityId, department, details. Additive only. Applied to STAGING; live needs a confirmed run.
BEGIN;
-- AlterTable
ALTER TABLE "AttendanceRecord" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "AttendanceRegister" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "department" "Department",
ADD COLUMN     "details" JSONB,
ADD COLUMN     "entityId" TEXT;

-- AlterTable
ALTER TABLE "DisciplinaryIncident" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Election" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "ElectionCandidate" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "EngagementCampaign" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "EngagementEvent" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "EngagementSurvey" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "ExtracurricularActivity" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "ExtracurricularMembership" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "LeadershipPosition" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "WelfareSession" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

COMMIT;

-- ===== Finance tables (2026-12-08)
BEGIN;
-- AlterTable
ALTER TABLE "BankAccount" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "BankReconciliation" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "BankTransaction" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Budget" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "BudgetApproval" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "BudgetScenario" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "ChartOfAccount" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "CustomReport" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "DepartmentBudget" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "FeeItem" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "FeeStructure" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "FinancialYear" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "JournalEntry" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "PettyCashAccount" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "PettyCashTransaction" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Refund" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

COMMIT;

-- ===== Ledger traceability (2026-12-08): journal source document, system accounts, bank->GL link
BEGIN;
-- AlterTable
ALTER TABLE "BankAccount" ADD COLUMN     "chartOfAccountId" TEXT;

-- AlterTable
ALTER TABLE "ChartOfAccount" ADD COLUMN     "systemKey" TEXT;

-- AlterTable
ALTER TABLE "JournalEntry" ADD COLUMN     "reversalOfId" TEXT,
ADD COLUMN     "sourceId" TEXT,
ADD COLUMN     "sourceType" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ChartOfAccount_tenantId_systemKey_key" ON "ChartOfAccount"("tenantId", "systemKey");

-- CreateIndex
CREATE INDEX "JournalEntry_tenantId_sourceType_sourceId_idx" ON "JournalEntry"("tenantId", "sourceType", "sourceId");

COMMIT;
