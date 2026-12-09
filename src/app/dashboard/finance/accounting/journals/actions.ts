"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getActor, audit } from "@/lib/ownership";
import { postJournal, reverseSource, LedgerError } from "@/lib/ledger";

type Result = { success: true; id?: string; entryNumber?: string } | { success: false; error: string };
const TX = { maxWait: 15000, timeout: 30000 };

function refresh() {
  revalidatePath("/dashboard/finance/accounting/journals");
  revalidatePath("/dashboard/finance/accounting/general-ledger");
}

export async function createJournalEntry(data: {
  description: string;
  entryDate: string;
  lines: { accountId: string; debit: number; credit: number; description?: string }[];
}): Promise<Result> {
  try {
    const actor = await getActor();
    const description = String(data.description ?? "").trim();
    if (!description) return { success: false, error: "Description is required." };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.entryDate ?? "")) return { success: false, error: "Entry date is required." };
    const [y, m, d] = data.entryDate.split("-").map(Number);
    const date = new Date(y, m - 1, d, 12, 0, 0);
    const lines = (data.lines ?? []).map((l) => ({ accountId: String(l.accountId || ""), debit: Number(l.debit) || 0, credit: Number(l.credit) || 0, description: l.description?.trim() || undefined }));
    if (lines.some((l) => !l.accountId)) return { success: false, error: "Select an account on every line." };
    if (lines.some((l) => l.debit < 0 || l.credit < 0)) return { success: false, error: "Amounts cannot be negative." };
    if (lines.some((l) => l.debit > 0 && l.credit > 0)) return { success: false, error: "A line can have a debit or a credit, not both." };
    const used = lines.filter((l) => l.debit > 0 || l.credit > 0);
    if (used.length < 2) return { success: false, error: "A journal needs at least two lines with amounts." };

    const ids = Array.from(new Set(used.map((l) => l.accountId)));
    const accounts = await prisma.chartOfAccount.findMany({ where: { tenantId: actor.tenantId, id: { in: ids } }, select: { id: true, isActive: true, accountCode: true } });
    if (accounts.length !== ids.length) return { success: false, error: "One of the accounts was not found." };
    const inactive = accounts.find((a) => !a.isActive);
    if (inactive) return { success: false, error: `Account ${inactive.accountCode} is inactive.` };

    const entry = await prisma.$transaction(async (tx) => {
      const e = await postJournal(tx, actor, { date, description, sourceType: "MANUAL", sourceId: null, lines: used });
      // A manual journal is its own source document, so reverseSource("MANUAL", id) can find it.
      await tx.journalEntry.update({ where: { id: e.id }, data: { sourceId: e.id } });
      return e;
    }, TX);
    await audit(actor, "CREATE", "JournalEntry", entry.id, { entryNumber: entry.entryNumber, sourceType: "MANUAL", total: used.reduce((s, l) => s + l.debit, 0) });
    refresh();
    return { success: true, id: entry.id, entryNumber: entry.entryNumber };
  } catch (e) {
    if (e instanceof LedgerError) return { success: false, error: e.message };
    console.error("createJournalEntry", e);
    return { success: false, error: "Could not post the journal entry." };
  }
}

export async function reverseJournalEntry(id: string, reason: string): Promise<Result> {
  try {
    const actor = await getActor();
    const why = String(reason ?? "").trim();
    if (!why) return { success: false, error: "Give a reason for the reversal." };
    const entry = await prisma.journalEntry.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!entry) return { success: false, error: "Journal entry not found." };
    if (entry.status !== "POSTED") return { success: false, error: "Only posted entries can be reversed." };
    if (entry.reversalOfId) return { success: false, error: "This entry is itself a reversal." };
    if (entry.sourceType !== "MANUAL") {
      return { success: false, error: `This entry was posted by ${entry.sourceType ?? "the system"}. Cancel or reverse the source document instead.` };
    }
    const already = await prisma.journalEntry.count({ where: { tenantId: actor.tenantId, reversalOfId: id } });
    if (already) return { success: false, error: "This entry has already been reversed." };
    const out = await prisma.$transaction((tx) => reverseSource(tx, actor, "MANUAL", entry.sourceId ?? entry.id, why), TX);
    const rev = out[0];
    await audit(actor, "REVERSE", "JournalEntry", id, { entryNumber: entry.entryNumber, reversal: rev?.entryNumber, reason: why });
    refresh();
    return { success: true, id: rev?.id, entryNumber: rev?.entryNumber };
  } catch (e) {
    if (e instanceof LedgerError) return { success: false, error: e.message };
    console.error("reverseJournalEntry", e);
    return { success: false, error: "Could not reverse the journal entry." };
  }
}
