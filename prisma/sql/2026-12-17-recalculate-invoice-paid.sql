-- One-off data fix (2026-12-17): some seeded invoices had amountPaid / balanceDue / status that did not match the
-- payments linked to them. Recalculate from linked payments (less refunds), capped at the invoice total, using the
-- app's rule (invoiceStatusFor): balance <= 0 -> PAID, paid > 0 -> PARTIALLY_PAID, else UNPAID.
-- Only touches non-draft, non-cancelled invoices whose stored amountPaid differs. Overpayments are already held in
-- Fees in Advance by the ledger, so the ledger does not change. Writes one audit row per school (by its first admin).
BEGIN;

CREATE TEMP TABLE fix ON COMMIT DROP AS
WITH p AS (
  SELECT "invoiceId", sum(amount) paid FROM "Payment"
  WHERE status NOT IN ('REVERSED','FAILED') AND "invoiceId" IS NOT NULL GROUP BY 1
), r AS (
  SELECT p2."invoiceId", sum(rf.amount) refunded FROM "Refund" rf JOIN "Payment" p2 ON p2.id = rf."paymentId"
  WHERE p2."invoiceId" IS NOT NULL GROUP BY 1
)
SELECT i.id, i."tenantId", i."invoiceNumber", i."amountPaid" AS old_paid, i."balanceDue" AS old_balance, i.status::text AS old_status,
       round(GREATEST(0, LEAST(coalesce(p.paid,0) - coalesce(r.refunded,0), i."totalAmount"))::numeric, 2)::float8 AS new_paid,
       i."totalAmount"
FROM "Invoice" i
LEFT JOIN p ON p."invoiceId" = i.id
LEFT JOIN r ON r."invoiceId" = i.id
WHERE i.status NOT IN ('CANCELLED','DRAFT')
  AND round(i."amountPaid"::numeric, 2) <> round(GREATEST(0, LEAST(coalesce(p.paid,0) - coalesce(r.refunded,0), i."totalAmount"))::numeric, 2);

UPDATE "Invoice" i SET
  "amountPaid" = f.new_paid,
  "balanceDue" = round((f."totalAmount" - f.new_paid)::numeric, 2)::float8,
  status = (CASE WHEN round((f."totalAmount" - f.new_paid)::numeric, 2) <= 0 THEN 'PAID'
                 WHEN f.new_paid > 0 THEN 'PARTIALLY_PAID' ELSE 'UNPAID' END)::"InvoiceStatus"
FROM fix f WHERE i.id = f.id;

INSERT INTO "AuditLog" (id, "tenantId", "userId", action, "entityName", "entityId", details)
SELECT gen_random_uuid()::text, f."tenantId",
       (SELECT tu."userId" FROM "TenantUser" tu JOIN "Role" ro ON ro.id = tu."roleId"
         WHERE tu."tenantId" = f."tenantId" AND ro.name ILIKE '%admin%' ORDER BY tu."userId" LIMIT 1),
       'RECALCULATE_INVOICE_PAID', 'Invoice', NULL,
       jsonb_build_object('source', 'data fix 2026-12-17', 'invoices', count(*),
         'oldOutstanding', sum(f.old_balance), 'newOutstanding', sum(f."totalAmount" - f.new_paid),
         'changes', jsonb_agg(jsonb_build_object('invoice', f."invoiceNumber", 'oldPaid', f.old_paid, 'newPaid', f.new_paid, 'oldStatus', f.old_status)))
FROM fix f GROUP BY f."tenantId";

SELECT "tenantId", count(*) fixed, sum(old_balance) old_outstanding, sum("totalAmount" - new_paid) new_outstanding FROM fix GROUP BY 1;
COMMIT;
