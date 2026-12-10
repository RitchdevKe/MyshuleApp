"use server";

import prisma from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { requireTenantId } from "@/lib/tenant";
import { audit, getActor, stampCreate } from "@/lib/ownership";
import { ensureLedgerSetup, postInvoice } from "@/lib/ledger";
import { BillingError, errorMessage, FEES_PATHS, nextInvoiceNumber, TX_OPTS } from "../_shared/billing";

/**
 * Billing runs. Each invoice created by a run carries a marker in its notes:
 *   "Billing run BR-YYYYMMDD-HHMMSS · <structure name> [FS:<feeStructureId>]"
 * which is how runs are listed and how double billing (same student, term and structure) is prevented.
 */
const RUN_RE = /^Billing run (BR-[0-9-]+)/;
const fsMarker = (id: string) => `[FS:${id}]`;

export async function getBillingRuns() {
  const tenantId = await requireTenantId();
  const invoices = await prisma.invoice.findMany({
    where: { tenantId, notes: { startsWith: "Billing run BR-" } },
    select: { notes: true, totalAmount: true, status: true, issueDate: true, academicTerm: { select: { name: true, academicYear: { select: { name: true } } } } },
    orderBy: { issueDate: "desc" },
  });
  const runs = new Map<string, { ref: string; date: Date; target: string; structure: string; count: number; cancelled: number; amount: number }>();
  for (const inv of invoices) {
    const ref = inv.notes?.match(RUN_RE)?.[1];
    if (!ref) continue;
    const structure = inv.notes!.replace(RUN_RE, "").replace(/\[FS:[^\]]+\]/, "").replace(/^\s*·\s*/, "").split("\n")[0].trim();
    const r = runs.get(ref) ?? {
      ref,
      date: inv.issueDate,
      target: `${inv.academicTerm?.name ?? "Unknown term"}${inv.academicTerm?.academicYear ? ` (${inv.academicTerm.academicYear.name})` : ""}`,
      structure,
      count: 0,
      cancelled: 0,
      amount: 0,
    };
    if (inv.status === "CANCELLED") r.cancelled++;
    else {
      r.count++;
      r.amount += inv.totalAmount;
    }
    runs.set(ref, r);
  }
  return Array.from(runs.values()).map((r) => ({ ...r, date: r.date.toISOString() }));
}

export async function getBillingOptions() {
  const tenantId = await requireTenantId();
  const [terms, feeStructures] = await Promise.all([
    prisma.academicTerm.findMany({
      where: { tenantId },
      select: { id: true, name: true, isActiveTerm: true, academicYearId: true, academicYear: { select: { name: true } } },
      orderBy: [{ startDate: "desc" }],
    }),
    prisma.feeStructure.findMany({
      where: { tenantId },
      select: { id: true, name: true, totalAmount: true, academicYearId: true, class: { select: { name: true } }, academicYear: { select: { name: true } }, _count: { select: { items: true } } },
      orderBy: [{ academicYear: { name: "desc" } }, { class: { name: "asc" } }],
    }),
  ]);
  return { terms, feeStructures };
}

async function loadRun(tenantId: string, termId: string, feeStructureId: string) {
  if (!termId) throw new BillingError("Select an academic term.");
  if (!feeStructureId) throw new BillingError("Select a fee structure.");
  const [term, fs] = await Promise.all([
    prisma.academicTerm.findFirst({ where: { id: termId, tenantId }, include: { academicYear: true } }),
    prisma.feeStructure.findFirst({ where: { id: feeStructureId, tenantId }, include: { items: true, class: true } }),
  ]);
  if (!term) throw new BillingError("Academic term not found.");
  if (!fs) throw new BillingError("Fee structure not found.");
  if (fs.items.length === 0 || fs.totalAmount <= 0) throw new BillingError("This fee structure has no fee items to bill.");
  if (term.academicYearId !== fs.academicYearId)
    throw new BillingError(`"${fs.name}" is for a different academic year than ${term.name} (${term.academicYear.name}).`);

  const enrollments = await prisma.studentEnrollment.findMany({
    where: { tenantId, classId: fs.classId, academicYearId: fs.academicYearId, student: { status: "ACTIVE" } },
    select: { studentId: true, student: { select: { firstName: true, lastName: true, admissionNumber: true } } },
  });
  const studentIds = enrollments.map((e) => e.studentId);
  const existing = studentIds.length
    ? await prisma.invoice.findMany({
        where: { tenantId, academicTermId: termId, studentId: { in: studentIds }, status: { not: "CANCELLED" } },
        select: { studentId: true, notes: true, invoiceNumber: true },
      })
    : [];
  // Already billed: an invoice from this structure for this term, or an older invoice for this term that is not
  // linked to any structure (we cannot tell what it covered, so we do not risk billing the student twice).
  const billed = new Map<string, string>();
  for (const inv of existing) {
    const notes = inv.notes ?? "";
    if (notes.includes(fsMarker(fs.id))) billed.set(inv.studentId, `already billed on ${inv.invoiceNumber}`);
    else if (!notes.includes("[FS:") && !billed.has(inv.studentId)) billed.set(inv.studentId, `already has invoice ${inv.invoiceNumber} for this term`);
  }
  const toBill = enrollments.filter((e) => !billed.has(e.studentId));
  const extras = await serviceCharges(tenantId, toBill.map((e) => e.studentId));
  return { term, fs, enrollments, billed, toBill, extras };
}

