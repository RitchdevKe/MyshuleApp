-- Ownership standard, HR & Payroll tables (2026-12-09): createdById / updatedById / department (where not already present).
-- Additive only. Applied to STAGING; live needs a confirmed run.
BEGIN;
-- AlterTable
ALTER TABLE "Applicant" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Appraisal" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Benefit" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Certification" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Deduction" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "DisciplinaryAction" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Feedback" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Goal" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Grievance" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Interview" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "JobOpening" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "LeaveBalance" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "LeaveRequest" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Onboarding" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "PayrollRun" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Payslip" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "SalaryStructure" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Staff" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "Timesheet" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "TrainingProgram" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "TrainingRequest" ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "department" "Department",
ADD COLUMN     "updatedById" TEXT;

COMMIT;
