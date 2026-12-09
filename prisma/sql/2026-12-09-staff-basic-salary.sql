-- 2026-12-09: per-staff monthly basic salary (payroll falls back to SalaryStructure.baseRangeMin when NULL). Additive.
BEGIN;
ALTER TABLE "Staff" ADD COLUMN IF NOT EXISTS "basicSalary" DOUBLE PRECISION;
COMMIT;