type Line = { description: string; amount: number };

/**
 * Operations services billed with the term fees: boarding (active hostel bed, priced by Hostel.feePerTerm) and
 * transport (route assignment, priced by TransportRoute.costPerTerm). Returns the extra invoice lines per student.
 */
async function serviceCharges(tenantId: string, studentIds: string[]) {
  const extras = new Map<string, Line[]>();
  if (studentIds.length === 0) return extras;
  const [beds, rides] = await Promise.all([
    prisma.hostelAllocation.findMany({
      where: { tenantId, status: "ACTIVE", studentId: { in: studentIds }, hostel: { feePerTerm: { gt: 0 } } },
      select: { studentId: true, hostel: { select: { name: true, feePerTerm: true } } },
    }),
    prisma.transportAssignment.findMany({
      where: { studentId: { in: studentIds }, route: { tenantId, costPerTerm: { gt: 0 } } },
      select: { studentId: true, route: { select: { routeName: true, costPerTerm: true } } },
    }),
  ]);
  const add = (id: string, line: Line) => extras.set(id, [...(extras.get(id) ?? []), line]);
  for (const b of beds) add(b.studentId, { description: `Boarding - ${b.hostel.name}`, amount: b.hostel.feePerTerm ?? 0 });
  const onRoute = new Set<string>();
  for (const t of rides) {
    if (onRoute.has(t.studentId)) continue; // one route per student
    onRoute.add(t.studentId);
    add(t.studentId, { description: `Transport - ${t.route.routeName}`, amount: t.route.costPerTerm ?? 0 });
  }
  return extras;
}

const sumLines = (lines?: Line[]) => Math.round((lines ?? []).reduce((s, l) => s + l.amount, 0) * 100) / 100;

export async function previewBillingRun(termId: string, feeStructureId: string) {
  try {
    const tenantId = await requireTenantId();
    const { fs, enrollments, billed, toBill, extras } = await loadRun(tenantId, termId, feeStructureId);
    const all = [...extras.values()].flat();
    const boarding = all.filter((l) => l.description.startsWith("Boarding"));
    const transport = all.filter((l) => l.description.startsWith("Transport"));
    return {
      success: true,
      enrolled: enrollments.length,
      alreadyBilled: billed.size,
      toBill: toBill.length,
      perStudent: fs.totalAmount,
      boarders: boarding.length,
      boardingTotal: sumLines(boarding),
      transportStudents: transport.length,
      transportTotal: sumLines(transport),
      total: toBill.length * fs.totalAmount + sumLines(all),
    };
  } catch (error) {
    return { success: false, error: errorMessage(error, "Could not preview the billing run.") };
  }
}

