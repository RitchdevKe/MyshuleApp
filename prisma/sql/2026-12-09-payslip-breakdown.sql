-- 2026-12-09: per-payslip deduction breakdown so payroll can post PAYE/NSSF/SHA/Housing Levy separately. Additive.
BEGIN;
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "breakdown" JSONB;
COMMIT;
