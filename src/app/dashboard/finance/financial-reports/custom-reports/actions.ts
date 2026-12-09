"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { getActor, stampCreate, audit } from "@/lib/ownership";

const SOURCES = ["TRIAL_BALANCE", "INCOME_STATEMENT", "BALANCE_SHEET", "CASH_FLOW", "MANAGEMENT", "FEES_BY_CLASS"];
const RANGES = ["CURRENT_YEAR", "THIS_MONTH", "LAST_MONTH", "YEAR_TO_DATE"];
type Result = { success: true; id?: string } | { success: false; error: string; field?: string };

export async function createCustomReportAction(data: { name: string; description: string; source: string; range: string }): Promise<Result> {
  try {
    const actor = await getActor();
    const name = String(data.name ?? "").trim();
    if (!name) return { success: false, field: "name", error: "Report name is required." };
    if (name.length > 100) return { success: false, field: "name", error: "Name is too long (max 100)." };
    if (!SOURCES.includes(data.source)) return { success: false, field: "source", error: "Choose a report." };
    if (!RANGES.includes(data.range)) return { success: false, field: "range", error: "Choose a date range." };
    const row = await prisma.customReport.create({
      data: { tenantId: actor.tenantId, name, description: String(data.description ?? "").trim() || null, type: data.source, config: { source: data.source, range: data.range }, createdBy: actor.name, ...stampCreate(actor) },
    });
    await audit(actor, "CREATE", "CustomReport", row.id, { name, source: data.source, range: data.range });
    revalidatePath("/dashboard/finance/financial-reports/custom-reports");
    return { success: true, id: row.id };
  } catch (e) {
    console.error("createCustomReportAction", e);
    return { success: false, error: "Could not save the report." };
  }
}

export async function deleteCustomReportAction(id: string): Promise<Result> {
  try {
    const actor = await getActor();
    const res = await prisma.customReport.deleteMany({ where: { id, tenantId: actor.tenantId } });
    if (!res.count) return { success: false, error: "Report not found." };
    await audit(actor, "DELETE", "CustomReport", id, {});
    revalidatePath("/dashboard/finance/financial-reports/custom-reports");
    return { success: true };
  } catch (e) {
    console.error("deleteCustomReportAction", e);
    return { success: false, error: "Could not delete the report." };
  }
}