export async function startBillingRun(input: { termId: string; feeStructureId: string; dueDate?: string }) {
  let created = 0;
  try {
    const actor = await getActor();
    const { term, fs, enrollments, billed, toBill, extras } = await loadRun(actor.tenantId, input.termId, input.feeStructureId);
    if (enrollments.length === 0) throw new BillingError(`No active students are enrolled in ${fs.class.name} for ${term.academicYear.name}.`);
    if (toBill.length === 0) return { success: true, created: 0, skipped: billed.size, message: `Nothing to bill: all ${billed.size} student(s) are already billed for ${term.name}.` };

    const issueDate = new Date();
    let dueDate = input.dueDate ? new Date(input.dueDate) : new Date(issueDate.getTime() + 30 * 86400000);
    if (Number.isNaN(dueDate.getTime())) throw new BillingError("Enter a valid due date.");
    if (dueDate < new Date(issueDate.toDateString())) throw new BillingError("The due date cannot be in the past.");
    const p = (n: number) => String(n).padStart(2, "0");
    const runRef = `BR-${issueDate.getFullYear()}${p(issueDate.getMonth() + 1)}${p(issueDate.getDate())}-${p(issueDate.getHours())}${p(issueDate.getMinutes())}${p(issueDate.getSeconds())}`;
    const notes = `Billing run ${runRef} · ${fs.name} ${fsMarker(fs.id)}`;

    // One transaction per invoice (invoice + items + journal together). A run that stops part-way can simply be
    // started again: students already billed from this structure are skipped.
    // Slow links: keep each transaction short. Ledger accounts are created up front and invoice numbers are
    // allocated outside the transaction (the unique index catches a clash, and we retry with a fresh number).
    await ensureLedgerSetup(prisma, actor);
    let invoiceNumber = await nextInvoiceNumber(prisma, actor.tenantId, issueDate);
    const bump = (n: string) => n.replace(/(\d+)$/, (d) => String(parseInt(d, 10) + 1).padStart(d.length, "0"));
    for (const e of toBill) {
      const studentName = `${e.student.firstName} ${e.student.lastName}`;
      const lines: Line[] = [...fs.items.map((i) => ({ description: i.name, amount: i.amount })), ...(extras.get(e.studentId) ?? [])];
      const amount = Math.round((fs.totalAmount + sumLines(extras.get(e.studentId))) * 100) / 100;
      for (let attempt = 0; ; attempt++) {
        try {
          const dup = await prisma.invoice.findFirst({
              where: { tenantId: actor.tenantId, academicTermId: term.id, studentId: e.studentId, status: { not: "CANCELLED" }, notes: { contains: fsMarker(fs.id) } },
              select: { id: true },
            });
          if (dup) break;
          const made = await prisma.$transaction(async (tx) => {
            const inv = await tx.invoice.create({
              data: {
                tenantId: actor.tenantId,
                ...stampCreate(actor),
                academicTermId: term.id,
                studentId: e.studentId,
                invoiceNumber,
                issueDate,
                dueDate,
                subTotal: amount,
                discount: 0,
                totalAmount: amount,
                amountPaid: 0,
                balanceDue: amount,
                status: "UNPAID",
                notes,
                items: { create: lines },
              },
            });
            await postInvoice(tx, actor, { ...inv, studentName });
            return { id: inv.id, invoiceNumber };
          }, TX_OPTS);
          invoiceNumber = bump(invoiceNumber);
          if (made) {
            created++;
            await audit(actor, "CREATE", "Invoice", made.id, { invoiceNumber: made.invoiceNumber, runRef, studentId: e.studentId, totalAmount: amount });
          }
          break;
        } catch (err: any) {
          if (err?.code === "P2002" && attempt < 2) {
            invoiceNumber = await nextInvoiceNumber(prisma, actor.tenantId, issueDate); // number taken by a parallel run: retry
            continue;
          }
          throw err;
        }
      }
    }

    await audit(actor, "CREATE", "BillingRun", null, { runRef, feeStructureId: fs.id, termId: term.id, created, skipped: billed.size, amountEach: fs.totalAmount });
    FEES_PATHS.forEach((x) => revalidatePath(x));
    return {
      success: true,
      created,
      skipped: billed.size,
      runRef,
      message: `${runRef}: created ${created} invoice(s) of KSh ${fs.totalAmount.toLocaleString()}${extras.size ? ` (${extras.size} with boarding/transport added)` : ""}${billed.size ? `, skipped ${billed.size} already billed` : ""}.`,
    };
  } catch (error) {
    if (created > 0) FEES_PATHS.forEach((x) => revalidatePath(x));
    const msg = errorMessage(error, "The billing run failed.");
    return { success: false, created, error: created > 0 ? `${msg} (${created} invoice(s) were created before the error; start the run again to finish.)` : msg };
  }
}
